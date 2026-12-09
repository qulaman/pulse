/**
 * A persisted outbox for the task routes (DoD «Оффлайн»): a POST that hit a dead network is
 * kept in localStorage under its idempotency key and replayed on the next app start. Inside
 * one session TanStack's paused mutation resumes on its own (QueryProvider, offlineFirst);
 * the outbox is for the case it cannot cover — the tab was closed or the PWA was killed
 * while the tap was still waiting. The server dedupes by client_request_id (принцип 7), so
 * a replay of something that did land is a harmless «duplicate».
 *
 * Nothing leaves it silently (D-130): a tap the server refused on the replay, and one that
 * waited too long to still mean anything, are told to the person who made it.
 *
 * One queue per browser, but every entry is the person's who tapped (`userId`: who the screen showed as
 * signed in at the tap — the cached `["me"]` — else the session the replay binds): it is counted, sent
 * and wiped only under his session — the next person signed in on a shared phone never sends it, nor
 * hears about it. An entry nobody could be named for at the tap (or kept by a build before the stamp)
 * waits unsent until a session is bound, and that session takes it: the queue was one per signed-in
 * person, so it is his — an offline tap still lands exactly once (D-255).
 *
 * One stuck entry holds back only what must come after it (D-266): the taps of the same task (its
 * order matters — a message before «Выполнено»), or of the same route outside the tasks; another
 * task's taps go past it. A message the server refused does not vanish: its words are kept here and
 * stand in the task's thread as a failed row, with «повторить», until sent or a week has passed.
 */
import { callStateOf, fetchWithin, isRequestTimeout, REQUEST_TIMEOUT_MS, RequestTimeout, type CallState } from "@/lib/api/deadline";
import type { MessageRow } from "@/lib/media/message";
import type { TaskMessage } from "@/lib/tasks/query-core";
import { pluralRu } from "@/lib/text/plural";

const KEY = "pulse.outbox.v1";
/** Older than this the intent is stale: a task may have moved on, the person may have acted. */
export const MAX_AGE_MS = 24 * 3_600_000;

export type OutboxEntry = {
  id: string;
  /** `post` — a task route (path + JSON body); `message` — a task_messages row inserted through supabase-js. */
  kind?: "post" | "message";
  path: string;
  payload: unknown;
  at: number;
  /** Whose tap. Absent — nobody could be named at the tap (or kept by a build before the stamp): the next bound session takes it (D-255). */
  userId?: string;
  /**
   * Why its last try did not go: `server` — the server failed it (5xx) or did not answer in time;
   * absent — no network (or never tried). Read when it goes for age: the person hears which (D-266).
   */
  failed?: "server";
  /**
   * A task's move: the status the task stood at when it was tapped. While the server's read still has
   * it there, every screen shows the task where the move goes; any other status is the base speaking
   * (D-266, `moveHolds`). Absent — not a move, or kept by a build before it was written.
   */
  from?: string;
};

/**
 * How a `message` entry is written on replay — supabase-js lives in the browser bundle, not here. Its
 * `status` is the answer's HTTP status (0 — none came); a writer that gives none is taken at its error.
 */
export type MessageWriter = (row: MessageRow) => Promise<{ error: { message: string } | null; status?: number }>;

/** Whether a write's status is the server's refusal (4xx) — a 5xx, or no answer at all, is a failure (D-266). */
function isRefusal(status: number | undefined): boolean {
  return status === undefined || (status >= 400 && status < 500);
}

/** Entries dropped for age since the replay last asked, by why they did not go — the replay says so once (D-130). */
export type StaleCount = { offline: number; server: number };
let stale: StaleCount = { offline: 0, server: 0 };

/** The person signed in on this tab, bound by the replay from the session; null — not known (yet). */
let owner: string | null = null;

/**
 * Who the screen shows as signed in right now — the cached `["me"]`, registered by the replay. Asked at
 * every tap first: an app started without network on an expired token has no session to read, while
 * the profile the page came with still names the person (D-255).
 */
let tapper: () => string | null = () => null;

/** Whether an entry is the signed-in person's to count and send: only one stamped with his id. */
function isOwners(entry: OutboxEntry): boolean {
  return entry.userId !== undefined && entry.userId === owner;
}

/** Whether an entry is this person's — what his sign-out counts and wipes. */
function isOf(entry: OutboxEntry, userId: string): boolean {
  return entry.userId === userId;
}

