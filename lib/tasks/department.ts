import type { Me, TaskRow } from "./query-core";

/**
 * Whose task it is (D-222, D-224). A task issued by the director is the director's; a
 * task issued inside a department by its head carries that department. That decides who runs
 * the task (accepts, returns, revokes it) and whose screen it may disturb. The SQL twin of
 * `runsTask` is `can_run_task()` — the right itself is checked there, this only keeps a screen
 * from offering a button the database would refuse.
 */
export type LaneTask = Pick<TaskRow, "department_id" | "author_id" | "assignee_id">;

type Who = Pick<Me, "userId" | "role">;

/**
 * What a head reaches: the people of their branch — whom they may give work to — and the
 * departments of their branch, their own and every one below — whose tasks they run. Empty for
 * everybody who heads nothing (`useMyBranch`).
 */
export type Reach = { people: ReadonlySet<string>; departments: ReadonlySet<string> };

export const NO_REACH: Reach = { people: new Set(), departments: new Set() };

/** Issued inside a department by its head. */
export function isDepartmentTask(task: Pick<TaskRow, "department_id">): boolean {
  return task.department_id != null;
}

/** Issued by the director. */
export function isDirectorTask(task: Pick<TaskRow, "department_id">): boolean {
  return task.department_id == null;
}

/**
 * Who accepts, returns and revokes the task. The director may do it to any task; a head — to the
 * tasks of the departments in their branch, whoever wrote them and wherever the person has moved
 * since. A task the director gave their person directly they see and do not run; neither does the
 * head of a department below run a task of the department above, nor a former head a task they
 * once gave: the task belongs to its department, and the department has one head.
 */
export function runsTask(task: Pick<TaskRow, "department_id"> & Partial<LaneTask>, me: Who, reach: Reach): boolean {
  if (me.role === "director") return true;
  if (me.role !== "manager" || task.department_id == null) return false;
  // nobody accepts their own work: a head's own task is run by the head above, or the director
  if (task.assignee_id === me.userId) return false;
  return reach.departments.has(task.department_id);
}

/**
 * May this task count, alarm or colour the person's screen? The director hears only the
 * director's own tasks — a department's work is seen when the director comes for it, folded by
 * department. A head hears the department tasks they run; everybody hears their own orders.
 */
export function ownsNoise(task: LaneTask, me: Who, reach: Reach): boolean {
  if (me.role === "director") return isDirectorTask(task);
  return task.assignee_id === me.userId || runsTask(task, me, reach);
}

/** The task waits for this person's decision: handed in or refused, and theirs to run. */
export function awaitsMyDecision(task: LaneTask & Pick<TaskRow, "status">, me: Who, reach: Reach): boolean {
  if (task.status !== "pending_review" && task.status !== "declined") return false;
  if (me.role === "director") return isDirectorTask(task);
  return runsTask(task, me, reach);
}

/** A department as the head rules read it: who heads it, what it sits in. */
export type Headed = { id: string; head_id: string | null; parent_id: string | null };
/**
 * A person as the head rules read it: a head who has left heads nothing, and a head who is not at
 * work — `availability` vacation or sick leave — is stood in for (D-236). Without `availability` (a
 * read that does not ask for it) the head counts as at work.
 */
export type Staff = { id: string; is_active: boolean; availability?: string | null; full_name?: string };

/** Why a head is not at work: on vacation or on sick leave. */
export type Away = "vacation" | "sick";

/**
 * Not at work (D-236): on vacation or on sick leave — the rule `task_owner()` reads. «Не на месте до
 * …» (`away_until`, D-99) is an hour or a day out of the office, not this: such a head still decides.
 */
export function awayOf(person: Pick<Staff, "availability"> | null | undefined): Away | null {
  return person?.availability === "vacation" || person?.availability === "sick" ? person.availability : null;
}

/**
 * The structure the nearest-head rule reads (`isNearestHead`): the company's departments and the
 * people, for who has left and who is away. People not given (or not read yet) — every head counts as
 * there and at work: the database drops a head who leaves (`head_id → null`).
 */
