/**
 * A move a person made met a sign-in that had died (401): the app goes to the sign-in screen at once
 * (`postJson`), and that screen says why and that the typed words wait (D-266) — «Вход закончился —
 * войдите снова. Текст сохранён». The note rides in this tab's sessionStorage over the reload; the
 * task screens forget it once the person is in again, and it is not said after half an hour anyway.
 */

const KEY = "pulse.session-gone";
const FRESH_MS = 30 * 60_000;

export type SessionGone = "kept" | "gone";

/** The note as kept, if it is still fresh. Pure. */
export function sessionGoneOf(raw: string | null, now: number): SessionGone | null {
  if (!raw) return null;
  try {
    const note = JSON.parse(raw) as { state?: unknown; at?: unknown };
    if ((note.state !== "kept" && note.state !== "gone") || typeof note.at !== "number") return null;
    return now - note.at < FRESH_MS ? note.state : null;
  } catch {
    return null;
  }
}

/** Says on the sign-in screen that the sign-in ended; `kept` — the words typed into the move are on the phone. */
export function markSessionGone(kept: boolean): void {
  if (typeof window === "undefined") return;
  try {
    const now = Date.now();
    // a «kept» note is not turned into a plain one by a second failed call
    const was = sessionGoneOf(window.sessionStorage.getItem(KEY), now);
    window.sessionStorage.setItem(KEY, JSON.stringify({ state: kept || was === "kept" ? "kept" : "gone", at: now }));
  } catch {
    // private mode: the sign-in screen says nothing more than it always did
  }
}

export function readSessionGone(): SessionGone | null {
  if (typeof window === "undefined") return null;
  try {
    return sessionGoneOf(window.sessionStorage.getItem(KEY), Date.now());
  } catch {
    return null;
  }
}

/** The person is in again: the note has been said. */
export function clearSessionGone(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // nothing kept
  }
}

/** The words of the note. */
export function sessionGoneWords(state: SessionGone): string {
  return state === "kept" ? "Вход закончился — войдите снова. Текст сохранён" : "Вход закончился — войдите снова";
}
