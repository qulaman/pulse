import { isNetworkError, NetworkError } from "@/lib/net";

/**
 * How long a call of ours waits for the server's answer (D-266). A server that has not answered by
 * then is, to the person, the same as a dead network: the call fails the same way and, where it has
 * an outbox, waits there under its key — a slow answer must not hold «Отправляю…» for minutes.
 */
export const REQUEST_TIMEOUT_MS = 20_000;
/** Speech routes (recognition and parsing): a model on a long phrase may take most of a minute. */
export const SPEECH_TIMEOUT_MS = 75_000;
/** Files in Supabase Storage (voice and photos, up and down): a big photo on a weak signal is slow. */
export const FILE_TIMEOUT_MS = 75_000;

/** What a call says when its deadline passed and nothing keeps it — the person tries again by hand. */
export const SLOW_SERVER = "Сервер не ответил вовремя";
/** What a call says when its deadline passed and the outbox keeps it: it goes under its key later. */
export const SILENT_SERVER = "Сервер не отвечает — отправлю, как ответит";

/**
 * The server did not answer in time. A NetworkError — every caller of our own routes treats it as a
 * dead network, and a retry goes under the same idempotency key (principle 7): a call that did land
 * meanwhile comes back as a harmless duplicate.
 *
 * `code` is the one an aborted fetch has: supabase-js's libraries do not repeat an aborted call on
 * their own (PostgREST repeats a failed GET three times), so the deadline stays the deadline.
 */
export class RequestTimeout extends NetworkError {
  readonly code = "ABORT_ERR";
  /**
   * @param queued the call waits in the outbox under its key: it is tried again by itself (the
   *   mutation's retries, then the outbox) — one that is not is said once, for the person's own
   *   «Повторить» (lib/query-retry.ts `retryMutation`).
   */
  constructor(
    message?: string,
    readonly queued: boolean = false,
  ) {
    super(message);
    this.name = "RequestTimeout";
  }
}

/**
 * Whether a failure is a passed deadline: the error itself, or what supabase-js made of it — PostgREST
 * puts «RequestTimeout: …» into its error's message, Storage keeps it as `originalError` — or the
 * `cause` a reader wrapped it in.
 */
export function isRequestTimeout(error: unknown): boolean {
  if (error instanceof RequestTimeout) return true;
  if (!error || typeof error !== "object") return false;
  const { message, originalError, cause } = error as { message?: unknown; originalError?: unknown; cause?: unknown };
  if (typeof message === "string" && /\bRequestTimeout\b/.test(message)) return true;
  return originalError instanceof RequestTimeout || (cause !== undefined && cause !== error && isRequestTimeout(cause));
}

/**
 * Where a call still on its way stands (a TanStack mutation's state), for the screens' words (D-266):
 * `offline` — paused, or its last try found no network; `silent` — its last try got no answer in time
 * (the server is there and says nothing); `sending` — on its way, nothing failed yet.
 */
export type CallState = "sending" | "offline" | "silent";

/** Failures calls paused on — no network, or the app out of sight: once a call goes on, they are behind it. */
const pausedOn = new WeakSet<object>();

/**
 * A call's state is the one source of what both the card and the queue's line say (D-266): a dead
 * network the call paused on is behind it once the call goes on (`notePausedCalls`) — it is on its way
 * again until a try of it fails anew. A try that failed for the network while the phone counts itself
 * online (a network that is there and carries nothing) is still `offline`.
 */
export function callStateOf(state: { isPaused?: boolean; failureCount?: number; failureReason?: unknown }): CallState {
  if (state.isPaused) return "offline";
  if (!state.failureCount) return "sending";
  const reason = state.failureReason;
  if (isRequestTimeout(reason)) return "silent";
  if (!isNetworkError(reason)) return "sending";
  return reason && typeof reason === "object" && pausedOn.has(reason) ? "sending" : "offline";
}

/**
 * Hears the mutation cache (QueryProvider subscribes it before any screen): a call that pauses keeps
 * the failure it paused on here, so `callStateOf` knows the call is on its way again when it goes on.
 */
export function notePausedCalls(event: { type: string; action?: { type: string }; mutation?: { state: { failureReason?: unknown } } }): void {
  if (event.type !== "updated" || event.action?.type !== "pause") return;
  const reason = event.mutation?.state.failureReason;
  if (reason && typeof reason === "object") pausedOn.add(reason);
}