export type HeadTree = { departments: readonly Headed[]; people?: readonly Staff[] };

/**
 * Who runs a department's task: the nearest head up the tree from the task's department — never the
 * task's own doer (nobody accepts their own work), never somebody who has left, and never a head who
 * is away (D-236: on vacation or sick leave the head above stands in, as for a vacant post). Null —
 * nobody heads the branch at work all the way up: the director runs it (the SQL twin is
 * `task_owner()`). A head the roster has not brought yet counts as there and at work.
 */
export function headOverTask(task: Pick<TaskRow, "department_id" | "assignee_id">, departments: readonly Headed[], people: readonly Staff[] = []): string | null {
  const byId = new Map(departments.map((department) => [department.id, department]));
  const staff = new Map(people.map((person) => [person.id, person]));
  const seen = new Set<string>();
  for (let at = task.department_id ? byId.get(task.department_id) : undefined; at && !seen.has(at.id); at = at.parent_id ? byId.get(at.parent_id) : undefined) {
    seen.add(at.id);
    const head = at.head_id;
    const person = head ? staff.get(head) : undefined;
    if (head && head !== task.assignee_id && person?.is_active !== false && !awayOf(person)) return head;
  }
  return null;
}

/**
 * The head a department's task would answer to if everybody were at work, while that head is away
 * (D-236): who is stood in for and why — the words «за Ерлана: в отпуске» beside the task of whoever
 * decides it now. Null — its nearest head is at work, or there is none.
 */
export function awayHeadOf(
  task: Pick<TaskRow, "department_id" | "assignee_id">,
  departments: readonly Headed[],
  people: readonly Staff[] = [],
): { id: string; away: Away } | null {
  const present = headOverTask(task, departments, people.map((person) => ({ id: person.id, is_active: person.is_active })));
  const away = present ? awayOf(people.find((person) => person.id === present)) : null;
  return present && away ? { id: present, away } : null;
}

/**
 * Who decides a department's work now (D-236): its head while at work; else the nearest head above at
 * work; null — the director. A department not in the list is nobody's.
 */
export function deciderOf(departmentId: string, departments: readonly Headed[], people: readonly Staff[] = []): string | null {
  return headOverTask({ department_id: departmentId, assignee_id: "" }, departments, people);
}

/**
 * A department's task that waits for the director himself (D-224): handed in or refused, and nobody
 * heads its department or any department above it but, at most, the doer — or the heads there are
 * all away (D-236) — the one case a department's work is the director's to decide. It counts, colours
 * and calls like his own. `people` must carry `availability` for an away head to count as away.
 */
export function awaitsDirector(
  task: Pick<TaskRow, "department_id" | "assignee_id" | "status">,
  departments: readonly Headed[],
  people: readonly Staff[] = [],
): boolean {
  if (!isDepartmentTask(task) || (task.status !== "pending_review" && task.status !== "declined")) return false;
  return headOverTask(task, departments, people) === null;
}

/**
 * I am the nearest head of this task (D-224, a head above a group): a department's task whose nearest
 * active head at work up the tree, its doer aside, is me — the very one `task_owner()` sends «На
 * приёмку», «Не может», a question and «Просрочено» to. A head above a group that has a head of its
 * own runs the group's work (`runsTask`) and may decide it, but it does not wait for him: it does not
 * count, call or colour his screens — the number on «Дела», the app icon, «Ждут меня», Лента. While
 * the group's head is away (D-236) it is the head above's again, and not the away head's; back at
 * work — his again. The director's lane is never a head's; nobody is the nearest head of their own
 * work. A tree not read yet names nobody.
 */
export function isNearestHead(task: Pick<TaskRow, "department_id" | "assignee_id">, me: Who, tree: HeadTree | null | undefined): boolean {
  if (me.role !== "manager" || task.department_id == null || task.assignee_id === me.userId || !tree) return false;
  return headOverTask(task, tree.departments, tree.people ?? []) === me.userId;
}

/** A task with what its thread asks (the board row's `question`, `time_request`). */
export type AskingTask = LaneTask & Pick<TaskRow, "status"> & { question?: string | null; time_request?: unknown };

