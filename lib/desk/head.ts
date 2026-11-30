import { runsTask, type LaneTask, type Reach } from "@/lib/tasks/department";
import type { DeskReason } from "@/lib/tasks/desk";
import { compareTasks, type Groupable } from "@/lib/tasks/grouping";
import { isWorking } from "@/lib/tasks/lifecycle";
import { closedSections, employeeTabOf, reasonFor, workingSections, type DirectorTab, type EmployeeTab, type Section } from "@/lib/tasks/overview";
import type { Me, TaskRow } from "@/lib/tasks/query-core";
import type { TaskStatus } from "@/lib/tasks/status-text";

/**
 * The desk of a head of a department (D-229): «Задачи» in two parts — «Мои дела», the head's own
 * orders as their holder, and «Отдел», his department's work as the one who runs it — the very
 * switch of his phone («Дела», `lib/tasks/head-view.ts`). Pure: the screen reads the queries and
 * draws these; who runs a task is `runsTask`, never decided here.
 */

type Who = Pick<Me, "userId" | "role">;

/** «Мои дела»'s tabs: to take up (new and returned), in hand, history — the phone's own piles. */
export const OWN_TABS: readonly EmployeeTab[] = ["new", "working", "closed"];

export const OWN_TAB_LABEL: Record<EmployeeTab, string> = { new: "Новые", working: "В работе", closed: "Закрытые" };

export function parseOwnTab(value: string | null | undefined): EmployeeTab | null {
  return OWN_TABS.includes(value as EmployeeTab) ? (value as EmployeeTab) : null;
}

type Grouped = Groupable & { closed_at: string | null; updated_at: string; scheduled_send_at?: string | null };

/**
 * The head's own orders of a tab as the table's groups: new ones by the deadline, those in hand by the
 * phone's piles (late first, handed in apart), history by the day it closed.
 */
export function ownSections<T extends Grouped>(tasks: readonly T[], tab: EmployeeTab, now: Date = new Date()): Section<T>[] {
  const mine = tasks.filter((task) => employeeTabOf(task) === tab);
  if (tab === "closed") return closedSections(mine, now).map((section) => (section.key === "closed-week" ? { ...section, title: "За 7 дней" } : section));
  if (tab === "working") return workingSections(mine, now, { reviewTitle: "На проверке" });
  return mine.length > 0 ? [{ key: "new", title: "Ждут вас", tone: "warn", tasks: [...mine].sort(compareTasks) }] : [];
}

/** The main move of the head's own row, its holder's: «Принял» on a new one, «Выполнено» on work in hand. */
export function ownMainMove(task: { status: TaskStatus }): "accept" | "complete" | null {
  if (task.status === "sent") return "accept";
  if (task.status === "rework" || isWorking(task.status)) return "complete";
  return null;
}

type Laned = LaneTask & Pick<TaskRow, "id" | "status" | "deadline">;
type Asking = { question?: string | null; time_request?: unknown };

/**
 * Why a task of «Отдел» waits for the head — handed in, a question, a request for time, a refusal, a
 * deadline gone — only for what he runs: the director's order to his person he sees and does not run,
 * so it never waits for him (D-222). The head's own orders are «Мои дела», never here.
 */
export function headReasons<T extends Laned & Asking>(rows: readonly T[], me: Who, reach: Reach, now: Date = new Date()): Map<string, DeskReason> {
  const reasons = new Map<string, DeskReason>();
  for (const task of rows) {
    if (task.assignee_id === me.userId || !runsTask(task, me, reach)) continue;
    const reason = reasonFor(task, task.question ?? null, now, Boolean(task.time_request));
    if (reason) reasons.set(task.id, reason);
  }
  return reasons;
}

/**
 * The tab of «Отдел» a row stands in (CONTRACT §1: «Ждут меня · У отдела · Закрытые»): the head's move
 * — «Ждут меня»; done or recalled — «Закрытые»; the rest, a refusal the head has not answered included
 * when it is not his, — «У отдела».
 */
export function headTabOf(task: { status: TaskStatus }, reason: DeskReason | null): DirectorTab {
  if (reason) return "yours";
  return task.status === "done" || task.status === "revoked" ? "closed" : "working";
}

/**
 * The first tab of «Отдел»: «Ждут меня» while anything there waits for the head, «У отдела» otherwise.
 * Decided once the department's work is read — a guess made before it would open on «У отдела» over
 * decisions that wait.
 */
export function firstHeadTab(reasons: ReadonlyMap<string, DeskReason>): DirectorTab {
  return reasons.size > 0 ? "yours" : "working";
}

export type HeadPart = "mine" | "department";

/**
 * Which part of «Задачи» the address opens: the one it names (`?view=`); a task named by its id
 * (`?id=`, a push, a link of the phone `/tasks/<id>`) — the part whose list holds it, so the panel
 * opens; otherwise the first look (`defaultHeadView`, decided once the department's work is read).
 */
export function headPartFor({
  chosen,
  openId,
  ownIds,
  laneIds,
  firstLook,
}: {
  chosen: HeadPart | null;
  openId: string | null;
  ownIds: ReadonlySet<string>;
  laneIds: ReadonlySet<string> | null;
  firstLook: HeadPart | null;
}): HeadPart {
  if (chosen) return chosen;
  if (openId && ownIds.has(openId)) return "mine";
  if (openId && laneIds?.has(openId)) return "department";
  return firstLook ?? "mine";
}