/**
 * Where the queue stands as a whole, for its one line (OfflineBanner) — from the very states the cards
 * say (D-266): no network on the phone → `offline`; a call the server took and did not answer →
 * `silent`; a call whose last try found no network → `offline`; else `sending`. `calls` — the states of
 * this session's pending calls; `kept` — what the outbox keeps, by why its last try did not go. The
 * outbox keeps a copy of every call of this session that failed, so it is the calls that speak for
 * those; more kept than calls means some wait there on their own (an earlier session's, or out of
 * tries) — for the network, as their cards say.
 */
export function queueStateOf({ isOnline, calls, kept }: { isOnline: boolean; calls: readonly CallState[]; kept: { silent: number; offline: number } }): CallState {
  if (!isOnline) return "offline";
  if (kept.silent > 0 || calls.includes("silent")) return "silent";
  if (calls.includes("offline") || kept.offline > calls.length) return "offline";
  return "sending";
}

/**
 * Whether the queue's line says «Отправил» as the queue empties (OfflineBanner): it was being sent, it
 * is empty now on a phone online, and none of it was turned down since it began to go (`turnedDown`
 * against `since`, lib/outbox.ts `outboxTurnedDown`) — a refused or failed tap says itself (D-266).
 */
export function saysSent({ was, draining, isOnline, turnedDown, since }: { was: boolean; draining: boolean; isOnline: boolean; turnedDown: number; since: number }): boolean {
  return was && !draining && isOnline && turnedDown === since;
}

/**
 * The queue's line by its state (OfflineBanner): short, so it stays one line on the narrowest phone
 * whatever the count — the promise «отправлю, как ответит» is the toast's and the task screen's (D-266).
 */
export function queueWords(state: CallState, count: number): string {
  const queue = `${count} в очереди`;
  if (state === "silent") return `Сервер не отвечает · ${queue}`;
  if (state === "offline") return `Нет связи · ${queue}`;
  return `Отправляю · ${queue}`;
}

/**
 * `fetch` with a deadline: past `ms` without the answer's head the request is aborted and
 * RequestTimeout is thrown; a dead network throws what fetch throws. The caller's own signal still
 * cancels it (its own abort, not a timeout). A plain module, so the outbox (which the client imports)
 * can use it without a cycle.
 */
export async function fetchWithin(input: RequestInfo | URL, init: RequestInit = {}, ms: number = REQUEST_TIMEOUT_MS, message?: string): Promise<Response> {
  const controller = new AbortController();
  const theirs = init.signal ?? (typeof Request !== "undefined" && input instanceof Request ? input.signal : null);
  const cancel = () => controller.abort(theirs?.reason);
  if (theirs?.aborted) cancel();
  else theirs?.addEventListener("abort", cancel, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, ms);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) throw new RequestTimeout(message);
    throw error;
  } finally {
    clearTimeout(timer);
    theirs?.removeEventListener("abort", cancel);
  }
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

/**
 * The deadline of a call of the browser's supabase-js, by where it goes: Storage — 75 s; Realtime —
 * none (its HTTP side belongs to the live channel, which is not ours to cut); the rest — tables,
 * functions, sign-in — 20 s.
 */
export function supabaseDeadlineOf(url: string): number | null {
  let path: string;
  try {
    path = new URL(url, "http://local").pathname;
  } catch {
    return REQUEST_TIMEOUT_MS;
  }
  if (path.startsWith("/realtime/")) return null;
  if (path.startsWith("/storage/")) return FILE_TIMEOUT_MS;
  return REQUEST_TIMEOUT_MS;
}

/**
 * The browser supabase-js client's `global.fetch` (lib/supabase/client.ts, D-266). A call past its
 * deadline fails as an ordinary failed request: PostgREST answers `{ error: «RequestTimeout: …»,
 * status: 0 }`, Storage a StorageUnknownError, Auth a retryable fetch error that keeps the session.
 * The body is never touched, so a retry carries the same idempotency key. The live channel's socket
 * is a WebSocket — it never comes here.
 */
export const supabaseFetch: typeof fetch = (input, init) => {
  const ms = supabaseDeadlineOf(urlOf(input));
  if (ms === null) return fetch(input, init);
  return fetchWithin(input, init ?? {}, ms, SLOW_SERVER);
};
