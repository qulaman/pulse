import { aboveTone, checksWords, returnedWords, type AboveLane } from "@/lib/tasks/chain";
import { pluralRu } from "@/lib/tasks/status-text";
import type { Tone } from "@/lib/tasks/tone";

import type { FocusKind } from "./focus";
import type { HomeStage } from "./stage";

/**
 * The large line of the employee's home (D-264), piece by piece. The words themselves are the
 * product's own (`employeeOpening`); this file only decides which piece is said first, what colour
 * each wears, and what the line says when the one thing that presses is a deadline. Pure — the
 * screen hands in what it has read, the tests pin the order.
 */

const HOUR = 3_600_000;

/** What a piece of the line counts; `soon` — a deadline hours away («Срок близко»), which the opening line does not name. */
export type VerdictLead = "fresh" | "rework" | "overdue" | "soon";

export type VerdictPiece = { text: string; tone: Tone };

export type HomeVerdict = {
  /** the pieces of the large line, the first one about the deed that stands as «Главное сейчас» */
  parts: VerdictPiece[];
  /** what the line had no room for, said quietly under it */
  rest: string | null;
  /** the colour of the day: the loudest of what is said */
  tone: Tone;
};

/** What a piece counts, read off its words: «1 новая задача», «2 на доработке», «1 просрочена». */
function leadOf(text: string): VerdictLead | null {
  if (text.includes("просроч")) return "overdue";
  if (text.includes("доработ")) return "rework";
  if (text.includes("нов")) return "fresh";
  return null;
}

/**
 * Which piece of the line the main deed belongs to — by the deed's kind (`focusOf`) and, for work
 * in hand, the stage of its order. null — the main deed is not something the line counts (work
 * going in time, the day's report, nothing).
 */
export function leadPiece(kind: FocusKind | null, stage: HomeStage | null): VerdictLead | null {
  if (kind === "accept") return "fresh";
  if (kind === "redo") return "rework";
  if (kind === "finish" && stage === "overdue") return "overdue";
  if (kind === "finish" && stage === "soon") return "soon";
  return null;
}

/**
 * A deadline that is close, said for the large line. An hour or more away — whole hours: the line
 * stands for an hour, the figures under it count the minutes. In the last hour it is said in
 * figures — «Срок через 8 мин»; the screen wakes with each of them (`nextEdgeMs`).
 *
 * The line is written at a mark and stands until the next one, while the card's figures tick on. So
 * it names the minute those figures show for the stretch AHEAD (`clockOf` one second on): written at
 * 50:00 sharp it says «49 мин» — what the card reads a second later and for the whole minute.
 */
export function soonWords(leftMs: number): string {
  // the second the card's figures step into next: a countdown shows the second it is in
  const ahead = Math.max(0, Math.ceil(leftMs / 1_000) - 1);
  const hours = Math.floor((ahead * 1_000) / HOUR);
  if (hours >= 1) return `Срок через ${hours} ч`;
  return `Срок через ${Math.max(1, Math.floor(ahead / 60))} мин`;
}

/** A closed day in the large line: «Всё сдано · 4 из 4» — the count is the ring's (`dayProgress`). */
export function closedWords(done: number, total: number): string {
  return `Всё сдано · ${done} из ${total}`;
}

/** Who checks a piece of handed-in work now, or `returned` — the order above went back to the head (`checkOf`). */
export type Checker = AboveLane | "returned";

/**
 * Work that waits for somebody else's check, in the pieces of the large line (D-269) — handed in, or
 * accepted by the head while the order above is open: «Ждёт проверки директора», «2 ждут проверки
 * руководителя», «1 ждёт проверки директора, 1 возвращена на доработку». The words and colours are the
 * chain's (`lib/tasks/chain.ts`): waiting for a check grey, a return above orange. Empty — nothing waits.
 */
export function checksLine(checkers: readonly Checker[]): VerdictPiece[] {
  const checked = checkers.filter((one): one is AboveLane => one !== "returned");
  const returned = checkers.length - checked.length;
  const lanes = new Set(checked);
  // two counts side by side are both said in figures
  const counted = checked.length > 0 && returned > 0;
  const pieces: VerdictPiece[] = [];
  if (checked.length > 0) pieces.push({ text: checksWords(checked.length, lanes.size === 1 ? checked[0]! : null, { counted }), tone: aboveTone({ kind: "review", by: "director" }) });
  if (returned > 0) pieces.push({ text: returnedWords(returned, { counted }), tone: aboveTone({ kind: "returned" }) });
  return pieces;
}

