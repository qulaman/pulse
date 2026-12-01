import { shortName } from "@/lib/people/names";
import { departmentPath, type Department } from "@/lib/people/org";

import { doerStatus } from "./department";
import type { DepartmentOverview } from "./department-queries";
import { pluralRu, type TaskStatus } from "./status-text";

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

/**
 * The director's own tasks the people of a department have (D-241): open, in work (taken, redone),
 * not taken yet, and handed back to him (handed in, refused). He runs them, so they colour nothing
 * here: a late one is in work, red only in his own list above.
 */
export type LaneFigures = { open: number; in_work: number; untaken: number; back: number };

const LANE_IN_WORK = new Set(["accepted", "in_progress", "rework"]);

/**
 * The figures of the director's open tasks given to a department's people (`scheduled` waits for the
 * morning: not open yet). `doers` — the live subtask of each task a head passed down, by task id
 * (`delegatesByParent`): such a task is counted by the one who does it (`doerStatus`, D-194) — «не
 * принята» until he takes it, though the head took it.
 */
export function laneFigures(tasks: readonly { id?: string; status: string }[], doers?: ReadonlyMap<string, { status: TaskStatus }>): LaneFigures {
  const figures: LaneFigures = { open: 0, in_work: 0, untaken: 0, back: 0 };
  for (const task of tasks) {
    const delegate = task.id ? doers?.get(task.id) : undefined;
    const status: string = delegate ? doerStatus(task as { status: TaskStatus }, delegate) : task.status;
    if (status === "done" || status === "revoked" || status === "scheduled") continue;
    figures.open += 1;
    if (LANE_IN_WORK.has(status)) figures.in_work += 1;
    else if (status === "sent") figures.untaken += 1;
    else figures.back += 1;
  }
  return figures;
}

/**
 * A department's line with the director's own tasks to its people (D-241), so the line never says
 * «нет открытых задач» over work there is: only his — «1 в работе · от вас», «2 в работе · 1 не
 * принята · от вас»; both — the department's words and «ещё 2 от вас». His tasks add no red and no
 * «просрочена»: what is late of his is red in his own list above, and the line's alarm stays with the
 * work its head runs (D-224).
 */
export function workWords(own: Figures | undefined, lane: LaneFigures | undefined): string {
  if (!lane || lane.open === 0) return figuresWords(own);
  if (own && own.open > 0) return `${figuresWords(own)} · ещё ${lane.open} от вас`;
  const parts = [
    lane.in_work > 0 ? `${lane.in_work} в работе` : null,
    lane.untaken > 0 ? `${lane.untaken} ${pluralRu(lane.untaken, ["не принята", "не приняты", "не принято"])}` : null,
    lane.back > 0 ? `${lane.back} ${pluralRu(lane.back, ["ждёт вас", "ждут вас", "ждут вас"])}` : null,
  ].filter(Boolean);
  return `${parts.join(" · ")} · от вас`;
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
 * the roster, for the heads' names; `overview` absent — the figures are not read yet. `lane` — the
 * director's own open tasks to each department's people, by department (D-241, `laneFigures`): the
 * line counts them too, quietly (`workWords`).
 */
export function departmentLines(
  departments: readonly Department[],
  overview: readonly DepartmentOverview[] | undefined,
  people: readonly Named[] = [],
  lane?: ReadonlyMap<string, LaneFigures>,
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
      figures: overview ? workWords(row ?? { open: 0, in_work: 0, waiting: 0, overdue: 0 }, lane?.get(department.id)) : "",
      open: (row?.open ?? 0) + (lane?.get(department.id)?.open ?? 0),
      stale: row?.stale ?? 0,
    };
  });
  return lines.sort((a, b) => Number(b.stale > 0) - Number(a.stale > 0) || a.name.localeCompare(b.name, "ru"));
}

/** The rows of a department's line in one string, the empty parts left out — for an aria label and the tests. */
export function lineText(line: DepartmentLine): string {
  return [line.name, line.head, line.figures].filter(Boolean).join(" · ");
}
