"use client";

import { dehydrate, hydrate, type DehydratedState, type Query, type QueryClient, type QueryKey } from "@tanstack/react-query";

import { BUILD, type BuildInfo } from "@/lib/version";

/**
 * The last data the phone saw, kept on the phone (D-127): the app starts with it instead of
 * skeletons and shows it without network, while fresh data is fetched over it. One snapshot
 * of the query cache in IndexedDB, tied to the data contract of the build (`COMPAT`, lib/version.ts:
 * a deploy that keeps it keeps the snapshot, so only the code is cold after it) and wiped at sign-in
 * and sign-out (it is one person's view of the company).
 */

const DB_NAME = "pulse-offline";
const STORE = "kv";
const KEY = "queries";

/** Older than this, the snapshot says more about the past than about now. */
export const SNAPSHOT_MAX_AGE_MS = 7 * 86_400_000;
/** Saves are gathered: a burst of realtime patches is one write. */
const SAVE_DELAY_MS = 1_500;
/** Screens whose data is large or only for the moment — read again each time. */
const NOT_KEPT = new Set(["admin", "lab"]);

/**
 * `compat` — the `COMPAT` of the build that saved it; absent in snapshots saved before it was
 * written down (those come back only into the very build that saved them).
 */
export type Snapshot = { build: string; compat?: number; savedAt: number; state: DehydratedState };

/**
 * What goes into the snapshot: settled data of any screen but the heavy desk tools — and never a read
 * that asks not to outlive its screen (`gcTime: 0`, `meta.keep: false`): the read cursor frozen at a
 * task's opening, kept and brought back, would make words already read «новое» again.
 */
export function shouldKeep(query: Pick<Query, "queryKey" | "state" | "meta"> & { gcTime?: number }): boolean {
  if (query.state.status !== "success") return false;
  if (query.meta?.keep === false || query.gcTime === 0) return false;
  const head = query.queryKey[0];
  return !(typeof head === "string" && NOT_KEPT.has(head));
}

/**
 * Whether a stored snapshot may be shown: this build's or one of the same `COMPAT` (a deploy that
 * changed no data contract), and not too old. It comes back as a copy that is read again at once
 * (`restoreSnapshot`), so an older build's rows are on screen only until the network answers. A
 * change to the shape of a kept query's data raises `COMPAT` (lib/version.ts, D-255).
 */
