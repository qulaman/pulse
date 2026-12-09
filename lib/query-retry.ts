import { isRequestTimeout, RequestTimeout } from "@/lib/api/deadline";
import { isNetworkError } from "@/lib/net";

/**
 * Whether a failed tap is tried again (TanStack's `retry` of the mutations; `failureCount` — the
 * failures before this one): only a dead network, or a silent server for a call the outbox keeps —
 * every other failure surfaces at once — and at most six times; the call waits in the outbox
 * meanwhile and goes later under the same key (DoD «Оффлайн», principle 7). A call nothing keeps
 * that got no answer in time is said at once: the person's «Повторить» is the retry (D-266).
 */
export function retryMutation(failureCount: number, error: unknown): boolean {
  if (error instanceof RequestTimeout && !error.queued) return false;
  return isNetworkError(error) && failureCount < 6;
}

/**
 * The pause before the next try. A dead network: short and even (2 s, 4 s … 12 s) — it comes back
 * any second. A server that took 20 s and said nothing: growing (5 s, 10 s, 20 s … 160 s) — the
 * person has been told «Сервер не отвечает» after the first, and seven 20-second tries in a row would
 * only lean on a server that is already struggling (D-266).
 */
export function mutationRetryDelay(failureCount: number, error: unknown): number {
  if (isRequestTimeout(error)) return Math.min(300_000, 5_000 * 2 ** failureCount);
  return Math.min(15_000, 2_000 * (failureCount + 1));
}

/**
 * Whether a failed read is asked again (TanStack's `retry` of the queries). Once, as before, for
 * any failure but a refusal of who asks: 401 (no session) and 403 (not theirs) say the same the
 * second time — a head's screens asked the director's routes again and again (live pass
 * 2026-12-01). The status is read where the fetchers leave it: `status` of the error (`ApiError`),
 * of its `cause`, or «… 401» / «… 403» at the end of its message. A row not there for the reader
 * (`notVisible`) is not asked again either, nor a read past its deadline: a second 20 s of waiting
 * would only hold «Повторить» away from the person (D-266).
 */
export function retryQuery(failureCount: number, error: unknown): boolean {
  if (refusedByWho(error) || notVisible(error) || isRequestTimeout(error)) return false;
  return failureCount < 1;
}

/**
 * «0 rows» of a read for one row (`.single()`: 406, `PGRST116`) is an answer, not a failure: the row is
 * not there for this reader (RLS) — asked again, it is not there again (live pass 2026-12-01, a group's
 * head opening his subtask read the order above three times). Read from the code or status of the
 * error or its `cause`, or from PostgREST's own words in the message.
 */
export function notVisible(error: unknown): boolean {
  const own = error && typeof error === "object" ? (error as { code?: unknown; status?: unknown }) : null;
  const cause = (error as { cause?: unknown } | null)?.cause;
  const theirs = cause && typeof cause === "object" ? (cause as { code?: unknown; status?: unknown }) : null;
  if (own?.code === "PGRST116" || theirs?.code === "PGRST116" || own?.status === 406 || theirs?.status === 406) return true;
  const message = error instanceof Error ? error.message : "";
  return /result contains 0 rows|Cannot coerce the result to a single JSON object|multiple \(or no\) rows returned/i.test(message);
}

const REFUSED: ReadonlySet<number> = new Set([401, 403]);

function statusOf(value: unknown): number | null {
  if (!value || typeof value !== "object") return null;
  const status = (value as { status?: unknown }).status;
  return typeof status === "number" ? status : null;
}

export function refusedByWho(error: unknown): boolean {
  const own = statusOf(error);
  if (own !== null) return REFUSED.has(own);
  const cause = statusOf((error as { cause?: unknown } | null)?.cause);
  if (cause !== null) return REFUSED.has(cause);
  const message = error instanceof Error ? error.message : "";
  return /\b(401|403)\s*$/.test(message);
}
