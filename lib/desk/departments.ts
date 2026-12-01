import { closedAtOf, directorTabOf, type DirectorTab } from "@/lib/tasks/overview";
import { departmentPath, type Department } from "@/lib/people/org";
import { shortName } from "@/lib/people/names";
import { isDepartmentTask, isDirectorTask, workByDepartment, workDepartmentOf, type PlaceOf } from "@/lib/tasks/department";
import { figuresWords, headWord, laneFigures, workWords, type LaneFigures } from "@/lib/tasks/department-lines";
import type { DepartmentOverview } from "@/lib/tasks/department-queries";
import type { DeskReason } from "@/lib/tasks/desk";
import { compareTasks, type Groupable } from "@/lib/tasks/grouping";
import type { TaskStatus } from "@/lib/tasks/status-text";
import type { Tone } from "@/lib/tasks/tone";

/**
 * The departments on the director's desk (D-222, D-224): whose tasks a list shows — the
 * director's own, the departments', all of them — the departments' tasks folded under one line
 * each, who issued a task, what a move on many rows reaches. Pure: the screens read the queries
 * and only draw these. How a department is said is the phone's too (lib/tasks/department-lines.ts).
 */

/** «Мои · Отделы · Все» — the lane of «Задачи» (`?whose=`; the word «lane» is the board's columns). */
export type Whose = "mine" | "departments" | "all";

export const WHOSE: readonly Whose[] = ["mine", "departments", "all"];

export const WHOSE_LABEL: Record<Whose, string> = { mine: "Мои", departments: "Отделы", all: "Все" };

/** The address's lane; «Мои» by default and always in a company with no departments — there the table is as it was. */
export function parseWhose(value: string | null | undefined, hasDepartments: boolean): Whose {
  if (!hasDepartments) return "mine";
  return WHOSE.includes(value as Whose) ? (value as Whose) : "mine";
}

type Laned = { id: string; department_id: string | null };
type Held = Laned & { assignee_id: string };

const NOWHERE: PlaceOf = () => null;

/**
 * Does the task belong to the lane: the director's (no department), the departments' — the work of
 * the people of the departments, whoever gave it (D-241: a department's task, and the director's own
 * task to a person of a department, `placeOf`), or any.
 */