export function isUsable(snapshot: Snapshot | undefined | null, mine: Pick<BuildInfo, "id" | "compat">, now: number): snapshot is Snapshot {
  if (!snapshot) return false;
  if (snapshot.build !== mine.id && snapshot.compat !== mine.compat) return false;
  const age = now - snapshot.savedAt;
  return age >= 0 && age <= SNAPSHOT_MAX_AGE_MS;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, make: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = make(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function readSnapshot(): Promise<Snapshot | undefined> {
  return run("readonly", (store) => store.get(KEY) as IDBRequest<Snapshot | undefined>);
}

async function writeSnapshot(snapshot: Snapshot): Promise<void> {
  await run("readwrite", (store) => store.put(snapshot, KEY));
}

/**
 * Forget what this phone kept: the data snapshot, and the screens the worker stored. At
 * sign-in and sign-out — the next person on this phone starts clean.
 */
export async function wipeOffline(): Promise<void> {
  try {
    await run("readwrite", (store) => store.delete(KEY));
  } catch {
    // no IndexedDB (a private window): nothing was kept
  }
  navigator.serviceWorker?.controller?.postMessage({ type: "offline-wipe" });
}

/**
 * Whether React still has parts of the page to hydrate: a Suspense boundary still holding the
 * server's HTML. Read from React's own tree — the one exact signal; neither the load event nor
 * an idle browser is one (a page's content went on hydrating ~200 ms after both, measured).
 * `null` when the tree cannot be read (another React) — the caller falls back to a timer.
 */
function stillHydrating(): boolean | null {
  const key = Object.keys(document).find((name) => name.startsWith("__reactContainer$"));
  if (!key) return null;
  type Fiber = { tag: number; child: Fiber | null; sibling: Fiber | null; memoizedState: { dehydrated?: unknown } | null };
  const container = (document as unknown as Record<string, { stateNode?: { current?: Fiber } }>)[key];
  const root = container?.stateNode?.current;
  if (!root) return null;
  const stack: Fiber[] = [root];
  for (let seen = 0; stack.length > 0; seen += 1) {
    if (seen > 50_000) return null;
    const fiber = stack.pop() as Fiber;
    // SuspenseComponent (13) with the server's markup still in place
    if (fiber.tag === 13 && fiber.memoizedState?.dehydrated) return true;
    if (fiber.child) stack.push(fiber.child);
    if (fiber.sibling) stack.push(fiber.sibling);
  }
  return false;
}

/**
 * The page has hydrated. Data put into the cache before that made a component draw what the
 * server's HTML did not have (React #418) — even data taken for a component already mounted,
 * when another one still hydrating reads the same query. So the kept data waits for this, and
 * so does the tab bar's warm-up of the other tabs' lists (D-136).
 */
export function afterHydration(): Promise<void> {
  const start = performance.now();
  return new Promise((resolve) => {
    const check = () => {
      const pending = stillHydrating();
      const waited = performance.now() - start;
      if (pending === false || waited > 6_000 || (pending === null && waited > 2_500 && document.readyState === "complete")) resolve();
      else setTimeout(check, 100);
    };
    check();
  });
}

/**
 * Put the kept data into the cache once the page has hydrated (`restoreSnapshot`); screens opened
 * later find their data at once, and read it again. Returns the queries the copy filled — what
 * IndexedDB holds already, for `keepQueries`.
 */
export async function restoreQueries(client: QueryClient): Promise<Query[]> {
  try {
    const [snapshot] = await Promise.all([readSnapshot(), afterHydration()]);
    if (isUsable(snapshot, BUILD, Date.now())) return restoreSnapshot(client, snapshot.state);
  } catch {
    // no IndexedDB (a private window): the screens simply load
  }
  return [];
}

/**
 * The kept data into the cache as what it is — a copy of what the phone saw then (D-127):
 *   - only where the cache holds nothing newer: `hydrate` never writes over data read meanwhile;
 *   - never as fresh: a kept entry carries the time anything last touched it on the phone, which can be
 *     seconds before the reload while the rows themselves are an hour old — restored as is, a screen
 *     opening right after took it for fresh (`staleTime`), asked the network nothing, and stayed on the
 *     old list until the socket's snapshot, or for good with no socket (a new order unseen for 30 s and
 *     more). Every query the copy filled is marked stale at once: the ones on screen are read from the
 *     network now, the rest when their screen opens. Without network the read waits and the copy stays
 *     on screen;
 *   - a read already under way (begun before the copy came, or waiting for the network) starts again
 *     over the copy: a read keeps the state it began from as the point to go back to, and that was the
 *     empty cache — the first tap's `cancelQueries` (an optimistic move) then took every list off the
 *     screen and left it empty and idle until the network came back.
 * Returns the queries the copy filled.
 */
export function restoreSnapshot(client: QueryClient, state: DehydratedState): Query[] {
  hydrate(client, state);
  const cache = client.getQueryCache();
  const filled = new Set<Query>();
  for (const kept of state.queries) {
    const query = cache.get(kept.queryHash);
    // the copy went in only where the cache had nothing newer: then the query holds the kept data itself
    if (query && query.state.data !== undefined && query.state.data === kept.state.data && query.state.dataUpdatedAt === kept.state.dataUpdatedAt) {
      filled.add(query);
    }
  }
  if (filled.size === 0) return [];
  markKept(client, filled);
  const predicate = (query: Query) => filled.has(query);
  // stale first — so a read begun now starts from a copy marked stale, and a rollback to it stays stale
  void client.invalidateQueries({ predicate, refetchType: "none" });
  // a read under way begins anew from the copy: a silent cancel and the same read again
  for (const query of filled) {
    if (query.state.fetchStatus !== "idle") query.fetch(undefined, { cancelRefetch: true }).catch(() => undefined);
  }
  // the ones on screen read now; a read just begun is joined, not repeated
  void client.refetchQueries({ predicate, type: "active" }, { cancelRefetch: false });
  return [...filled];
}

/** The queries the phone's copy filled that no read from the network has answered since (`keptCopy`). */
const unconfirmed = new WeakSet<Query>();
/** The caches already watched for those answers: one watch per cache. */
const watched = new WeakSet<QueryClient>();

/** The copy's queries are the copy until a read of the network answers them; a patch of the phone's own (`setQueryData`) is not that read. */
function markKept(client: QueryClient, filled: Iterable<Query>): void {
  for (const query of filled) unconfirmed.add(query);
  if (watched.has(client)) return;
  watched.add(client);
  client.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.action.type === "success" && !event.action.manual) unconfirmed.delete(event.query);
  });
}

