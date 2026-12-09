import type { TaskStatus } from "./status-text";

/**
 * What the person typed into a move of a task — the report of «Выполнено», the reason of «Не могу» —
 * kept on the phone by person and task until the move has gone (D-266): the server took it, or it
 * waits in the outbox with the words inside. A closed sheet, a reload, a sign-in that died on the way
 * (401 sends the app to the sign-in screen) — the words are in the field when the sheet opens again.
 * Only the person who typed them gets them back: another person signed in on the same phone reads
 * none, a sign-out leaves them for their owner, «Стереть и выйти» takes them away (`dropDraftsOf`).
 */
export type DraftKind = "report" | "reason";

/** Whose words and for which task: the person signed in when they were typed. */
export type DraftOf = { owner: string; taskId: string };

/** `text` "" — the field was emptied by hand: it opens empty, not with the words of a failed send. */
export type DraftStore = Record<string, { text: string; at: number }>;

const KEY = "pulse.task-drafts.v1";
/** Older than this the words are stale: the task has moved on, the person has written it again. */
export const DRAFT_MAX_AGE_MS = 7 * 24 * 3_600_000;

const slot = (of: DraftOf, kind: DraftKind) => `${of.owner}:${of.taskId}:${kind}`;

/** A slot named for its owner — `owner:task:kind`; one without an owner is nobody's to give back. */
const isOwned = (key: string) => key.split(":").length === 3;

/** The words of a move kept as a draft: the report of a hand-in, the reason of a refusal; none for the rest. */
export function draftKindOf(toStatus: TaskStatus): DraftKind | null {
  return toStatus === "pending_review" ? "report" : toStatus === "declined" ? "reason" : null;
}

/**
 * The store with these words in their slot. Blank words over words kept say «emptied by hand» — the
 * field must not come back with older words; blank words over nothing keep nothing. Pure.
 */
export function withDraft(store: DraftStore, of: DraftOf, kind: DraftKind, text: string, now: number): DraftStore {
  const key = slot(of, kind);
  const blank = !text.trim();
  if (blank && !(key in store)) return store;
  const next = blank ? "" : text;
  if (store[key]?.text === next) return store;
  return { ...store, [key]: { text: next, at: now } };
}

/** The store without this slot: the move has gone, its words with it. Pure. */
export function withoutDraft(store: DraftStore, of: DraftOf, kind: DraftKind): DraftStore {
  const key = slot(of, kind);
  if (!(key in store)) return store;
  const { [key]: _gone, ...rest } = store;
  void _gone;
  return rest;
}

/** The store without anything of this person. Pure. */
export function withoutOwner(store: DraftStore, owner: string): DraftStore {
  const keep = Object.entries(store).filter(([key]) => !key.startsWith(`${owner}:`));
  return keep.length === Object.keys(store).length ? store : Object.fromEntries(keep);
}

/** The store without the slots older than `DRAFT_MAX_AGE_MS` or kept for nobody. Pure. */
export function freshDrafts(store: DraftStore, now: number): DraftStore {
  const keep = Object.entries(store).filter(([key, draft]) => isOwned(key) && draft && typeof draft.text === "string" && now - (draft.at ?? 0) < DRAFT_MAX_AGE_MS);
  return keep.length === Object.keys(store).length ? store : Object.fromEntries(keep);
}

/** This person's words for this task's move: null — none kept, "" — the field was emptied by hand. Pure. */
export function draftIn(store: DraftStore, of: DraftOf, kind: DraftKind, now: number): string | null {
  const draft = store[slot(of, kind)];
  return draft && typeof draft.text === "string" && now - draft.at < DRAFT_MAX_AGE_MS ? draft.text : null;
}

/** What a failed move carries that the person may have typed anew since. */
type WordsOfMove = { toStatus: TaskStatus; reason?: string; report?: { text?: string; file_path?: string; partial?: boolean } };

/**
 * A failed move sent again («Повторить», D-266) with the words the person typed since — the sheet
 * reopened, the report written on: the draft, not the words of the try that failed. A refusal takes
 * the draft only while it is still a refusal (one of `reasons` chosen); a report emptied by hand goes
 * without words, its photo and «не всё» as they were. Pure.
 */
export function withLatestWords<T extends WordsOfMove>(move: T, draft: string | null, reasons: readonly string[]): T {
  if (draft === null) return move;
  if (move.toStatus === "pending_review") {
    const text = draft.trim() || undefined;
    const report = { ...move.report, text };
    return { ...move, report: report.text || report.file_path || report.partial ? report : undefined };
  }
  if (move.toStatus === "declined") {
    const refusal = reasons.some((reason) => draft === reason || draft.startsWith(`${reason}. `));
    return refusal ? { ...move, reason: draft } : move;
  }
  return move;
}

function load(): DraftStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as DraftStore) : {};
  } catch {
    return {};
  }
}

function save(store: DraftStore) {
  try {
    if (Object.keys(store).length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // private mode or a full store: the words live as long as the sheet does
  }
}

/** This person's words for this task's move on this phone: null — none, "" — emptied by hand. */
export function readDraft(of: DraftOf | null | undefined, kind: DraftKind): string | null {
  if (!of || typeof window === "undefined") return null;
  return draftIn(load(), of, kind, Date.now());
}

/** Keeps what is typed now. Nobody known as signed in — nothing is kept: the words could not be given back to their owner. */
export function writeDraft(of: DraftOf | null | undefined, kind: DraftKind, text: string): void {
  if (!of || typeof window === "undefined") return;
  const now = Date.now();
  const before = load();
  const next = withDraft(freshDrafts(before, now), of, kind, text, now);
  if (next !== before) save(next);
}

/** The move has gone: its words are not needed on the phone any more; null — the task is over, all of its words go. */
export function dropDraft(of: DraftOf | null | undefined, kind: DraftKind | null): void {
  if (!of || typeof window === "undefined") return;
  const kinds: readonly DraftKind[] = kind ? [kind] : ["report", "reason"];
  const before = load();
  const next = kinds.reduce((store, each) => withoutDraft(store, of, each), before);
  if (next !== before) save(next);
}

/** «Стереть и выйти»: nothing this person typed stays on the device. */
export function dropDraftsOf(owner: string): void {
  if (typeof window === "undefined") return;
  const before = load();
  const next = withoutOwner(before, owner);
  if (next !== before) save(next);
}