export function fitsWhose(task: Pick<Held, "department_id" | "assignee_id">, whose: Whose, placeOf: PlaceOf = NOWHERE): boolean {
  if (whose === "mine") return isDirectorTask(task);
  if (whose === "departments") return workDepartmentOf(task, placeOf) !== null;
  return true;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * The search of «Задачи» on a department's task answers to its department's name too (E-4): the
 * link «/desk/tasks?whose=departments&q=Склад» — the refusal of «Удалить отдел» — opens that
 * department's tasks. The department's own name, not its path: «Продажи» does not bring the tasks of
 * its group «Опт». The title, the details and the person are `matchesQuery`'s.
 */
export function matchesDepartmentName(
  task: Pick<Laned, "department_id"> & Partial<Pick<Held, "assignee_id">>,
  query: string,
  departments: readonly Pick<Department, "id" | "name">[],
  placeOf: PlaceOf = NOWHERE,
): boolean {
  const needle = query.trim().toLowerCase();
  // the work of the department's people (D-241): the director's own task to one of them answers too
  const place = task.assignee_id ? workDepartmentOf({ department_id: task.department_id, assignee_id: task.assignee_id }, placeOf) : task.department_id;
  if (!needle || !place) return false;
  const name = departments.find((department) => department.id === place)?.name;
  return Boolean(name && name.toLowerCase().includes(needle));
}

/**
 * The lane's rows: the director's list and the departments' list, each kept to its own, once each.
 * `waiting` — the departments' tasks that wait for the director himself (`awaitsDirector`: handed in
 * in a branch with no head all the way up): they stand among his own in «Мои». «Отделы» is the work
 * of the people of the departments (D-241): the departments' tasks and the director's own tasks to
 * people of a department (`placeOf`) — his order a head passed down stands once, as his task «делает
 * Ерлан» (the departments' list leaves its subtask out, `withoutDirectorWork`).
 */
export function whoseRows<T extends Held>(whose: Whose, mine: readonly T[], departments: readonly T[], waiting: ReadonlySet<string> = NONE, placeOf: PlaceOf = NOWHERE): T[] {
  const own = mine.filter((task) => isDirectorTask(task) || waiting.has(task.id));
  if (whose === "mine") return own;
  const theirs = departments.filter(isDepartmentTask);
  const seen = new Set(theirs.map((task) => task.id));
  if (whose === "departments") return [...theirs, ...own.filter((task) => isDirectorTask(task) && !seen.has(task.id) && placeOf(task.assignee_id))];
  const mineSeen = new Set(own.map((task) => task.id));
  return [...own, ...theirs.filter((task) => !mineSeen.has(task.id))];
}

/**
 * The tab of «Задачи» a row stands in. A department's task never waits for the director — its
 * decisions are the head's (D-222) — so it is never «Ждут вас»: open (a refusal included, the head
 * decides it) — «У команды», done or recalled — «Закрытые». The director's own keep their rule —
 * but in the departments' lane, which has no «Ждут вас» (D-224), his task to a person of a
 * department stands «У команды» with its decision on the card (D-241).
 */
export function deskTabOf(task: { status: TaskStatus; department_id: string | null }, reason: DeskReason | null, whose: Whose = "mine"): DirectorTab {
  if (!isDepartmentTask(task) && whose !== "departments") return directorTabOf(task, reason);
  return task.status === "done" || task.status === "revoked" ? "closed" : "working";
}

/* -------------------------------------------------------------------------- */
/* A department's line                                                         */
/* -------------------------------------------------------------------------- */

/**
 * «Продажи › Опт · Марат · 7 в работе · 1 просрочена» — the name and the rest apart: the name heads
 * the table's group, the rest follows in plain words. The words are the phone's too
 * (lib/tasks/department-lines.ts). `lane` — the director's own open tasks to the department's people
 * (D-241, `laneFigures`): the line says them too, quietly — «1 в работе · от вас», «… · ещё 2 от
 * вас» — never «нет открытых задач» over work there is.
 */
export function departmentLine(
  department: Department,
  departments: readonly Department[],
  head: { full_name: string } | null | undefined,
  figures: DepartmentOverview | undefined,
  lane?: LaneFigures,
): { name: string; rest: string } {
  const words = lane ? workWords(figures, lane) : figuresWords(figures);
  return { name: departmentPath(department, departments), rest: [headWord(head), words].filter(Boolean).join(" · ") };
}

/**
 * The director's own open tasks of each department's people, as the line counts them (D-241): his
 * tasks `placeOf` puts in a department, by department; the rest are no department's. `doers` — the live
 * subtask of each one a head passed down (`delegatesByParent`): it counts by the one who does it —
 * «не принята» until he takes it (`doerStatus`, D-194, D-245).
 */
export function laneByDepartment<T extends Held & { status: TaskStatus; delegated_from: string | null }>(
  tasks: readonly T[],
  placeOf: PlaceOf,
  doers?: ReadonlyMap<string, { status: TaskStatus }>,
): Map<string, LaneFigures> {
  const lanes = new Map<string, LaneFigures>();
  for (const [place, pile] of workByDepartment(tasks.filter(isDirectorTask), placeOf)) if (place) lanes.set(place, laneFigures(pile, doers));
  return lanes;
}

/** A department's dot: red while something there is late, quiet otherwise — the director came to look, nothing calls him. */
export function departmentTone(figures: Pick<DepartmentOverview, "overdue"> | undefined): Tone {
  return figures && figures.overdue > 0 ? "danger" : "muted";
}

/* -------------------------------------------------------------------------- */
/* The departments' tasks, a group each                                        */
/* -------------------------------------------------------------------------- */

type Grouped = Held & Groupable & { closed_at: string | null; updated_at: string; delegated_from: string | null };

/** `outside` — the director's tasks to people of no department: «Без отдела», a plain group at the end (D-241). */
export type DepartmentGroup<T> = { key: string; department: Department | null; tasks: T[]; outside?: true };

/** A department's group key in the table. */
export const departmentKey = (id: string | null) => `dept:${id ?? "none"}`;

/** The key of «Без отдела»: not a department's — it is not folded as one, its head says no figures. */
export const OUTSIDE_KEY = "outside";

const closedFirst = (a: Grouped, b: Grouped) => closedAtOf(b).localeCompare(closedAtOf(a));

/**
 * The work a group per department (D-241: the work of its people — the department's tasks and the
 * director's own tasks to its people, `placeOf`), in the order of the structure — a department and
 * then the ones under it (`departmentPath` sorts so), the tasks inside as the tab sorts them. A task
 * of a department the list does not know yet stands in a group of its own, never lost; the director's
 * tasks to people of no department — «Без отдела», last.
 */
export function departmentGroups<T extends Grouped>(
  tasks: readonly T[],
  departments: readonly Department[],
  { closed = false, placeOf = NOWHERE }: { closed?: boolean; placeOf?: PlaceOf } = {},
): DepartmentGroup<T>[] {
  const known = new Map(departments.map((department) => [department.id, department]));
  const piles = new Map<string | null, T[]>();
  let outside: T[] = [];
  // the phone's own laying out (`workByDepartment`): a subtask of the director's order is his order, once
  for (const [place, work] of workByDepartment(tasks, placeOf)) {
    if (place === null) {
      outside = work;
      continue;
    }
    const id = known.has(place) ? place : null;
    const pile = piles.get(id);
    if (pile) pile.push(...work);
    else piles.set(id, [...work]);
  }
  const byTab = closed ? closedFirst : compareTasks;
  const path = (department: Department) => departmentPath(department, departments);
  const order = [...piles.keys()]
    .filter((id): id is string => id !== null)
    .map((id) => known.get(id) as Department)
    .sort((a, b) => path(a).localeCompare(path(b), "ru"));
  const groups: DepartmentGroup<T>[] = order.map((department) => ({
    key: departmentKey(department.id),
    department,
    tasks: [...(piles.get(department.id) ?? [])].sort(byTab),
  }));
  const stray = piles.get(null);
  if (stray?.length) groups.push({ key: departmentKey(null), department: null, tasks: [...stray].sort(byTab) });
  if (outside.length) groups.push({ key: OUTSIDE_KEY, department: null, tasks: [...outside].sort(byTab), outside: true });
  return groups;
}

/**
 * Whether a department's group stands folded: folded by default — the director sees the departments
 * as their lines and opens one when he wants it (CONTRACT §0.5) — open once he opened it, under a
 * filter or a search (each line would hide what was asked for), or while it holds the task in the panel.
 */
export function departmentFolded(key: string, { opened, narrowed, holdsOpen }: { opened: ReadonlySet<string>; narrowed: boolean; holdsOpen: boolean }): boolean {
  return !opened.has(key) && !narrowed && !holdsOpen;
}

/* -------------------------------------------------------------------------- */
/* Who issued a task                                                           */
/* -------------------------------------------------------------------------- */

/**
 * «Выдал»: «Вы» for the director's own, the issuer's short name for a department's (D-222). `mark` —
 * the director's own task stands among the departments' work (D-241: «Отделы», a department's group):
 * it says so quietly, «от вас», beside the heads' «Выдал: Марат».
 */
export function issuerWord(task: { author_id: string; author: { full_name: string } | null }, meId: string, { mark = false }: { mark?: boolean } = {}): string {
  if (task.author_id === meId) return mark ? OWN_MARK : "Вы";
  return shortName(task.author?.full_name) || "—";
}

/** The director's own task among the departments' work (D-241). */
export const OWN_MARK = "от вас";

/**
 * «делает Бекзат» — a task its holder passed down (D-223): who does the work now, the live subtask's
 * person, as the phone's card says it (`directorBylineParts`); «делает Бекзат · ещё не принял» while
 * that person has not taken it (D-194: the task is at its doer's stage, `doerStatus`); null — not
 * passed down (D-245).
 */
export function doerWords(delegate: { status?: TaskStatus; assignee?: { full_name: string } | null } | null | undefined): string | null {
  if (!delegate) return null;
  const words = `делает ${shortName(delegate.assignee?.full_name) || "сотрудник"}`;
  return delegate.status === "sent" || delegate.status === "scheduled" ? `${words} · ещё не принял` : words;
}

/**
 * Whose the task a subtask came from is, over the subtask's title (D-223): «Задача директора» — only
 * an order of the director's lane; «Задача руководителя» — a department's task or a subtask itself;
 * «Поручение выше» — nothing known of it (not there for this reader, gone, not read yet): no name,
 * no link (live pass 2026-12-01).
 */
export function parentWords(parent: { department_id: string | null; delegated_from: string | null } | null | undefined): string {
  if (!parent) return "Поручение выше";
  return parent.department_id != null || parent.delegated_from != null ? "Задача руководителя" : "Задача директора";
}

/** «Марат → Ерлан» — a department task as the director reads it (CONTRACT §1). */
export function handWords(task: { author: { full_name: string } | null; assignee: { full_name: string } | null }): string {
  return [shortName(task.author?.full_name), shortName(task.assignee?.full_name)].filter(Boolean).join(" → ");
}

/**
 * The form «Изменить задачу» of a task its head delegated (D-223, D-226), in one line: another person
 * — a plain «Передать», the server recalls the subtask; any other change — the cascade carries it to
 * the subtask's doer. Names in the nominative only (CONTRACT §1: «Марат → Ерлан»).
 */
export function delegateWords(
  task: { assignee: { full_name: string } | null },
  subtask: { assignee: { full_name: string } | null },
  { moving, changed }: { moving: boolean; changed: boolean },
): string | null {
  const doer = shortName(subtask.assignee?.full_name) || "исполнитель";
  if (moving) return `Задача делегирована: ${shortName(task.assignee?.full_name) || "руководитель"} → ${doer}. Подзадача будет отозвана`;
  return changed ? `${doer} получит ту же правку в своей подзадаче` : `Задача делегирована: ${shortName(task.assignee?.full_name) || "руководитель"} → ${doer}`;
}

/**
 * «Передать» by the director on a department's task, or another person in its form (D-224): the
 * new task is his — the database stamps no department on what the director issues — and the head no
 * longer runs it. Said before the press; null on the director's own tasks.
 */
export function takeOverWords(task: Pick<Laned, "department_id">): string | null {
  return isDepartmentTask(task) ? "Задача станет вашей — руководитель отдела её больше не ведёт" : null;
}

/* -------------------------------------------------------------------------- */
/* Many rows of several departments at once                                    */
/* -------------------------------------------------------------------------- */

/**
 * What a move on many rows reaches beyond the director's own (D-156): the departments' tasks among
 * them, by department, so the bar and the «sure?» say it before the press. Null — only the
 * director's own tasks.
 */
export function departmentsReached(tasks: readonly Pick<Laned, "department_id">[], departments: readonly Department[]): string | null {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    if (!isDepartmentTask(task)) continue;
    const name = departments.find((department) => department.id === task.department_id)?.name ?? "отдел";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  if (counts.size === 0) return null;
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
  const named = [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru"))
    .map(([name, count]) => `${name} · ${count}`)
    .join(", ");
  const own = tasks.length - total;
  return own > 0 ? `из них задачи отделов: ${named}` : `задачи отделов: ${named}`;
}

/* -------------------------------------------------------------------------- */
/* The one line that reaches the director unasked                              */
/* -------------------------------------------------------------------------- */

/**
 * Where «В отделах: 2 просрочены больше 2 дней» leads on the desk (the words — `staleLine` in
 * lib/tasks/department-lines.ts, the phone's too): the departments' tasks in «Задачи», late first.
 */
export const STALE_HREF = "/desk/tasks?whose=departments&tab=working&due=overdue";