/**
 * The line of the employee's home.
 *
 * `line` — the opening words without the greeting («1 новая задача, 1 просрочена») and `tone` — their
 * tone. While something calls, the pieces keep their own colours — a late one is red wherever it
 * stands — and are put in the order of the cards under the line: first the piece of the deed that is
 * «Главное сейчас» (`lead`), then the rest, the loudest first. With nothing calling and a deadline
 * hours away (`soonLeftMs` — the orders at «Срок близко», the nearest first) the line is about that
 * deadline, in amber: green «в работе, нового нет» over a card that says «Срок близко» would argue
 * with it. `holds` — how many pieces the large line takes; the others go into `rest`. `closed` — the
 * day is closed (`DayProgress.closed`: something was handed in today and nothing is left in hand):
 * with nothing else to say the line says so in green, «Всё сдано · 4 из 4», instead of the greeting alone.
 * `checks` — the pieces of `checksLine`: with nothing in hand and nothing calling, work that waits for
 * somebody else's check is what the line says, in its own colours (D-269) — the home never stands on the greeting
 * alone, as if there were no work; under a closed day they go quietly under it.
 */
export function employeeVerdict({
  line,
  tone,
  lead,
  soonLeftMs = [],
  holds = 2,
  closed = null,
  checks = [],
}: {
  line: string;
  tone: Tone;
  lead: VerdictLead | null;
  soonLeftMs?: readonly number[];
  holds?: number;
  closed?: { done: number; total: number } | null;
  checks?: readonly VerdictPiece[];
}): HomeVerdict {
  const calls = tone === "warn" || tone === "danger";
  if (!calls && soonLeftMs.length > 0) {
    const more = soonLeftMs.length - 1;
    return {
      parts: [{ text: soonWords(soonLeftMs[0]), tone: "warn" }],
      rest: more > 0 ? `${more} ${pluralRu(more, ["срок", "срока", "сроков"])} близко` : null,
      tone: "warn",
    };
  }
  const checksSaid = (from: number) => checks.slice(from).map((piece) => piece.text).join(", ") || null;
  if (!line && closed) return { parts: [{ text: closedWords(closed.done, closed.total), tone: "ok" }], rest: checksSaid(0), tone: "ok" };
  if (!line && checks.length > 0) return { parts: checks.slice(0, holds), rest: checksSaid(holds), tone: checks[0]!.tone };
  const pieces = line ? (/^\d/.test(line) ? line.split(", ") : [line]) : [];
  if (!calls) return { parts: pieces.slice(0, holds).map((text) => ({ text, tone })), rest: pieces.slice(holds).join(", ") || null, tone };
  const all: VerdictPiece[] = pieces.map((text) => ({ text, tone: pieceTone(leadOf(text)) }));
  const first = lead ? all.find((piece) => leadOf(piece.text) === lead) : undefined;
  const others = all.filter((piece) => piece !== first);
  const sorted = [...(first ? [first] : []), ...others.filter((piece) => piece.tone === "danger"), ...others.filter((piece) => piece.tone !== "danger")];
  const parts = sorted.slice(0, holds);
  // the light of the day: red while anything is late, else the colour of the piece said first
  const light: Tone = tone === "danger" ? "danger" : (parts[0]?.tone ?? tone);
  return { parts, rest: sorted.slice(holds).map((piece) => piece.text).join(", ") || null, tone: light };
}

/**
 * The colour of a piece — the colour of the cards it counts (the one map, `lib/tasks/tone.ts`): new
 * orders blue, returns orange, late work red; a piece that counts something else (the evening's
 * report) stays amber — it waits for the person.
 */
function pieceTone(lead: VerdictLead | null): Tone {
  if (lead === "overdue") return "danger";
  if (lead === "fresh") return "fresh";
  if (lead === "rework") return "redo";
  return "warn";
}

/**
 * The colour of a line of news from the other side: the stage the order has just come to — a new
 * order (or one the director insists on) blue, a return orange. Whatever else the line says — a word
 * written, an order accepted or recalled, a deadline moved — keeps the phrase's own colour.
 */
export function newsTone(phrase: { tone: "danger" | "warn" | "ok" | "muted"; message?: true }, status: string): Tone {
  if (phrase.message || phrase.tone !== "warn") return phrase.tone;
  return status === "sent" ? "fresh" : status === "rework" ? "redo" : phrase.tone;
}

/**
 * A line of news cut in two for the place of the large line: what happened — «Срок перенесён»,
 * «Директор вернул на доработку» — in large type, and what it is about under it, quietly. Whole, the
 * phrase runs past the two lines the place holds and loses its last word, which is the news itself.
 * `quoted` — the order's title as the phrase quotes it (`quoteTitle`). A phrase that carries
 * somebody's words after a colon («Директор пишет по «…»: «…»») keeps the words for the quiet line.
 */
export function splitNews(text: string, quoted: string): { text: string; quote: string | null } {
  if (!quoted || !text.includes(quoted)) return { text, quote: null };
  const bare = text.replace(quoted, "").replace(/\s{2,}/g, " ").trim();
  const colon = bare.indexOf(":");
  const said = colon >= 0 ? bare.slice(colon + 1).trim() : "";
  const head = (colon >= 0 ? bare.slice(0, colon) : bare).trim().replace(/\s+по$/, "");
  if (!head) return { text, quote: null };
  return { text: head, quote: said || quoted.slice(1, -1) };
}
