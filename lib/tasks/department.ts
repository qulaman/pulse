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

type Headed = { id: string; head_id: string | null; parent_id: string | null };
type Staff = { id: string; is_active: boolean };

/**
 * Who runs a department's task: the nearest head up the tree from the task's department — never the
 * task's own doer (nobody accepts their own work) and never somebody who has left. Null — the branch
 * is vacant all the way up: the director runs it (the SQL twin is `task_owner()`). A head the roster
 * has not brought yet counts as there: the database drops a head who leaves (`head_id → null`).
 */
export function headOverTask(task: Pick<TaskRow, "department_id" | "assignee_id">, departments: readonly Headed[], people: readonly Staff[] = []): string | null {
  const byId = new Map(departments.map((department) => [department.id, department]));
  const staff = new Map(people.map((person) => [person.id, person]));
  const seen = new Set<string>();
  for (let at = task.department_id ? byId.get(task.department_id) : undefined; at && !seen.has(at.id); at = at.parent_id ? byId.get(at.parent_id) : undefined) {
    seen.add(at.id);
    const head = at.head_id;
    if (head && head !== task.assignee_id && staff.get(head)?.is_active !== false) return head;
  }
  return null;
}

/**
 * A department's task that waits for the director himself (D-224): handed in or refused, and nobody
 * heads its department or any department above it but, at most, the doer — the one case a
 * department's work is the director's to decide. It counts, colours and calls like his own.
 */
export function awaitsDirector(
  task: Pick<TaskRow, "department_id" | "assignee_id" | "status">,
  departments: readonly Headed[],
  people: readonly Staff[] = [],
): boolean {
  if (!isDepartmentTask(task) || (task.status !== "pending_review" && task.status !== "declined")) return false;
  return headOverTask(task, departments, people) === null;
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

/** A head holding the director's task may pass it down while nobody else is doing it. */
export function canDelegate(task: Pick<TaskRow, "status" | "assignee_id">, me: Who, hasBranch: boolean, delegated: boolean): boolean {
  if (me.role !== "manager" || task.assignee_id !== me.userId || !hasBranch || delegated) return false;
  return task.status === "sent" || task.status === "accepted" || task.status === "rework";
}
