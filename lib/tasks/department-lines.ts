import { shortName } from "@/lib/people/names";
import { departmentPath, type Department } from "@/lib/people/org";

import type { DepartmentOverview } from "./department-queries";
import { pluralRu } from "./status-text";

/**
 * How the director's screens say a department (D-224), the phone and the computer alike: its line
 * «Продажи · Марат · 7 в работе · 1 просрочена» (CONTRACT §1) and the one line that reaches him
 * unasked. The phone's «Задачи» orders the rows here (`departmentLines`); the desk folds its table
 * under the same words (lib/desk/departments.ts).
 */

/* -------------------------------------------------------------------------- */
/* The words                                                                    */
/* -------------------------------------------------------------------------- */

/** The head's short name, or the vacancy in its one word. */
export function headWord(head: { full_name: string } | null | undefined): string {
  return head ? shortName(head.full_name) || "Без руководителя" : "Без руководителя";
}

type Figures = Pick<DepartmentOverview, "open" | "in_work" | "waiting" | "overdue">;

/**
 * What a department is at, in the director's words: «7 в работе · 2 не приняты · 1 ждёт решения ·
 * 1 просрочена». «Не приняты» are the open ones neither in work nor waiting for the head (`sent`):
 * without them three open tasks with two in work would read as two. A figure of nothing is not
 * said; nothing open at all — «нет открытых задач».
 */
export function figuresWords(figures: Figures | undefined): string {
  if (!figures) return "";
  const untaken = Math.max(0, figures.open - figures.in_work - figures.waiting);
  const parts = [
    figures.in_work > 0 ? `${figures.in_work} в работе` : null,
    untaken > 0 ? `${untaken} ${pluralRu(untaken, ["не принята", "не приняты", "не принято"])}` : null,
    figures.waiting > 0 ? `${figures.waiting} ${pluralRu(figures.waiting, ["ждёт решения", "ждут решения", "ждут решения"])}` : null,
    figures.overdue > 0 ? `${figures.overdue} ${pluralRu(figures.overdue, ["просрочена", "просрочены", "просрочено"])}` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "нет открытых задач";
}

/* -------------------------------------------------------------------------- */
/* The one line that reaches the director unasked                              */
/* -------------------------------------------------------------------------- */

/** How many working days late a department task must be to reach the director (`settings.departments.overdue_days`, D-224). */
export const OVERDUE_DAYS_DEFAULT = 2;

/** The company's threshold, read defensively: an integer 0..14, else the default; 0 — never. */
export function overdueDaysOf(settings: unknown): number {
  const section = settings && typeof settings === "object" ? (settings as Record<string, unknown>).departments : undefined;
  const value = section && typeof section === "object" ? (section as Record<string, unknown>).overdue_days : undefined;
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 14 ? value : OVERDUE_DAYS_DEFAULT;
}

/**
 * The exception to the director's quiet (CONTRACT §0.5, D-224): «В отделах: 2 просрочены больше 2
 * дней» — the days in digits, as the server's morning digest says them — while any department has a
 * task late past the company's threshold; null otherwise, and always with the threshold at 0. The
 * database counts `stale` with the threshold itself.
 */
export function staleLine(overview: readonly Pick<DepartmentOverview, "stale">[] | undefined, overdueDays: number): string | null {
  if (!overview || overdueDays <= 0) return null;
  const stale = overview.reduce((sum, row) => sum + Math.max(0, row.stale), 0);
  if (stale === 0) return null;
  const days = overdueDays % 10 === 1 && overdueDays % 100 !== 11 ? "дня" : "дней";
  return `В отделах: ${stale} ${pluralRu(stale, ["просрочена", "просрочены", "просрочено"])} больше ${overdueDays} ${days}`;
}

/* -------------------------------------------------------------------------- */
/* The phone's rows                                                            */
/* -------------------------------------------------------------------------- */

export type DepartmentLine = {
  id: string;
  /** «Продажи», or «Продажи › Опт» for a department inside another */
  name: string;
  /** the head's screen name, or «Без руководителя» */
  head: string;
  /** nobody heads it: the head's place is said in the colour of attention */
  vacant: boolean;
  /** «7 в работе · 1 просрочена»; «нет открытых задач» when there is nothing */
  figures: string;
  open: number;
  /** late past the company's threshold (`settings.departments.overdue_days`) */
  stale: number;
};

type Named = { id: string; full_name: string };

/**
 * Every department of the company as a row: the ones with work late past the threshold first,
 * then the rest in the order of the structure («Продажи», «Продажи › Опт», «Склад»). `people` —
 * the roster, for the heads' names; `overview` absent — the figures are not read yet.
 */
export function departmentLines(
  departments: readonly Department[],
  overview: readonly DepartmentOverview[] | undefined,
  people: readonly Named[] = [],
): DepartmentLine[] {
  const counts = new Map((overview ?? []).map((row) => [row.department_id, row]));
  const byId = new Map(people.map((person) => [person.id, person]));
  const lines = departments.map((department) => {
    const row = counts.get(department.id);
    const head = department.head_id ? byId.get(department.head_id) : undefined;
    return {
      id: department.id,
      name: departmentPath(department, departments),
      head: department.head_id && !head ? "" : headWord(head),
      vacant: !department.head_id,
      figures: overview ? figuresWords(row ?? { open: 0, in_work: 0, waiting: 0, overdue: 0 }) : "",
      open: row?.open ?? 0,
      stale: row?.stale ?? 0,
    };
  });
  return lines.sort((a, b) => Number(b.stale > 0) - Number(a.stale > 0) || a.name.localeCompare(b.name, "ru"));
}

/** The rows of a department's line in one string, the empty parts left out — for an aria label and the tests. */
export function lineText(line: DepartmentLine): string {
  return [line.name, line.head, line.figures].filter(Boolean).join(" · ");
}
