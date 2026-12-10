import { dehydrate, hydrate, onlineManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { changedSince, isUsable, keepQueries, keptCopy, restoreSnapshot, shouldKeep, SNAPSHOT_MAX_AGE_MS, type Snapshot } from "./persist";

const query = (key: unknown[], status: "success" | "pending" | "error" = "success", meta?: Record<string, unknown>) =>
  ({ queryKey: key, state: { status }, meta }) as unknown as Parameters<typeof shouldKeep>[0];

describe("shouldKeep", () => {
  it("keeps settled data of the screens", () => {
    expect(shouldKeep(query(["tasks", "sent", "u1"]))).toBe(true);
    expect(shouldKeep(query(["people"]))).toBe(true);
  });
  it("does not keep what has not settled", () => {
    expect(shouldKeep(query(["tasks"], "pending"))).toBe(false);
    expect(shouldKeep(query(["tasks"], "error"))).toBe(false);
  });
  it("leaves out the heavy desk tools and a query that asks not to be kept", () => {
    expect(shouldKeep(query(["admin", "tasks", 0]))).toBe(false);
    expect(shouldKeep(query(["lab"]))).toBe(false);
    expect(shouldKeep(query(["lab", "parser"]))).toBe(false);
    expect(shouldKeep(query(["people"], "success", { keep: false }))).toBe(false);
  });
});

describe("isUsable", () => {
  const now = 1_800_000_000_000;
  const mine = { id: "b1", compat: 3 };
  const snapshot = (build: string, age: number, compat?: number): Snapshot => ({ build, compat, savedAt: now - age, state: { queries: [], mutations: [] } });
  it("takes this build's fresh snapshot", () => {
    expect(isUsable(snapshot("b1", 60_000, 3), mine, now)).toBe(true);
    // saved before the contract was written down: still this build's own
    expect(isUsable(snapshot("b1", 60_000), mine, now)).toBe(true);
  });
  it("takes another build's snapshot of the same data contract — a deploy leaves only the code cold (D-255)", () => {
    expect(isUsable(snapshot("b0", 60_000, 3), mine, now)).toBe(true);
  });
  it("refuses another build's data when the contract changed, or is not known", () => {
    expect(isUsable(snapshot("b0", 60_000, 2), mine, now)).toBe(false);
    expect(isUsable(snapshot("b0", 60_000), mine, now)).toBe(false);
  });
  it("refuses a week-old snapshot and one from the future, whatever the build", () => {
    expect(isUsable(snapshot("b1", SNAPSHOT_MAX_AGE_MS + 1, 3), mine, now)).toBe(false);
    expect(isUsable(snapshot("b0", SNAPSHOT_MAX_AGE_MS + 1, 3), mine, now)).toBe(false);
    expect(isUsable(snapshot("b1", -1, 3), mine, now)).toBe(false);
  });
  it("refuses nothing kept", () => {
    expect(isUsable(undefined, mine, now)).toBe(false);
  });
});

/**
 * The snapshot's IndexedDB as a list of writes: `pulse-offline` opens, a put is recorded and its
 * transaction completes a task later.
 */
function recordingIndexedDb() {
  const writes: Snapshot[] = [];
  const db = {
    close() {},
    transaction() {
      const tx: { oncomplete?: () => void; onerror?: () => void; onabort?: () => void; objectStore: () => unknown } = {
        objectStore: () => ({
          put(value: Snapshot) {
            writes.push(value);
            return { result: "queries" };
          },
        }),
      };
      setTimeout(() => tx.oncomplete?.(), 0);
      return tx;
    },
  };
  return {
    writes,
    open() {
      const request: { result?: unknown; onsuccess?: () => void } = {};
      setTimeout(() => {
        request.result = db;
        request.onsuccess?.();
      }, 0);
      return request;
    },
  };
}

describe("keepQueries — the phone writes only what changed (D-255)", () => {
  const KEY = ["tasks", "mine", "u1"];
  let client: QueryClient;
  let idb: ReturnType<typeof recordingIndexedDb>;
  beforeEach(() => {
    vi.useFakeTimers();
    idb = recordingIndexedDb();
    vi.stubGlobal("indexedDB", idb);
    vi.stubGlobal("document", { visibilityState: "visible", addEventListener() {}, removeEventListener() {} });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(() => {
    client.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const settle = async () => {
    await vi.advanceTimersByTimeAsync(2_000);
  };

  it("a read that brought the same rows writes nothing; new rows are written once", async () => {
    const stop = keepQueries(client);
    await client.fetchQuery({ queryKey: KEY, queryFn: async () => [{ id: "a" }] });
    await settle();
    expect(idb.writes).toHaveLength(1);
    // the poll answers the same: TanStack keeps the old object, nothing to write
    await client.fetchQuery({ queryKey: KEY, queryFn: async () => [{ id: "a" }], staleTime: 0 });
    await settle();
    expect(idb.writes).toHaveLength(1);
    await client.fetchQuery({ queryKey: KEY, queryFn: async () => [{ id: "a" }, { id: "b" }], staleTime: 0 });
    await settle();
    expect(idb.writes).toHaveLength(2);
    expect(idb.writes[1].compat).toBeTypeOf("number");
    stop();
  });

  it("a burst of changes is one write", async () => {
    const stop = keepQueries(client);
    for (let i = 0; i < 5; i += 1) client.setQueryData(KEY, [{ id: String(i) }]);
    await settle();
    expect(idb.writes).toHaveLength(1);
    stop();
  });

  it("what the copy brought back is on the phone already; what was read before keeping began is written", async () => {
    client.setQueryData(["people"], [{ id: "p" }]);
    const restoredBefore = new QueryClient();
    restoredBefore.setQueryData(KEY, [{ id: "a" }]);
    const filled = restoreSnapshot(client, dehydrate(restoredBefore));
    restoredBefore.clear();
    const stop = keepQueries(client, filled);
    await settle();
    // ["people"] was read this session and is not on the phone yet
    expect(idb.writes).toHaveLength(1);
    stop();
  });

  it("nothing new since the copy came back: nothing is written", async () => {
    const restoredBefore = new QueryClient();
    restoredBefore.setQueryData(KEY, [{ id: "a" }]);
    const filled = restoreSnapshot(client, dehydrate(restoredBefore));
    restoredBefore.clear();
    const stop = keepQueries(client, filled);
    await settle();
    expect(idb.writes).toHaveLength(0);
    stop();
  });

  it("a copy nothing has touched for the snapshot's lifetime is not written again", async () => {
    const stop = keepQueries(client);
    client.setQueryData(["orphan"], [{ id: "old" }], { updatedAt: Date.now() - SNAPSHOT_MAX_AGE_MS - 1 });
    client.setQueryData(KEY, [{ id: "a" }]);
    await settle();
    expect(idb.writes).toHaveLength(1);
    expect(idb.writes[0].state.queries.map((query) => query.queryKey)).toEqual([KEY]);
    stop();
  });

  it("changedSince: unseen or another object is a change", () => {
    client.setQueryData(KEY, [{ id: "a" }]);
    const query = client.getQueryCache().find({ queryKey: KEY })!;
    const saved = new WeakMap();
    expect(changedSince(saved, query)).toBe(true);
    saved.set(query, query.state.data);
    expect(changedSince(saved, query)).toBe(false);
    // the same rows again keep the same object (structural sharing): still nothing new
    client.setQueryData(KEY, [{ id: "a" }]);
    expect(changedSince(saved, query)).toBe(false);
    client.setQueryData(KEY, [{ id: "b" }]);
    expect(changedSince(saved, query)).toBe(true);
  });
});


describe("restoreSnapshot — the kept copy comes back as a copy (D-127)", () => {
  const KEY = ["tasks", "mine", "u1"];
  // what the phone kept: a list touched a second ago, its rows an hour old
  const kept = (rows: string[], touchedAgoMs = 1_000) => {
    const before = new QueryClient();
    before.setQueryData(KEY, rows, { updatedAt: Date.now() - touchedAgoMs });
    const state = dehydrate(before);
    before.clear();
    return state;
  };
  let client: QueryClient;
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
    // as QueryClientProvider does: the client hears the network coming back
    client.mount();
  });
  afterEach(() => {
    client.unmount();
    client.clear();
    onlineManager.setOnline(true);
  });

  it("the cause: restored as is, a recent stamp passes for fresh and the screen asks the network nothing", async () => {
    hydrate(client, kept(["old"]));
    const queryFn = vi.fn(async () => ["old", "new"]);
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(queryFn).not.toHaveBeenCalled();
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    stop();
  });

  it("a screen opening after the restore reads the network at once, whatever the copy's stamp", async () => {
    const filled = restoreSnapshot(client, kept(["old"]));
    expect(filled).toHaveLength(1);
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    expect(client.getQueryState(KEY)?.isInvalidated).toBe(true);
    const queryFn = vi.fn(async () => ["old", "new"]);
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    await vi.waitFor(() => expect(client.getQueryData(KEY)).toEqual(["old", "new"]));
    expect(queryFn).toHaveBeenCalledTimes(1);
    stop();
  });

  it("a screen already open: the copy fills it while its read is on the way, and the read starts again over the copy", async () => {
    const answers: ((rows: string[]) => void)[] = [];
    const queryFn = vi.fn(() => new Promise<string[]>((resolve) => answers.push(resolve)));
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    expect(queryFn).toHaveBeenCalledTimes(1);
    restoreSnapshot(client, kept(["old"]));
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    // the read begun from the empty cache is let go; the one begun over the copy is the read
    expect(queryFn).toHaveBeenCalledTimes(2);
    answers[0]!(["stale answer"]);
    answers[1]!(["old", "new"]);
    await vi.waitFor(() => expect(client.getQueryData(KEY)).toEqual(["old", "new"]));
    stop();
  });

  it("the cause: the copy put under a read already under way, a tap's cancel with rollback empties the list", async () => {
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn: () => new Promise<string[]>(() => {}) });
    const stop = observer.subscribe(() => {});
    hydrate(client, kept(["old"]));
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    await client.cancelQueries({ queryKey: KEY });
    expect(client.getQueryState(KEY)).toMatchObject({ data: undefined, status: "pending", fetchStatus: "idle" });
    stop();
  });

  it("a tap's cancel with rollback keeps the copy on screen: the read under way began over it", async () => {
    const queryFn = vi.fn(() => new Promise<string[]>(() => {}));
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    restoreSnapshot(client, kept(["old"]));
    // an optimistic move: the reads in flight stop and go back to where they began
    await client.cancelQueries({ queryKey: KEY });
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    expect(client.getQueryState(KEY)?.status).toBe("success");
    // and still a copy: the next look reads the network
    expect(client.getQueryState(KEY)?.isInvalidated).toBe(true);
    stop();
  });

  it("a cold start without network: the copy, a tap's cancel with rollback — the list stays, the read waits for the network", async () => {
    onlineManager.setOnline(false);
    const queryFn = vi.fn(async () => ["old", "new"]);
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    // the first read waits for the network: nothing on screen yet
    expect(observer.getCurrentResult().fetchStatus).toBe("paused");
    restoreSnapshot(client, kept(["old"]));
    await client.cancelQueries({ queryKey: KEY });
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    expect(observer.getCurrentResult().data).toEqual(["old"]);
    expect(queryFn).not.toHaveBeenCalled();
    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(client.getQueryData(KEY)).toEqual(["old", "new"]));
    stop();
  });

  it("a read frozen at a task's opening is never kept", () => {
    const query = { queryKey: ["tasks", "seen-at-open", "t", "u"], state: { status: "success" }, meta: undefined } as unknown as Parameters<typeof shouldKeep>[0];
    expect(shouldKeep({ ...query, gcTime: 0 })).toBe(false);
    expect(shouldKeep({ ...query, meta: { keep: false } })).toBe(false);
    expect(shouldKeep({ ...query, gcTime: 86_400_000 })).toBe(true);
  });

  it("never writes over data read meanwhile", () => {
    client.setQueryData(KEY, ["old", "new"]);
    const filled = restoreSnapshot(client, kept(["old"], 60_000));
    expect(filled).toHaveLength(0);
    expect(client.getQueryData(KEY)).toEqual(["old", "new"]);
    expect(client.getQueryState(KEY)?.isInvalidated).toBe(false);
  });

  it("knows the copy for a copy until the network answers it — a patch of the phone's own is not that answer (М-4)", async () => {
    restoreSnapshot(client, kept([]));
    expect(keptCopy(client, KEY)).toBe(true);
    expect(keptCopy(client, ["tasks", "board"])).toBe(false);
    // a socket's patch over the copy (stamped long ago here, so the screen below still reads)
    client.setQueryData(KEY, [], { updatedAt: Date.now() - 60_000 });
    expect(keptCopy(client, KEY)).toBe(true);
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn: async () => ["new"] });
    const stop = observer.subscribe(() => {});
    await vi.waitFor(() => expect(client.getQueryData(KEY)).toEqual(["new"]));
    expect(keptCopy(client, KEY)).toBe(false);
    stop();
  });

  it("without network the copy stays a copy", async () => {
    onlineManager.setOnline(false);
    restoreSnapshot(client, kept([]));
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn: async () => ["new"] });
    const stop = observer.subscribe(() => {});
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(observer.getCurrentResult().fetchStatus).toBe("paused");
    expect(keptCopy(client, KEY)).toBe(true);
    stop();
  });

  it("without network the copy stays on screen and the read waits", async () => {
    onlineManager.setOnline(false);
    restoreSnapshot(client, kept(["old"]));
    const queryFn = vi.fn(async () => ["old", "new"]);
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(queryFn).not.toHaveBeenCalled();
    expect(observer.getCurrentResult().data).toEqual(["old"]);
    expect(observer.getCurrentResult().fetchStatus).toBe("paused");
    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(client.getQueryData(KEY)).toEqual(["old", "new"]));
    stop();
  });
});