/**
 * Entries inside an «Отменить» window of this very session (lib/tasks/grace.ts, D-139): kept
 * here so a closed app still sends them on the next start, but not sent by the replay and not
 * counted as waiting — the tap has not been let go yet. A new session starts with none, so
 * what a closed app left behind goes out like any other entry.
 */
const held = new Set<string>();

/**
 * Entries another tab of this browser holds in its window (D-142): two tabs share one outbox,
 * and the other tab's replay (its start, a reconnect) used to send a tap before its «Отменить»
 * was over. A tab says so over a BroadcastChannel; the hold expires on its own, so the tap of a
 * tab that died mid-window still goes out from here afterwards.
 */
const heldElsewhere = new Map<string, number>();
/** A window and the call after it fit well inside this; past it the other tab is gone. */
const ELSEWHERE_MS = 30_000;
let channel: BroadcastChannel | null | undefined;

function bus(): BroadcastChannel | null {
  if (channel !== undefined) return channel;
  try {
    channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("pulse-outbox");
  } catch {
    channel = null;
  }
  // under Node (tests) an open channel would keep the process alive
  (channel as { unref?: () => void } | null)?.unref?.();
  channel?.addEventListener("message", (event: MessageEvent<{ type?: string; id?: string; until?: number }>) => {
    const { type, id, until } = event.data ?? {};
    if (!id) return;
    if (type === "hold" && until) heldElsewhere.set(id, until);
    else if (type === "release") heldElsewhere.delete(id);
    for (const listener of listeners) listener();
  });
  return channel;
}
// every tab listens from its first import, before anybody else has a window to announce
if (typeof window !== "undefined") bus();

function say(type: "hold" | "release", id: string) {
  try {
    bus()?.postMessage(type === "hold" ? { type, id, until: Date.now() + ELSEWHERE_MS } : { type, id });
  } catch {
    // a closed channel: the expiry covers it
  }
}

/** Not to be sent from here right now: in this tab's window, or in another tab's. */
function isHeld(id: string): boolean {
  if (held.has(id)) return true;
  const until = heldElsewhere.get(id);
  if (until === undefined) return false;
  if (until > Date.now()) return true;
  heldElsewhere.delete(id);
  return false;
}

const listeners = new Set<() => void>();

/** The send line counts what waits here (components/OfflineBanner.tsx). */
export function subscribeOutbox(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function read(): OutboxEntry[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as OutboxEntry[]) : [];
    const fresh = list.filter((e) => Date.now() - e.at < MAX_AGE_MS);
    // a tap nobody could be named for (or kept by a build before the stamp) is the bound session's (D-255)
    const adopt = owner !== null && fresh.some((e) => !e.userId);
    if (fresh.length !== list.length || adopt) {
      // only the signed-in person hears about his own; another person's old taps simply go
      for (const gone of list) {
        if (fresh.includes(gone) || !isOwners(gone)) continue;
        if (gone.failed === "server") stale.server += 1;
        else stale.offline += 1;
      }
      const kept = adopt ? fresh.map((e) => (e.userId ? e : { ...e, userId: owner as string })) : fresh;
      write(kept);
      return kept;
    }
    return fresh;
  } catch {
    return [];
  }
}

function write(entries: OutboxEntry[]): void {
  try {
    if (entries.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    // private mode or a full store: the in-session pause still covers the tap
  }
  for (const listener of listeners) listener();
  // an earlier call of a task sent, let go or taken back: the next one of the task may go (`startCallInTurn`)
  wakeTurns();
}

/** The person signed in on this tab (the replay reads the session); null — nobody, or not known. */
export function bindOutboxOwner(userId: string | null): void {
  if (owner === userId) return;
  owner = userId;
  // the waiting count is another person's now (the next read hands him the taps nobody was named for)
  for (const listener of listeners) listener();
}

/** Who the screen shows as signed in (the cached `["me"]`): every tap is stamped with it first (D-255). */
export function bindOutboxTapper(source: () => string | null): void {
  tapper = source;
}

/** Whose tap this is: the person on the screen, else the session's; null — nobody can be named. */
function ownerAtTap(): string | null {
  try {
    return tapper() ?? owner;
  } catch {
    return owner;
  }
}

/** What waits for the signed-in person (OfflineBanner, the replay's pace). */
export function outboxSize(): number {
  return typeof window === "undefined" ? 0 : read().filter((e) => isOwners(e) && !isHeld(e.id)).length;
}

/**
 * How many of what waits for the signed-in person wait for a silent server, not for the network: their
 * last try went out and got no answer in time (or a 5xx). The queue's line says so (D-266).
 */
export function outboxSilentSize(): number {
  return typeof window === "undefined" ? 0 : read().filter((e) => isOwners(e) && !isHeld(e.id) && e.failed === "server").length;
}

/**
 * Whether the outbox still keeps a call under this key, whoever's — a plain read, safe while a screen
 * draws (it neither drops stale entries nor tells the listeners). A key it let go was sent, refused
 * or waited a day.
 */
export function outboxHolds(id: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as OutboxEntry[]) : [];
    return list.some((entry) => entry.id === id && Date.now() - entry.at < MAX_AGE_MS);
  } catch {
    return false;
  }
}

