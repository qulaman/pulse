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

/** What stood as «Главное сейчас» a moment ago: the report, or an order in the status it stood in. */
export type Standing = { kind: "report" } | { kind: "task"; id: string; status: TaskStatus };

/** What a focus leaves standing for the next read. */
export function standingOf(focus: Focus<FocusTask> | null): Standing | null {
  if (!focus) return null;
  return focus.kind === "report" ? { kind: "report" } : { kind: "task", id: focus.task.id, status: focus.task.status };
}

const KIND_OF: Partial<Record<TaskStatus, Exclude<FocusKind, "report">>> = { sent: "accept", rework: "redo", accepted: "finish", in_progress: "finish" };

/**
 * «Главное сейчас» does not change under the thumb. `natural` is what `focusOf` picks now; `standing`
 * — the deed that stood on top a moment ago, while the screen was in view. A change that comes by
 * itself — a new order from the other side, a return, a deadline that started to burn — does not
 * push the standing deed out: its large key stays where the thumb is going, and the newcomer waits
 * right under it with a key of its own («Принял» is still one tap). The newcomer becomes the main
 * deed when the standing one is gone — taken, handed in, recalled: its status is no longer the one
 * it stood in — or when the person comes back to the screen (`back`: the tab is in view again, the
 * route is opened — the caller then hands no `standing`). With nothing standing the pick is the
 * natural one at once. `asking` — the evening still asks for the report (a standing report stays
 * while it does).
 */
export function steadyFocus<T extends FocusTask>(natural: Focus<T> | null, standing: Standing | null, tasks: readonly T[], { asking = false }: { asking?: boolean } = {}): Focus<T> | null {
  if (!natural || !standing) return natural;
  if (standing.kind === "report") return asking ? { kind: "report", task: null } : natural;
  if (natural.kind !== "report" && natural.task.id === standing.id) return natural;
  const still = tasks.find((task) => task.id === standing.id);
  const kind = still && still.status === standing.status && isOpenFor(still) ? KIND_OF[still.status] : undefined;
  return still && kind ? { kind, task: still } : natural;
}

/** Whether the focus is the person's move by the tab badge's rule — the card is then loud. */
export function focusCalls(focus: Focus<FocusTask> | null, now: Date): boolean {
  if (!focus) return false;
  return focus.kind === "report" || awaitsMyMove(focus.task, now);
}