/**
 * Whether what a query holds is still the phone's copy (D-127): brought back from the phone's store and
 * not answered by the network since. A screen draws such data as it is — except a copy that says
 * «nothing» while the network may still answer (М-4): on a cold start right after somebody else's move
 * that copy is out of date, and «Дел нет» over it was a lie for two seconds. Offline it stays the truth.
 */
export function keptCopy(client: QueryClient, queryKey: QueryKey): boolean {
  const query = client.getQueryCache().find({ queryKey, exact: true });
  return query !== undefined && unconfirmed.has(query);
}

/**
 * Whether a query's data differs from what the snapshot holds of it. A read that brought the same rows
 * keeps the old object (TanStack's structural sharing), so «the same object» is «nothing new» — a poll
 * that changed nothing writes nothing.
 */
export function changedSince(saved: WeakMap<Query, unknown>, query: Query): boolean {
  return !saved.has(query) || saved.get(query) !== query.state.data;
}

/**
 * Keep the cache on the phone as it changes; returns the stop. `restored` — the queries the kept copy
 * filled (`restoreQueries`): IndexedDB holds them already. A write happens only when a kept query's
 * data changed (or one left the cache), gathered over `SAVE_DELAY_MS`.
 */
export function keepQueries(client: QueryClient, restored: readonly Query[] = []): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** The data of each query as the last write took it. */
  const saved = new WeakMap<Query, unknown>();
  for (const query of restored) saved.set(query, query.state.data);
  const save = () => {
    timer = null;
    const now = Date.now();
    // a copy nothing has touched for the snapshot's whole lifetime goes: a screen no build opens any more
    // (its key changed under the same data contract) does not ride from snapshot to snapshot for ever
    const keep = (query: Query) => shouldKeep(query) && now - query.state.dataUpdatedAt <= SNAPSHOT_MAX_AGE_MS;
    const state = dehydrate(client, { shouldDehydrateQuery: keep, shouldDehydrateMutation: () => false });
    for (const query of client.getQueryCache().getAll()) if (shouldKeep(query)) saved.set(query, query.state.data);
    // a query whose data the browser cannot clone is simply not kept this time
    void writeSnapshot({ build: BUILD.id, compat: BUILD.compat, savedAt: now, state }).catch(() => {});
  };
  const later = () => {
    if (!timer) timer = setTimeout(save, SAVE_DELAY_MS);
  };
  // what the screens read before keeping began (while the copy was being brought back) is not on the phone yet
  if (client.getQueryCache().getAll().some((query) => shouldKeep(query) && changedSince(saved, query))) later();
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.action.type === "success") {
      if (shouldKeep(event.query) && changedSince(saved, event.query)) later();
    } else if (event.type === "removed" && saved.has(event.query)) later();
  });
  // a phone put away mid-way still keeps the last minute
  const flush = () => {
    if (document.visibilityState === "hidden" && timer) {
      clearTimeout(timer);
      save();
    }
  };
  document.addEventListener("visibilitychange", flush);
  return () => {
    unsubscribe();
    document.removeEventListener("visibilitychange", flush);
    if (timer) clearTimeout(timer);
  };
}

/** The moment the data on screen was last fetched — for «Нет связи · данные на 14:32». */
export function latestFetch(client: QueryClient): number | null {
  let latest = 0;
  for (const query of client.getQueryCache().getAll()) latest = Math.max(latest, query.state.dataUpdatedAt);
  return latest > 0 ? latest : null;
}
