import { pluralRu } from "@/lib/tasks/status-text";

import type { TvLoadRow } from "./queries";

/**
 * The «Команда» scene's grid by the size of the team (D-185, D-194): a scene of three people must look finished,
 * not three names hanging in the middle of an empty wall — and a card always shows all of its person: the name,
 * the surname, the position and the figures with their words, whole. Pure functions, checked by a test.
 *
 *  - up to three people — one row of large cards across the wall;
 *  - four — two rows of two wide cards;
 *  - five and six — two rows of three;
 *  - seven to twelve — the same cards on pages, shared out evenly: seven and eight are two pages of four wide
 *    cards, nine to twelve two pages of up to six (nine is five and four, not six and three). A third row or a
 *    fourth column would leave no room for a card's words at a size read across the room;
 *  - more — the list of the big company: sixteen names a page, the number of tasks right after the name.
 *
 * The scene shows fewer people on a page, it never cuts a line of a card (D-185).
 *
 * Only good figures go up (D-45): tasks in work and what was accepted, never a zero, never a lateness.
 */

export type TeamSize = "large" | "wide" | "medium" | "compact";

export type TeamGrid = { cols: number; rows: number; size: TeamSize; perPage: number };

const WIDE: TeamGrid = { cols: 2, rows: 2, size: "wide", perPage: 4 };
const MEDIUM: TeamGrid = { cols: 3, rows: 2, size: "medium", perPage: 6 };
/** Sixteen names a page — four rows of four read from three metres. */
const COMPACT: TeamGrid = { cols: 4, rows: 4, size: "compact", perPage: 16 };

/** The most people the scene shows as cards; a bigger team is the list. */
export const TEAM_CARDS_MAX = 12;

export function teamGrid(count: number): TeamGrid {
  if (count <= 3) return { cols: Math.max(1, count), rows: 1, size: "large", perPage: 3 };
  if (count === 4) return WIDE;
  if (count <= 6) return MEDIUM;
  if (count <= 8) return WIDE;
  if (count <= TEAM_CARDS_MAX) return MEDIUM;
  return COMPACT;
}

/**
 * How many people stand on each page. Cards are shared out evenly, the earlier pages one fuller (nine people on
 * pages of six are five and four); the list fills each page of sixteen and leaves the rest to the last.
 */
export function teamPages(count: number, grid: TeamGrid): number[] {
  if (count <= 0) return [];
  const pages = Math.ceil(count / grid.perPage);
  if (grid.size === "compact") return Array.from({ length: pages }, (_, page) => Math.min(grid.perPage, count - page * grid.perPage));
  const base = Math.floor(count / pages);
  const fuller = count % pages;
  return Array.from({ length: pages }, (_, page) => base + (page < fuller ? 1 : 0));
}

/**
 * Three large cards in a row hold a first name of seven letters at the headline size («Алексей», «Айгерим»); with a
 * longer one among them the three step down together — one size for the row, and no name broken in the middle.
 */
export const LARGE_NAME_LETTERS = 7;

export function largeNamesFit(firstNames: readonly string[], cols: number): boolean {
  return cols < 3 || firstNames.every((name) => name.length <= LARGE_NAME_LETTERS);
}

export type TeamFigure = { key: "work" | "done"; value: number; label: string };

/**
 * A card's figures with their words: «2 задачи в работе», «3 готово за неделю» (the week holds today; a base without
 * the week — «готово сегодня»). Nothing to say — no figure: no zero and no «задач нет» on the wall (D-45, D-185).
 * The big company's list keeps the bare number.
 */
export function teamFigures(row: Pick<TvLoadRow, "active" | "done_today" | "done_week">): TeamFigure[] {
  const figures: TeamFigure[] = [];
  if (row.active > 0) figures.push({ key: "work", value: row.active, label: pluralRu(row.active, ["задача в работе", "задачи в работе", "задач в работе"]) });
  const week = row.done_week ?? 0;
  const today = row.done_today ?? 0;
  if (week > 0) figures.push({ key: "done", value: week, label: "готово за неделю" });
  else if (today > 0 && row.done_week === undefined) figures.push({ key: "done", value: today, label: "готово сегодня" });
  return figures;
}

/** The line under a card's surname: the position, unless it only repeats the surname («Ербол Сотрудник», «Сотрудник»). */
export function teamPosition(row: Pick<TvLoadRow, "name" | "position">): string | null {
  const position = row.position?.trim() || null;
  if (!position) return null;
  const words = row.name.trim().toLocaleLowerCase("ru").split(/\s+/).slice(1).join(" ");
  return words === position.toLocaleLowerCase("ru") ? null : position;
}