const IN_WORK: ReadonlySet<TaskRow["status"]> = new Set(["sent", "accepted", "in_progress", "rework"]);

/**
 * The task waits for this head's move — the one rule of every number that says «ждут меня» on a
 * head's screens (the «Дела» switch and tab, the app icon, Лента; D-224): handed in, refused, or in
 * work with an open question or a request for time — what «Ждут меня» lists — on a task the head runs
 * and is the nearest head of (`isNearestHead`). A late task is the doer's move and is not counted. No
 * tree given — the wider rule of who runs it, as before the nearest head was known.
 */
export function waitsForHead(task: AskingTask, me: Who, reach: Reach, tree?: HeadTree | null): boolean {
  if (me.role !== "manager" || task.assignee_id === me.userId || !runsTask(task, me, reach)) return false;
  if (tree && !isNearestHead(task, me, tree)) return false;
  if (task.status === "pending_review" || task.status === "declined") return true;
  return IN_WORK.has(task.status) && (Boolean(task.question) || Boolean(task.time_request));
}

type Delegate = Pick<TaskRow, "id" | "delegated_from" | "status" | "assignee_id" | "created_at">;

const CLOSED_DELEGATE: ReadonlySet<TaskRow["status"]> = new Set(["done", "revoked"]);

/**
 * The live subtask of every task that was passed down (D-223): the task stays with the head, the
 * work is with somebody of their branch. One open subtask per task; of several rows the newest wins.
 */
export function delegatesByParent<T extends Delegate>(tasks: readonly T[]): Map<string, T> {
  const live = new Map<string, T>();
  for (const task of tasks) {
    if (!task.delegated_from || CLOSED_DELEGATE.has(task.status)) continue;
    const known = live.get(task.delegated_from);
    if (!known || known.created_at < task.created_at) live.set(task.delegated_from, task);
  }
  return live;
}

const HELD_IN_WORK: ReadonlySet<TaskRow["status"]> = new Set(["accepted", "in_progress", "rework"]);

/**
 * The stage of a task by the one who does it (D-194, D-223): a task its head took and passed down is
 * «не принята» until the person it went to takes it, and in work once he has — whatever the head's own
 * row says. Handed back, refused, closed, or not passed down — the task's own status. `delegate` — its
 * live subtask (`delegatesByParent`). Every count and word «в работе / не принята» of the director's
 * and a head's screens reads a task through it.
 */
export function doerStatus(task: Pick<TaskRow, "status">, delegate: Pick<TaskRow, "status"> | null | undefined): TaskRow["status"] {
  if (!delegate || !(task.status === "sent" || HELD_IN_WORK.has(task.status))) return task.status;
  if (delegate.status === "sent" || delegate.status === "scheduled") return "sent";
  return task.status === "sent" ? "accepted" : task.status;
}

/** A task's place in a chain of work passed down: its department and the task it came from. */
export type ChainLink = Pick<TaskRow, "department_id" | "delegated_from">;

/**
 * The director's own work, passed down (D-223, D-224): a subtask whose chain of `delegated_from` climbs
 * to a task of the director's lane. On the director's screens it is his task «Марат · делает Айгуль»
 * already — a department's list shows it no second time. `lookup` — the tasks known up the chain; a
 * link not known says no (the row stays shown).
 */
export function fromDirectorLane(task: Pick<TaskRow, "delegated_from">, lookup: (id: string) => ChainLink | undefined): boolean {
  const seen = new Set<string>();
  for (let at = task.delegated_from; at && !seen.has(at); ) {
    seen.add(at);
    const up = lookup(at);
    if (!up) return false;
    if (up.department_id == null) return true;
    at = up.delegated_from;
  }
  return false;
}

/** Where a person works (D-241): the id of their department, or null / undefined — none, or not known. */
export type PlaceOf = (personId: string) => string | null | undefined;

