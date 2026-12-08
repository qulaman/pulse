import { isOpenFor } from "@/lib/pulse/employee";
import { DEADLINE_SOON_MS } from "@/lib/tasks/attention";
import { awaitsMyMove } from "@/lib/tasks/my-move";
import { isOverdue, type TaskStatus } from "@/lib/tasks/status-text";

/**
 * «Главное сейчас» (D-264): the one thing the home screen puts on top with one large button — so a
 * person who has just opened the app knows what to press. Pure: the person's orders, the screen's
 * clock and whether the evening asks for the day's report (`ReportDue.asking`).
 *
 * The order is the one the face on the old home worried in (`employeeLoad`, D-110, D-173):
 *   accept   a new order — one tap takes it, and somebody waits for that tap
 *   redo     an order sent back — the director's words are on it
 *   finish   work that is late or due within the hour — it burns
 *   report   the evening has come and the day's report is not in (D-167)
 *   finish   the work whose deadline comes first, then work without a deadline
 * Handed-in work is nobody's move here: with nothing else the answer is null and the screen says
 * where things stand instead.
 */
export type FocusKind = "accept" | "redo" | "finish" | "report";

export type Focus<T> = { kind: "report"; task: null } | { kind: Exclude<FocusKind, "report">; task: T };

type FocusTask = { id: string; status: TaskStatus; deadline: string | null; created_at: string };

const due = (task: FocusTask) => (task.deadline ? new Date(task.deadline).getTime() : Number.POSITIVE_INFINITY);

/** The most pressing first: the earliest deadline (a late one is the earliest of all), the undated by age. */
function mostPressing<T extends FocusTask>(tasks: readonly T[]): T | null {
  let best: T | null = null;
  for (const task of tasks) {
    if (!best || due(task) < due(best) || (due(task) === due(best) && task.created_at < best.created_at)) best = task;
  }
  return best;
}

export function focusOf<T extends FocusTask>(tasks: readonly T[], now: Date, report: { asking: boolean } = { asking: false }): Focus<T> | null {
  const open = tasks.filter(isOpenFor);
  const fresh = mostPressing(open.filter((task) => task.status === "sent"));
  if (fresh) return { kind: "accept", task: fresh };
  const returned = mostPressing(open.filter((task) => task.status === "rework"));
  if (returned) return { kind: "redo", task: returned };
  const inWork = open.filter((task) => task.status === "accepted" || task.status === "in_progress");
  const burning = mostPressing(inWork.filter((task) => isOverdue(task, now) || due(task) - now.getTime() <= DEADLINE_SOON_MS));
  if (burning) return { kind: "finish", task: burning };
  if (report.asking) return { kind: "report", task: null };
  const next = mostPressing(inWork);
  return next ? { kind: "finish", task: next } : null;
}

/** Whether the focus is the person's move by the tab badge's rule — the card is then loud. */
export function focusCalls(focus: Focus<FocusTask> | null, now: Date): boolean {
  if (!focus) return false;
  return focus.kind === "report" || awaitsMyMove(focus.task, now);
}
