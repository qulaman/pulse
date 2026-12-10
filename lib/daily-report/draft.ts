/**
 * What the phone keeps of an unsent daily report (D-152): the words typed on /report survive a
 * reload or an update, and «Сдать» on Лента hands them in (D-167, tasks/032). One key, one day — a
 * draft of another day is no draft. Every read and write may fail (private mode, a full store):
 * then there is simply no draft. The report asks no «Пришёл / Ушёл» (D-198): a draft kept by an
 * older build still carries them under the same key — only its words are read. D-270: the draft
 * keeps the day's load too; a draft of an older build has none and reads as before.
 *
 * D-270: one phone may serve a whole office (the code sign-in, D-135), and a sign-out does not
 * clear this key — so a draft says who wrote it, and nobody else gets it: another person's draft
 * is not read and is wiped; while the reader is not known yet, a signed draft is not read (and
 * kept). A draft of an older build is unsigned and reads as before. Who reads: the caller says it,
 * else the person `bindDraftReader` was told of — the day's hooks keep it (lib/daily-report/queries.ts).
 */
import { asDayLoad } from "./load";
import type { DayLoad } from "./types";

export const DRAFT_KEY = "pulse.daily-report.draft.v1";

export type Draft = {
  date: string;
  summary: string;
  /**
   * D-270: the day's load as the form holds it — a value, or null when the person took it off.
   * Absent — the person has not touched it: the form shows what is saved.
   */
  day_load?: DayLoad | null;
  /** Who wrote it (`profiles.id`); absent — an older build's, or written before the person was known. */
  user_id?: string;
};

/** One per mounted reader of the day: who it sees signed in (null — not known yet). */
const bindings = new Set<{ userId: string | null }>();

/** The person signed in on this tab, as the latest mounted reader sees them; null — nobody, or not known yet. */
function boundReader(): string | null {
  let last: string | null = null;
  for (const binding of bindings) last = binding.userId;
  return last;
}

/**
 * The day's hooks tell who is signed in (`useMe`): the default reader of every draft call, for as
 * long as the hook is mounted — several rows may hold it at once, one leaving does not unbind the
 * others. Returns the unbinding.
 */
export function bindDraftReader(userId: string | null): () => void {
  const binding = { userId };
  bindings.add(binding);
  return () => void bindings.delete(binding);
}

/**
 * The draft of the given day, or null. `reader` — who asks; absent — the bound person
 * (`bindDraftReader`); null — not known.
 */
export function readDraft(date: string, reader: string | null = boundReader()): Draft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    const draft = raw ? (JSON.parse(raw) as Partial<Record<keyof Draft, unknown>> | null) : null;
    if (!draft) return null;
    const author = typeof draft.user_id === "string" && draft.user_id ? draft.user_id : null;
    if (author && author !== reader) {
      // somebody else's words never go out under this person's name; theirs are not kept for them either
      if (reader) window.localStorage.removeItem(DRAFT_KEY);
      return null;
    }
    if (draft.date !== date) return null;
    const kept: Draft = { date, summary: typeof draft.summary === "string" ? draft.summary : "" };
    if (author) kept.user_id = author;
    // null is said on purpose (nothing picked); a code this build does not know says nothing
    if (draft.day_load === null) kept.day_load = null;
    else {
      const load = asDayLoad(draft.day_load);
      if (load) kept.day_load = load;
    }
    return kept;
  } catch {
    return null;
  }
}

/** Keeps the draft; null forgets whatever is kept. */
export function writeDraft(draft: Draft | null): void {
  try {
    // an absent load or author stays absent (JSON drops undefined)
    if (draft) {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ date: draft.date, summary: draft.summary, day_load: draft.day_load, user_id: draft.user_id }));
    } else window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // private mode or a full store: the form still holds the words while the screen is open
  }
}

/** The report of that day is in: its draft goes; a draft of another day is not touched. */
export function clearDraft(date: string, reader: string | null = boundReader()): void {
  if (readDraft(date, reader)) writeDraft(null);
}