/** The stored queue as last parsed, so a screen asking every frame does not parse it every frame. */
let parsed: { raw: string | null; entries: OutboxEntry[] } | null = null;

/**
 * What waits here for the signed-in person, outside any «Отменить» window — a plain read, safe while a
 * screen draws (it neither drops stale entries nor tells the listeners): a task's move kept here
 * stands where it goes on every screen, not where a fresh read of the server still has it (D-266,
 * `movesOnTheWay`).
 */
export function waitingCalls(): OutboxEntry[] {
  if (typeof window === "undefined" || owner === null) return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!parsed || parsed.raw !== raw) parsed = { raw, entries: raw ? (JSON.parse(raw) as OutboxEntry[]) : [] };
    return parsed.entries.filter((entry) => isOwners(entry) && !isHeld(entry.id) && Date.now() - entry.at < MAX_AGE_MS);
  } catch {
    return [];
  }
}

/** What this device still holds unsent of the person — the sign-out question counts it (D-130). */
export function outboxCountOf(userId: string): number {
  return typeof window === "undefined" ? 0 : read().filter((e) => isOf(e, userId)).length;
}

/**
 * The calls on the wire right now, each with whose it is (who the screen showed at the try; null —
 * nobody could be named). A call between its tries waits here in the queue, so the two together are
 * every call still on its way.
 */
const flying = new Map<string, string | null>();
/**
 * Keys «Стереть и выйти» erased (D-266): a retry still on its way, or the error handler of a call that
 * was on the wire at the wipe, neither sends the call nor keeps it here again. A key first seen after
 * the wipe is a new tap and goes as any other.
 */
const erased = new Set<string>();

/**
 * A try of a call goes on the wire under this key now (lib/api/client.ts `postJson`, a thread message);
 * `endCall` once it is back. False — «Стереть и выйти» erased the tap meanwhile: the call must not go.
 */
export function startCall(id: string): boolean {
  if (erased.has(id)) return false;
  flying.set(id, ownerAtTap());
  return true;
}

/**
 * The try of `startCall` is back, answered or not. A try that failed is kept here first (`enqueue`),
 * then ended: a later call of its task never finds it neither on the wire nor kept (`waitTurn`).
 */
export function endCall(id: string): void {
  flying.delete(id);
  wakeTurns();
}

/** Whether «Стереть и выйти» erased the tap of this key (`startCall`). */
export function wasErased(id: string): boolean {
  return erased.has(id);
}

/* ------------------------------------------------ one task's calls, one by one */

/**
 * This page's calls of each task in the order of the taps (D-266): a `task:<id>` lane (`laneOf`) — the
 * task's moves and its thread's messages. A later call does not go, neither its first try nor a retry,
 * while an earlier one of its task is unanswered — on the wire, or kept here between its tries; another
 * task's calls never wait for it. A call is in its lane from its first try (or its «Отменить» window),
 * with what it carries, so a later one can keep it here in order.
 */
const lanes = new Map<string, Omit<OutboxEntry, "at">[]>();
/** The server answered these calls, while a copy of one may still lie here (a refused message). */
const answered = new Set<string>();
/** Calls waiting for their turn: each looks again when a try ends, a call is answered or the queue changes. */
const turnWaiters = new Set<() => void>();

function wakeTurns(): void {
  for (const look of [...turnWaiters]) look();
}

/** The queue as stored — a plain read, no stale entries dropped, no listeners told. */
function stored(): OutboxEntry[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!parsed || parsed.raw !== raw) parsed = { raw, entries: raw ? (JSON.parse(raw) as OutboxEntry[]) : [] };
    return parsed.entries.filter((entry) => Date.now() - entry.at < MAX_AGE_MS);
  } catch {
    return [];
  }
}

