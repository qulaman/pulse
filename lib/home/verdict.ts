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

/** What a piece of the line counts; `soon` — a deadline inside a day, which the opening line does not name. */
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
 * A deadline inside a day, said for the large line. Whole hours and nothing finer: the line stands
 * for an hour and is not redrawn every minute — the figures under it count the minutes.
 */
export function soonWords(leftMs: number): string {
  const hours = Math.floor(leftMs / HOUR);
  return hours >= 1 ? `Срок через ${hours} ч` : "Срок меньше чем через час";
}

/**
 * The line of the employee's home.
 *
 * `line` — the opening words without the greeting («1 новая задача, 1 просрочена») and `tone` — their
 * tone. While something calls, the pieces keep their own colours — a late one is red wherever it
 * stands — and are put in the order of the cards under the line: first the piece of the deed that is
 * «Главное сейчас» (`lead`), then the rest, the loudest first. With nothing calling and a deadline
 * inside a day (`soonLeftMs`, the nearest first) the line is about that deadline, in amber: green
 * «в работе, нового нет» over a card that says «Срок близко» would argue with it. `holds` — how many
 * pieces the large line takes; the others go into `rest`.
 */
export function employeeVerdict({
  line,
  tone,
  lead,
  soonLeftMs = [],
  holds = 2,
}: {
  line: string;
  tone: Tone;
  lead: VerdictLead | null;
  soonLeftMs?: readonly number[];
  holds?: number;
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
  const pieces = line ? (/^\d/.test(line) ? line.split(", ") : [line]) : [];
  if (!calls) return { parts: pieces.slice(0, holds).map((text) => ({ text, tone })), rest: pieces.slice(holds).join(", ") || null, tone };
  const all: VerdictPiece[] = pieces.map((text) => ({ text, tone: leadOf(text) === "overdue" ? "danger" : "warn" }));
  const first = lead ? all.find((piece) => leadOf(piece.text) === lead) : undefined;
  const others = all.filter((piece) => piece !== first);
  const sorted = [...(first ? [first] : []), ...others.filter((piece) => piece.tone === "danger"), ...others.filter((piece) => piece.tone !== "danger")];
  return { parts: sorted.slice(0, holds), rest: sorted.slice(holds).map((piece) => piece.text).join(", ") || null, tone };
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
