/**
 * The pure moves of the report form on /report (D-270): a task in the person's hands written into
 * the words with one tap, and what the submit says about the day's load. The words stay one text —
 * a task's line is only a start the person writes on from.
 */
import type { DayLoad } from "./types";

/** A title as one line: inner runs of spaces and line breaks folded, the ends trimmed. */
function oneLine(title: string): string {
  return title.replace(/\s+/g, " ").trim();
}

/** What may stand before a task's name at the start of a line: spaces and one list mark. */
const LEAD = /^\s*(?:[-–—•*·]\s*)?/;
/** What may follow it for the line to be that task's: the end, or a dash, colon or stop after spaces. */
const TAIL = /^\s*(?:$|[—–\-:.,])/;

/** The line (without its list mark, lower case) starts with the name and goes on as a task's line does. */
function namesLine(body: string, name: string): boolean {
  return body.startsWith(name) && TAIL.test(body.slice(name.length));
}

/**
 * Where a task is already written in the words: the end of the first line that starts with its
 * title (any case, after a list mark) followed by nothing, a dash, a colon or a stop — «Акт сверки —
 * подписали». A title that only turns up inside a sentence, or the start of a longer title
 * («Смета» in «Смета корпус 2 — …»), is not that task's line. `titles` — every task in hand: a line
 * that fits a longer one of them is that one's («Акт сверки: Кровля-Сервис — …» is not «Акт
 * сверки»'s), so both can be written and each tick is right. null — not written.
 */
export function taskLineEnd(text: string, title: string, titles: readonly string[] = []): number | null {
  const name = oneLine(title).toLowerCase();
  if (!name) return null;
  const longer = titles.map((other) => oneLine(other).toLowerCase()).filter((other) => other.length > name.length && other.startsWith(name));
  let start = 0;
  for (const line of text.split("\n")) {
    const body = line.replace(LEAD, "").toLowerCase();
    if (namesLine(body, name) && !longer.some((other) => namesLine(body, other))) return start + line.length;
    start += line.length + 1;
  }
  return null;
}

/**
 * A tap on a task «В работе»: its line «{название} — » goes at the end of the words, on a line of its
 * own, and the caret after it — the person writes on. A task already written keeps the words as they
 * are; the caret goes to the end of its line. Spaces left at the very end are dropped first, so the
 * last line does not carry them over. `titles` — every task in hand (`taskLineEnd`).
 */
export function withTaskLine(text: string, title: string, titles: readonly string[] = []): { text: string; caret: number } {
  const name = oneLine(title);
  if (!name) return { text, caret: text.length };
  const written = taskLineEnd(text, name, titles);
  if (written !== null) return { text, caret: written };
  const line = `${name} — `;
  if (!text.trim()) return { text: line, caret: line.length };
  const head = text.replace(/[ \t]+$/, "");
  const next = head.endsWith("\n") ? `${head}${line}` : `${head}\n${line}`;
  return { text: next, caret: next.length };
}

/** How many tasks «В работе» shows before «Ещё N» (D-270): the field stays on the first screen. */
export const IN_WORK_SHOWN = 3;

/**
 * Which tasks «В работе» shows folded (D-270): the first `limit` as they came (by deadline), and any
 * later one already written in the words — its tick answers the tap. A fold of one is no fold: then
 * all of them. `more` — how many «Ещё N» holds; 0 — no fold.
 */
export function inWorkFold<T extends { title: string }>(tasks: readonly T[], words: string, limit = IN_WORK_SHOWN): { shown: T[]; more: number } {
  const titles = tasks.map((task) => task.title);
  const shown = tasks.filter((task, index) => index < limit || taskLineEnd(words, task.title, titles) !== null);
  const more = tasks.length - shown.length;
  return more > 1 ? { shown, more } : { shown: [...tasks], more: 0 };
}

/**
 * The day's load on the form (D-270) is two things: what the person did in this form (or in their
 * draft) — `picked`: a load, null for one taken off by a tap, undefined for not touched — and what
 * the saved report says. Untouched, the form shows the saved one, whenever the report comes (a stale
 * cache, a read that lands after the screen opened): never a gap the form would then «save».
 */
export function shownLoad(picked: DayLoad | null | undefined, saved: DayLoad | null): DayLoad | null {
  return picked === undefined ? saved : picked;
}

/** The person's load differs from the saved one: «Сохранить» stands. Untouched never does. */
export function loadChanged(picked: DayLoad | null | undefined, saved: DayLoad | null): boolean {
  return picked !== undefined && picked !== saved;
}

/**
 * The `day_load` of a submit (D-270): the picked one; "" — only when the person took it off with
 * their own tap and the saved report has one; undefined — nothing to say, the field is not sent
 * (the base keeps what it has). An untouched form never sends "", whatever the cache said.
 */
export function dayLoadToSend(picked: DayLoad | null | undefined, saved: DayLoad | null): DayLoad | "" | undefined {
  if (picked === undefined) return undefined;
  if (picked) return picked;
  return saved ? "" : undefined;
}