/** The lane a call is in, and the calls of it; null — not in a lane (not a task's call, or never tried). */
function laneWith(id: string): Omit<OutboxEntry, "at">[] | null {
  for (const calls of lanes.values()) if (calls.some((call) => call.id === id)) return calls;
  return null;
}

/** Whether a call is still on its way: not answered, and on the wire or kept here. */
function alive(id: string, kept: ReadonlySet<string>): boolean {
  return !answered.has(id) && (flying.has(id) || kept.has(id));
}

/** The unanswered calls of its task before this one, oldest first: [] — its turn. */
function callsAhead(id: string): Omit<OutboxEntry, "at">[] {
  const calls = laneWith(id);
  if (!calls) return [];
  const kept = new Set(stored().map((entry) => entry.id));
  const at = calls.findIndex((call) => call.id === id);
  return calls.slice(0, at).filter((call) => alive(call.id, kept));
}

/**
 * Into its task's lane, behind the calls of it still on their way — the queue's earlier taps of the task
 * (an earlier session's) first. A call already there stays in its place while it is on its way (a retry,
 * a tap out of its «Отменить» window); one answered or let go and sent again («повторить») is a new tap.
 */
function joinLane(entry: Omit<OutboxEntry, "at">): void {
  if (typeof window === "undefined") return;
  const lane = laneOf(entry);
  if (!lane.startsWith("task:")) return;
  const kept = stored();
  const keptIds = new Set(kept.map((e) => e.id));
  const calls = lanes.get(lane) ?? [];
  if (calls.some((call) => call.id === entry.id) && alive(entry.id, keptIds)) return;
  // what is answered and gone is let go of
  const live = calls.filter((call) => call.id !== entry.id && alive(call.id, keptIds));
  const known = new Set(live.map((call) => call.id));
  const before = kept.filter((e) => e.id !== entry.id && !known.has(e.id) && isOwners(e) && !heldElsewhere.has(e.id) && laneOf(e) === lane);
  lanes.set(lane, [...live, ...before, entry]);
}

/** The calls of this page waiting for their turn — the replay goes past them, their own call sends them. */
const waiting = new Set<string>();

/** How many calls of this page wait for an earlier call of their task (`startCallInTurn`). */
export function turnsWaiting(): number {
  return waiting.size;
}

/**
 * `startCall` in its turn (D-266): a task's call waits until no earlier call of its task is unanswered —
 * an answer of any kind (taken, refused, failed) lets the next one go, and so does an earlier call taken
 * back by «Отменить» or erased. While it waits, the earlier ones and then this one are kept here in the
 * order of the taps, so a closed page sends them so too. It goes on the wire at the very moment its turn
 * comes, so no pass of the replay sends it too — a call free to go at once is answered at once, not a
 * tick later, so nothing comes between. False — «Стереть и выйти» erased it: it must not go.
 */
export function startCallInTurn(entry: Omit<OutboxEntry, "at">): boolean | Promise<boolean> {
  if (typeof window === "undefined") return startCall(entry.id);
  joinLane(entry);
  // sent again after its answer («повторить»): on its way again, the later taps wait for it
  answered.delete(entry.id);
  const ahead = callsAhead(entry.id);
  if (ahead.length === 0 || erased.has(entry.id)) return startCall(entry.id);
  // counted as waiting before it is kept: the line, and a pass of the replay, see it so at once
  waiting.add(entry.id);
  const kept = new Set(stored().map((e) => e.id));
  for (const call of ahead) if (!kept.has(call.id)) enqueue(call);
  enqueue(entry);
  // out of its «Отменить» window: it waits in the queue as any other tap, counted on the line
  release(entry.id);
  return new Promise<boolean>((resolve) => {
    const look = () => {
      if (callsAhead(entry.id).length > 0 && !erased.has(entry.id)) return;
      turnWaiters.delete(look);
      waiting.delete(entry.id);
      resolve(startCall(entry.id));
      // the line counts one waiting call less — told after the change that woke it is through
      queueMicrotask(() => {
        for (const listener of listeners) listener();
      });
    };
    turnWaiters.add(look);
  });
}

/** The server answered this call (a refusal included) though a copy of it may still lie here: its task's next call goes. */
export function callAnswered(id: string): void {
  answered.add(id);
  wakeTurns();
}

