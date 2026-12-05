/**
 * How the wall comes back by itself after an error (its own error page, app/tv/error.tsx): a TV has
 * no mouse and nobody presses «Повторить». The page asks the server whether the base answers — first
 * after five seconds, then twice as long each time, at most a minute apart — and reloads the moment
 * it does. A wall that falls over again right after a reload (a scene that breaks on its data) does
 * not reload every few seconds: each reload in a row waits twice as long as the one before, up to
 * ten minutes; the count lives in the tab's sessionStorage and is cleared once the wall has stayed
 * up for five minutes. Pure functions: the timings are checked by test, not on a television.
 */

export const PROBE_FIRST_MS = 5_000;
export const PROBE_MAX_MS = 60_000;
export const RELOAD_FIRST_GAP_MS = 30_000;
export const RELOAD_MAX_GAP_MS = 10 * 60_000;
/** A wall that has run this long without falling over starts its count of reloads afresh. */
export const STAYED_UP_MS = 5 * 60_000;

export const RECOVER_KEY = "pulse.tv.recover";

/** The reloads the error page has made in a row, and when the last one was. */
export type RecoverMark = { reloads: number; at: number };

/** Wait before the probe number `attempt` (0, 1, 2, …) of one error page. */
export function probeDelayMs(attempt: number): number {
  return Math.min(PROBE_FIRST_MS * 2 ** Math.max(0, attempt), PROBE_MAX_MS);
}

/** The earliest moment the next reload may come after `mark`; none made yet — at once. */
export function reloadAllowedAt(mark: RecoverMark | null): number {
  if (!mark || mark.reloads <= 0) return 0;
  return mark.at + Math.min(RELOAD_FIRST_GAP_MS * 2 ** (mark.reloads - 1), RELOAD_MAX_GAP_MS);
}

/** What the probe's answer means: the server and the base answer (signed in or not) — or not yet. */
export function serverAnswers(status: number | null): boolean {
  return status !== null && status > 0 && status < 500;
}

export function readRecoverMark(storage: Pick<Storage, "getItem"> | null): RecoverMark | null {
  try {
    const raw = storage?.getItem(RECOVER_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<RecoverMark>;
    return typeof value.reloads === "number" && typeof value.at === "number" ? { reloads: value.reloads, at: value.at } : null;
  } catch {
    return null;
  }
}

/** The mark of a reload about to happen. */
export function nextRecoverMark(mark: RecoverMark | null, now: number): RecoverMark {
  return { reloads: (mark?.reloads ?? 0) + 1, at: now };
}