/**
 * The department a task's work stands in wherever tasks are shown «по отделу» (D-241): a department's
 * task — its own department (the one whose head runs it); the director's task — the department of the
 * person who has it now, null for a person of no department. Only where the work is seen: who runs
 * the task, and what may alarm whom, stay as they were (D-222, D-224).
 */
export function workDepartmentOf(task: Pick<TaskRow, "department_id" | "assignee_id">, placeOf: PlaceOf): string | null {
  return task.department_id ?? placeOf(task.assignee_id) ?? null;
}

/**
 * The work «по отделу» (D-241): every row in the department `workDepartmentOf` says, the key null for
 * the director's tasks to people of no department. One row a work: the subtask of the director's own
 * task stands nowhere — its task, with «делает …», is that work (`fromDirectorLane`; `lookup` — the
 * tasks known up the chain, the rows themselves when not given). Rows keep their order.
 */
export function workByDepartment<T extends Pick<TaskRow, "id" | "department_id" | "assignee_id" | "delegated_from">>(
  rows: readonly T[],
  placeOf: PlaceOf,
  lookup?: (id: string) => ChainLink | undefined,
): Map<string | null, T[]> {
  const known = lookup ?? ((byId: ReadonlyMap<string, T>) => (id: string) => byId.get(id))(new Map(rows.map((row) => [row.id, row])));
  const work = new Map<string | null, T[]>();
  for (const row of rows) {
    if (row.delegated_from && fromDirectorLane(row, known)) continue;
    const place = workDepartmentOf(row, placeOf);
    const list = work.get(place);
    if (list) list.push(row);
    else work.set(place, [row]);
  }
  return work;
}

/** The tasks up the chain still to read: what the rows came from and the known ones do not hold, each once. */
export function linksWanted(rows: readonly Pick<TaskRow, "delegated_from">[], known: ReadonlyMap<string, unknown>): string[] {
  const ids = new Set<string>();
  for (const row of rows) if (row.delegated_from && !known.has(row.delegated_from)) ids.add(row.delegated_from);
  return [...ids];
}

/** How many ids one `in` read carries: short enough for an address, far under the server's row cap. */
export const LINK_BATCH = 100;

/** Ids in reads of `size`, in their order. */
export function batchesOf<T>(items: readonly T[], size: number = LINK_BATCH): T[][] {
  const step = Math.max(1, Math.floor(size));
  const batches: T[][] = [];
  for (let at = 0; at < items.length; at += step) batches.push(items.slice(at, at + step));
  return batches;
}

/**
 * Who does the work of a task passed down (D-223): its live subtask, followed all the way down a chain
 * (the head of a group passed it on again) — the person the work is really with. Null — nobody below.
 */
export function doerBelow<T extends Delegate>(tasks: readonly T[], taskId: string): T | null {
  const live = delegatesByParent(tasks);
  const seen = new Set([taskId]);
  let at = live.get(taskId) ?? null;
  while (at && !seen.has(at.id)) {
    seen.add(at.id);
    const next = live.get(at.id);
    if (!next) break;
    at = next;
  }
  return at;
}

/**
 * One work, one mark (D-223, D-228): of a task and its subtask carried together — a head's circle on the
 * director's Пульс holds his own task and his branch's work — the subtask is the same work again, and
 * goes; the task above stays (it is the one that may be the director's and alarm him). A chain keeps its
 * top. `parentOf` — the task a row came from (`delegated_from`), when it is known.
 */
export function oneMarkPerWork<T extends { id: string }>(tasks: readonly T[], parentOf: (id: string) => string | null | undefined): T[] {
  const ids = new Set(tasks.map((task) => task.id));
  return tasks.filter((task) => {
    const parent = parentOf(task.id);
    return !parent || !ids.has(parent);
  });
}

/** A head holding the director's task may pass it down while nobody else is doing it. */
export function canDelegate(task: Pick<TaskRow, "status" | "assignee_id">, me: Who, hasBranch: boolean, delegated: boolean): boolean {
  if (me.role !== "manager" || task.assignee_id !== me.userId || !hasBranch || delegated) return false;
  return task.status === "sent" || task.status === "accepted" || task.status === "rework";
}