/** The earlier unanswered call of its task this one waits behind; null — none, it goes. */
export function aheadOf(id: string): string | null {
  const ahead = callsAhead(id);
  return ahead.length > 0 ? ahead[ahead.length - 1].id : null;
}

/** The key a call's variables carry: a move's `requestId`, a route's `client_request_id`, a thread message's `id`. */
export function callKeyOf(variables: unknown): string | null {
  const v = variables as { requestId?: unknown; client_request_id?: unknown; id?: unknown } | null | undefined;
  const key = v?.requestId ?? v?.client_request_id ?? v?.id;
  return typeof key === "string" ? key : null;
}

/** A pending call as the mutation cache holds it — enough to tell its state. */
type CallInCache = { state: { status?: string; variables?: unknown; isPaused?: boolean; failureCount?: number; failureReason?: unknown } };

/**
 * A pending call's state for the screens (D-266): its own (`callStateOf`) — or, while it waits for an
 * earlier call of its task, that call's: the card and the queue's line say where the earlier one is.
 * `all` — the mutation cache's calls; an earlier call only kept here speaks by why its last try failed.
 */
export function stateOfCall(call: CallInCache, all: readonly CallInCache[]): CallState {
  const seen = new Set<string>();
  let current = call;
  for (;;) {
    const key = callKeyOf(current.state.variables);
    const ahead = key ? aheadOf(key) : null;
    if (!ahead || seen.has(ahead)) return callStateOf(current.state);
    seen.add(ahead);
    const before = all.find((other) => other.state.status === "pending" && callKeyOf(other.state.variables) === ahead);
    if (before) {
      current = before;
      continue;
    }
    if (flying.has(ahead)) return "sending";
    const kept = stored().find((entry) => entry.id === ahead);
    return kept?.failed === "server" ? "silent" : kept ? "offline" : "sending";
  }
}

/** «Стереть и выйти» (D-130 §9): nothing of the person stays in the queue — his words, reasons, reports. */
export function dropOutboxOf(userId: string): void {
  if (typeof window === "undefined") return;
  const all = read();
  const rest = all.filter((e) => !isOf(e, userId));
  for (const entry of all) if (isOf(entry, userId) && held.delete(entry.id)) say("release", entry.id);
  // nor comes back: what is kept of his, and every call of his on the wire now, is erased (a call
  // nobody could be named for is of the person this page shows)
  for (const entry of all) if (isOf(entry, userId)) erased.add(entry.id);
  for (const [id, who] of flying) if (who === userId || who === null) erased.add(id);
  // …and every call of his waiting for its turn (D-266): it does not go when the call before it ends
  for (const id of waiting) if (!all.some((e) => e.id === id && e.userId !== undefined && e.userId !== userId)) erased.add(id);
  if (rest.length !== all.length) write(rest);
  // and his refused messages kept for the thread
  const refused = readRefused();
  const others = refused.filter((kept) => kept.userId !== userId);
  for (const kept of refused) if (kept.userId === userId) erased.add(kept.id);
  if (others.length !== refused.length) writeRefused(others);
  // a call waiting behind one erased now goes, or — erased itself — is let go (`startCallInTurn`)
  wakeTurns();
}

export function enqueue(entry: Omit<OutboxEntry, "at">): void {
  if (typeof window === "undefined") return;
  // erased by «Стереть и выйти»: a late retry or error handler does not bring the call back (D-266)
  if (erased.has(entry.id)) return;
  const all = read();
  const place = all.findIndex((e) => e.id === entry.id);
  // a call kept again under its key stays the tap's: the person who made it, not who is here now
  const userId = entry.userId ?? all[place]?.userId ?? ownerAtTap() ?? undefined;
  const next: OutboxEntry = { ...entry, at: Date.now(), ...(userId ? { userId } : {}) };
  // …and keeps its place: the queue goes in the order the keys first came, so two taps of one task
  // never swap when the earlier one is kept again after the later (D-266)
  write(place < 0 ? [...all, next] : all.map((e, index) => (index === place ? next : e)));
}

export function dequeue(id: string): void {
  if (typeof window === "undefined") return;
  if (held.delete(id)) say("release", id);
  const all = read();
  const rest = all.filter((e) => e.id !== id);
  if (rest.length !== all.length) write(rest);
  // a refused message sent again by «повторить» and taken: its kept words are done with
  forgetRefusedMessage(id);
}

