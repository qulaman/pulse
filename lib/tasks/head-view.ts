import { awaitsMyDecision, isDirectorTask, runsTask, type LaneTask, type Reach } from "./department";
import { holderByline, type BylineTask } from "./issued";
import { awaitsMyMove } from "./my-move";
import type { DirectorTab, StatusScreen } from "./overview";
import type { Me, TaskRow } from "./query-core";

/**
 * The head's «Дела» (D-222, D-224): a head is an employee first — their own orders, as everybody's —
 * and runs a department besides. The tab holds both, by a switch of two parts: «Мои дела» (the
 * employee's screen as it is) and «Отдел» (the director's screen on the department's work the head
 * runs). Pure rules, so the switch, its first look and its numbers are tested, not eyeballed.
 */

export type HeadView = "mine" | "department";

type Who = Pick<Me, "userId" | "role">;

/** The address keeps the choice (`?view=department`); anything else is no choice yet. */
export function headViewOf(param: string | null | undefined): HeadView | null {
  return param === "department" || param === "mine" ? param : null;
}

/** Only a head with a department has the switch: everybody else's «Дела» stay as they were. */
export function hasDepartmentView(me: Pick<Me, "role"> | null | undefined, department: unknown): boolean {
  return me?.role === "manager" && Boolean(department);
}

/** What waits for the head's decision in the department: handed in or refused, theirs to run. */
export function decisionsOf<T extends LaneTask & Pick<TaskRow, "status">>(rows: readonly T[], me: Who, reach: Reach): T[] {
  return rows.filter((task) => task.assignee_id !== me.userId && awaitsMyDecision(task, me, reach));
}

/**
 * The first look of the head's «Дела»: «Отдел» when something there waits for the head's decision,
 * «Мои дела» otherwise — the head's own orders are the default, as for anybody (D-173).
 */
export function defaultHeadView(rows: readonly (LaneTask & Pick<TaskRow, "status">)[], me: Who, reach: Reach): HeadView {
  return decisionsOf(rows, me, reach).length > 0 ? "department" : "mine";
}

/** The head's tabs of «Отдел» (CONTRACT §1): the head's move, the department's hands, history. */
export const HEAD_TAB_LABEL: Record<DirectorTab, string> = { yours: "Ждут меня", working: "У отдела", closed: "Закрытые" };

/** The quiet word on a task the director gave the head's person directly: seen, not run (D-222). */
export const FROM_DIRECTOR = "от директора";

/**
 * Who gave a quiet task, said by the person's name on the head's «Отдел»: the director's order
 * «от директора», a department's above the head's «от Марата» — the task belongs to that department.
 */
export function quietWord(task: BylineTask): string {
  return isDirectorTask(task) ? FROM_DIRECTOR : (holderByline(task) ?? FROM_DIRECTOR);
}

/**
 * The department's work as the head's «Отдел» shows it: the tasks of the departments the head runs
 * (whoever gave them), and — quiet, with no keys — whatever else the head's people hold: the
 * director's orders and a department's above, seen and not run. The head's own orders are «Мои
 * дела», never here.
 */
export function departmentLane<T extends LaneTask & { id: string }>(rows: readonly T[], me: Who, reach: Reach): { all: T[]; quiet: ReadonlySet<string> } {
  const all = rows.filter((task) => task.assignee_id !== me.userId && (runsTask(task, me, reach) || reach.people.has(task.assignee_id)));
  return { all, quiet: new Set(all.filter((task) => !runsTask(task, me, reach)).map((task) => task.id)) };
}

/**
 * One number for the head's «Дела» — the tab, the Пульс ball, the app icon (`/api/push/badge`):
 * their own orders waiting for their move, and the department's work waiting for their decision.
 */
export function headWaitingCount(
  own: readonly Pick<TaskRow, "status" | "deadline">[],
  department: readonly (LaneTask & Pick<TaskRow, "status">)[],
  me: Who,
  reach: Reach,
  now: Date,
): number {
  return own.filter((task) => awaitsMyMove(task, now)).length + decisionsOf(department, me, reach).length;
}

/** The director's status screen said for a department: «у отдела», not «у команды». */
export function headScreen(screen: StatusScreen): StatusScreen {
  const words = (text: string) => text.replace(/у команды/g, "у отдела");
  return { ...screen, eyebrow: words(screen.eyebrow), label: words(screen.label), detail: words(screen.detail) };
}

/**
 * The accept of a subtask that sends the task it came from up to the director (D-223): the database
 * does it on the same call when the one accepting holds that task and it is in work — so the tap says
 * so and the task shows «на проверке» at once. `parent` — the task as the phone has it; not known (not
 * in any list on the phone) — the tap says a plain «Принято», the server sends it up all the same.
 * The director accepting a subtask leaves the head's task alone.
 */
export function approveSendsUp(
  task: Pick<TaskRow, "delegated_from">,
  me: Who,
  parent: Pick<TaskRow, "id" | "assignee_id" | "status"> | null | undefined,
): boolean {
  if (me.role !== "manager" || task.delegated_from == null || !parent || parent.id !== task.delegated_from) return false;
  return parent.assignee_id === me.userId && parent.status === "accepted";
}

/** The receipt of that accept, with its «Отменить» (D-139). */
export const SENT_UP = "Принято · задача ушла директору";
