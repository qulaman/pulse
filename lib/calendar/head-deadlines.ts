import { delegatesByParent, runsTask, type Reach } from "@/lib/tasks/department";
import type { Me, TaskWithPeople } from "@/lib/tasks/queries";
import type { TaskStatus } from "@/lib/tasks/status-text";

/** A subtask that no longer carries the work's deadline on the calendar: refused (the head decides), done, recalled. */
const NO_MARK: ReadonlySet<TaskStatus> = new Set<TaskStatus>(["declined", "done", "revoked"]);

/**
 * «Сроки задач» of a head (D-245) — his calendar's layer and his «Сегодня»'s «Встречи и сроки»: the
 * deadlines of the work he answers for — the tasks of his branch he runs (`runsTask`: a department's
 * task of his branch, not his own; the director's orders to his people are seen, not run, and stay off)
 * and his own orders. An order he passed down stands once — by its subtask, the person doing it named
 * (D-242: its date is no later than the order's) — but only while the subtask itself carries a mark:
 * open and with a deadline. Refused («Не могу»), or without a date, the order keeps its own mark: the
 * work is his and its deadline runs. Pure: the screens read the lists and lay the marks.
 */
export function headDeadlineTasks(own: readonly TaskWithPeople[], rows: readonly TaskWithPeople[], who: Pick<Me, "userId" | "role">, reach: Reach): TaskWithPeople[] {
  const runs = rows.filter((task) => runsTask(task, who, reach));
  const passed = delegatesByParent(runs);
  const standsFor = (order: TaskWithPeople) => {
    const sub = passed.get(order.id);
    return Boolean(sub && sub.deadline && !NO_MARK.has(sub.status));
  };
  const seen = new Set<string>();
  const out: TaskWithPeople[] = [];
  for (const task of [...own.filter((order) => !standsFor(order)), ...runs]) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);
    out.push(task);
  }
  return out;
}