/** A tap inside its «Отменить» window (D-139): on the phone already, not yet to be sent. */
export function hold(entry: Omit<OutboxEntry, "at">): void {
  // its place among the task's calls is the tap's, not the end of its window (D-266)
  joinLane(entry);
  held.add(entry.id);
  say("hold", entry.id);
  enqueue(entry);
}

/** The window is over: the entry is an ordinary one now — the call goes out and closes it. */
export function release(id: string): void {
  if (!held.delete(id)) return;
  say("release", id);
  for (const listener of listeners) listener();
}

/** How many calls the server did not take since this page opened — refused, or failed (OfflineBanner). */
let turnedDown = 0;

/**
 * A call of the queue was not taken — said before it leaves the queue, so the line that sees the queue
 * empty already knows: «Отправил» only when all of it was taken (D-266). Its refusal says itself.
 */
export function noteTurnedDown(): void {
  turnedDown += 1;
  for (const listener of listeners) listener();
}

/** The count of `noteTurnedDown`, for the queue's line to compare — a plain read, safe while a screen draws. */
export function outboxTurnedDown(): number {
  return turnedDown;
}

/** How many entries went for age since the last call, by why; the count starts over. */
export function takeStale(): StaleCount {
  const count = stale;
  stale = { offline: 0, server: 0 };
  return count;
}

/**
 * What the person hears of the taps that went for age (OutboxReplay): «без связи» only when there was
 * no network — a tap the server kept failing for a day is said so (D-266). Null — nothing went.
 */
export function staleWords({ offline, server }: StaleCount): string | null {
  const count = offline + server;
  if (count === 0) return null;
  const why = server === 0 ? "больше суток без связи" : offline === 0 ? "сервер больше суток не принимал" : "больше суток без связи или сервер не принимал";
  return `Не отправил ${count} ${pluralRu(count, ["действие", "действия", "действий"])}: ${why}. Сделай ещё раз, если нужно`;
}

/**
 * Notes why an entry's try did not go, when that changed: `server` — the server failed it or did not
 * answer; `network` — no network. Written only on a change, so a pass rewrites nothing it need not.
 */
function failedOn(entry: OutboxEntry, why: "server" | "network"): void {
  const failed = why === "server" ? "server" : undefined;
  if (entry.failed === failed) return;
  const all = read();
  const at = all.findIndex((e) => e.id === entry.id);
  if (at < 0) return;
  const next: OutboxEntry = { ...all[at] };
  if (failed) next.failed = failed;
  else delete next.failed;
  all[at] = next;
  write(all);
}

const DEAD_NETWORK = /failed to fetch|networkerror|network request failed|load failed|fetch failed/i;

/** The server's own words for a refusal (lib/api/respond.ts), when it gave any, and its code. */
async function refusalOf(res: Response): Promise<{ words: string; code: string | null }> {
  try {
    const body = (await res.json()) as { error?: { message_ru?: unknown; code?: unknown } } | null;
    const code = typeof body?.error?.code === "string" ? body.error.code : null;
    if (typeof body?.error?.message_ru === "string") return { words: body.error.message_ru, code };
    return { words: "сервер не принял", code };
  } catch {
    // no body: the status says enough
  }
  return { words: "сервер не принял", code: null };
}

/** The task's status as the person may read it now (`tasks` under RLS); null — not known. */
export type TaskStatusReader = (taskId: string) => Promise<string | null>;

/** What the person hears of a tap refused because its task was revoked meanwhile (D-266). */
export const REVOKED_WORDS = "задачу отозвали";

export type ReplayResult = {
  sent: number;
  left: number;
  /** The server's words for each tap it refused — shown to the person, never swallowed. */
  refused: string[];
};

/**
 * What an entry has to wait behind (D-266): the taps of one task keep their order (a message, then
 * «Выполнено»); outside the tasks, the calls of one route (a report, then its edit). A new task
 * (`POST /api/tasks`) is nobody's but its own.
 */
export function laneOf(entry: Pick<OutboxEntry, "id" | "kind" | "path" | "payload">): string {
  if (entry.kind === "message") {
    const taskId = (entry.payload as { task_id?: unknown } | null)?.task_id;
    return typeof taskId === "string" ? `task:${taskId}` : `entry:${entry.id}`;
  }
  const task = /^\/api\/tasks\/([^/?#]+)(?:[/?#]|$)/.exec(entry.path);
  if (task) return `task:${task[1]}`;
  if (entry.path === "/api/tasks") return `entry:${entry.id}`;
  return `path:${entry.path}`;
}

/**
 * «Так нельзя: статус уже изменился» to a tap that waited for the network: was its task revoked
 * meanwhile? Then the person hears that (D-266), not that the tap was wrong. Asked of the task's
 * own row; no reader, or a read that fails or keeps silent, leaves the server's words.
 */
async function revokedSince(lane: string, taskStatus: TaskStatusReader | undefined): Promise<boolean> {
  if (!taskStatus || !lane.startsWith("task:")) return false;
  try {
    return (await within(taskStatus(lane.slice("task:".length)), REQUEST_TIMEOUT_MS)) === "revoked";
  } catch {
    return false;
  }
}

/** The answer, or null when it did not come in `ms` (the write itself is left to finish or fail). */
async function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** «сообщение «оставил на складе у Серика» не принято — …»: the words, cut to a glance. */
function quoted(text: string | null | undefined): string {
  const words = (text ?? "").replace(/\s+/g, " ").trim();
  return words.length > 40 ? `«${words.slice(0, 39).trimEnd()}…»` : words ? `«${words}»` : "";
}

/**
 * Send what is left of the signed-in person, oldest first. A dead network or a 401 ends the pass and
 * keeps everything; a server that failed (5xx) or did not answer in time keeps the entry and holds
 * back only its lane (`laneOf`) — the others go. A 2xx closes an entry, and so does a 4xx — the
 * server has spoken, and its words go back to the caller to be shown; a refused message keeps its
 * words for its thread (`refusedMessagesOf`), a move refused on a task revoked meanwhile is said
 * as such (`taskStatus`, `REVOKED_WORDS`). Another person's taps stay for him.
 */
export async function replayOutbox(writeMessage?: MessageWriter, taskStatus?: TaskStatusReader): Promise<ReplayResult> {
  const entries = read();
  const result: ReplayResult = { sent: 0, left: 0, refused: [] };
  // lanes with an entry that stays: what comes after it there must wait for it
  const stuck = new Set<string>();
  for (const entry of entries) {
    // erased by «Стереть и выйти» while this pass was on its way: it does not go
    if (erased.has(entry.id)) continue;
    // another person's tap on this device: it goes under his session, never under this one
    if (!isOwners(entry)) continue;
    // still inside its «Отменить» window, here or in another tab: the person may yet take it back
    if (isHeld(entry.id)) continue;
    const lane = laneOf(entry);
    if (stuck.has(lane)) continue;
    // its own call of this page is sending it, or waits to — in its turn, behind an earlier call of its
    // task (`startCallInTurn`): not sent twice, and what comes after it in its lane waits for it (D-266)
    if (flying.has(entry.id) || waiting.has(entry.id)) {
      stuck.add(lane);
      continue;
    }
    if (entry.kind === "message") {
      if (!writeMessage) continue;
      // a `message` entry holds the row useSendMessage wrote (lib/tasks/thread-mutations.ts)
      const row = entry.payload as MessageRow;
      const answer = await within(writeMessage(row), REQUEST_TIMEOUT_MS);
      // no answer in time (here, or the browser client's own deadline): kept, and only this task's
      // taps wait for it — a server that did not answer has not refused the words
      if (answer === null || (answer.error && isRequestTimeout(answer.error))) {
        failedOn(entry, "server");
        stuck.add(lane);
        continue;
      }
      const { error, status } = answer;
      if (error && DEAD_NETWORK.test(error.message)) {
        failedOn(entry, "network");
        break;
      }
      // signed out: nothing more can be replayed now — the words wait for the person's next sign-in
      if (error && status === 401) break;
      // the server failed (5xx) or the call ended without its answer: that is no refusal — the words
      // stay and go again under their id on a later pass, each after a longer pause (OutboxReplay)
      if (error && !/duplicate key/i.test(error.message) && !isRefusal(status)) {
        failedOn(entry, "server");
        stuck.add(lane);
        continue;
      }
      // a duplicate id is the row that did land — its answer was what got lost
      const landed = !error || /duplicate key/i.test(error.message);
      if (!landed) noteTurnedDown();
      dequeue(entry.id);
      if (landed) {
        result.sent += 1;
        continue;
      }
      keepRefusedMessage(entry, row);
      result.refused.push(`сообщение ${quoted(row.content) || "из переписки"} не принято — текст остался в задаче`);
      continue;
    }
    let res: Response;
    try {
      res = await fetchWithin(entry.path, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(entry.payload),
      });
    } catch (error) {
      // no answer in time: it may be this call the server hangs on — the other lanes go on
      if (error instanceof RequestTimeout) {
        failedOn(entry, "server");
        stuck.add(lane);
        continue;
      }
      failedOn(entry, "network");
      break; // still no network: keep this and everything after it
    }
    if (res.status === 401) break; // signed out: nothing more can be replayed now
    if (res.status >= 500) {
      // the server failed, it did not refuse: tried again next time, its lane waits for it
      failedOn(entry, "server");
      stuck.add(lane);
      continue;
    }
    if (!res.ok) noteTurnedDown();
    dequeue(entry.id);
    if (res.ok) {
      result.sent += 1;
      continue;
    }
    const { words, code } = await refusalOf(res);
    result.refused.push(code === "invalid_transition" ? ((await revokedSince(lane, taskStatus)) ? REVOKED_WORDS : words) : words);
  }
  result.left = read().filter((e) => isOwners(e) && !isHeld(e.id)).length;
  return result;
}

/* ------------------------------------------------- refused messages, kept */

const REFUSED_KEY = "pulse.outbox.refused.v1";
/** A refused message's words stay this long — long enough to be found after a weekend. */
export const REFUSED_KEEP_MS = 7 * 24 * 3_600_000;

/** A message written without network that the server would not take: its row, for its thread. */
export type RefusedMessage = { id: string; taskId: string; row: MessageRow; userId?: string; at: number };

function readRefused(): RefusedMessage[] {
  try {
    const raw = window.localStorage.getItem(REFUSED_KEY);
    const list = raw ? (JSON.parse(raw) as RefusedMessage[]) : [];
    const fresh = list.filter((kept) => Date.now() - kept.at < REFUSED_KEEP_MS);
    if (fresh.length !== list.length) writeRefused(fresh);
    return fresh;
  } catch {
    return [];
  }
}

function writeRefused(list: RefusedMessage[]): void {
  try {
    if (list.length === 0) window.localStorage.removeItem(REFUSED_KEY);
    else window.localStorage.setItem(REFUSED_KEY, JSON.stringify(list));
  } catch {
    // a full store: the toast of the replay still says it, the words in it
  }
}

function keepRefusedMessage(entry: OutboxEntry, row: MessageRow): void {
  // erased by «Стереть и выйти» while its last try was on its way: its words are not kept again
  if (erased.has(entry.id)) return;
  const rest = readRefused().filter((kept) => kept.id !== entry.id);
  // `at` — the tap: the thread shows the row at the time it was written
  writeRefused([...rest, { id: entry.id, taskId: row.task_id, row, ...(entry.userId ? { userId: entry.userId } : {}), at: entry.at }]);
}

/** The signed-in person's refused messages of a task, oldest first. */
export function refusedMessagesOf(taskId: string): RefusedMessage[] {
  if (typeof window === "undefined" || owner === null) return [];
  return readRefused().filter((kept) => kept.taskId === taskId && kept.userId === owner);
}

/** A refused message sent at last, or let go. */
export function forgetRefusedMessage(id: string): void {
  if (typeof window === "undefined") return;
  const list = readRefused();
  const rest = list.filter((kept) => kept.id !== id);
  if (rest.length !== list.length) writeRefused(rest);
}

/**
 * A thread as read, with the person's refused messages of the task under it as failed rows — the
 * words stay on the screen with «повторить» (lib/tasks/thread.ts `messageState`), never lost (D-266).
 * A row the thread holds already (sent at last, or failed on screen) is not added twice.
 */
export function withRefusedMessages(taskId: string, rows: TaskMessage[]): TaskMessage[] {
  const kept = refusedMessagesOf(taskId).filter((refused) => !rows.some((row) => row.id === refused.id));
  if (kept.length === 0) return rows;
  const failed = kept.map(
    (refused, index): TaskMessage => ({
      ...refused.row,
      // after everything the server has: a kept row has no place of its own in the thread
      seq: Number.MAX_SAFE_INTEGER - kept.length + index,
      created_at: new Date(refused.at).toISOString(),
      meta: { ...(refused.row.meta as Record<string, unknown> | null), pending: true, failed: true } as TaskMessage["meta"],
      // the person's own row: «Вы», no name needed
      sender: null,
    }),
  );
  return [...rows, ...failed];
}
