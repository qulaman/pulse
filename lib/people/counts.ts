/**
 * A person's task counts on the phone's card (2.5): one word, one set. «Закрыто» is what the director
 * accepted (`done`) — the same rule the person's own profile counts (`lib/profile/stats.ts`, status
 * `done`, `closed_at` within 30 days). Finished otherwise — refused, recalled — is not «закрыто»:
 * the card's list of all finished tasks is «История», not a second «Закрытые» with another number.
 * The work a head passed down is counted once, on the person who did it (`isEcho`, D-230). Pure.
 */
import { pluralRu, type TaskStatus } from "@/lib/tasks/status-text";

export const CLOSED_WINDOW_MS = 30 * 86_400_000;

/** Finished, whichever way: accepted, refused, recalled — the card's «История». */
export const FINISHED: readonly TaskStatus[] = ["done", "declined", "revoked"];

/**
 * The subtasks of a task, embedded in the same read (D-223: `delegated_from` points up, PostgREST
 * reads it down from the parent) — one request, never a read per person or per task.
 */
export const SUBTASKS_SELECT = "subs:tasks!delegated_from(status, closed_at)";

/**
 * What a read with `SUBTASKS_SELECT` brings along: the task's subtasks, their status and closing
 * (`closed_at` is optional so a read of the status alone still fits — it never sees a crossing).
 */
export type Subtasks = readonly { status: TaskStatus; closed_at?: string | null }[] | null | undefined;

/** A task as `isEcho` reads it: its status, its closing (a crossing is told by it) and its subtasks. */
export type EchoTask = { status: TaskStatus; closed_at?: string | null; subs?: Subtasks };

const LIVE_SUB: readonly TaskStatus[] = ["scheduled", "sent", "accepted", "in_progress", "rework", "pending_review"];
const HANDED_SUB: readonly TaskStatus[] = ["done", "pending_review"];

/**
 * The two crossed (D-230): the holder handed in first, the person after him, and the director's
 * acceptance of the task recalled the subtask still handed in — the cascade closes it in the very
 * moment the task closes. SQL tells it by the thread (`task_crossed`: the subtask's «pending_review →
 * revoked» comes after the task's «→ done»); the client has no thread here and takes an approximation
 * of that rule: a recalled subtask closed in the same instant as the accepted task. A subtask recalled
 * by hand earlier closes at another moment and stays no echo.
 */
function crossed(task: EchoTask, sub: { status: TaskStatus; closed_at?: string | null }): boolean {
  if (sub.status !== "revoked" || !sub.closed_at || !task.closed_at) return false;
  return Date.parse(sub.closed_at) === Date.parse(task.closed_at);
}

/**
 * An echo — the client's copy of SQL `task_echo` (D-230, 20261201110000_department_numbers.sql): the
 * holder's task whose work a person of theirs does in a subtask. Open, it echoes a live subtask;
 * handed in or accepted, a subtask handed in or accepted — or one that crossed it (`crossed`, an
 * approximation). Its «сдал», «закрыто» and «в срок» are that person's, not the holder's — the
 * rating and the wall count it so, and the cards count as they do (R16). Without `subs` (a read
 * that did not ask for them) nothing is an echo.
 */
export function isEcho(task: EchoTask): boolean {
  const subs = task.subs ?? [];
  if (task.status === "sent" || task.status === "accepted" || task.status === "in_progress" || task.status === "rework") {
    return subs.some((sub) => LIVE_SUB.includes(sub.status));
  }
  if (task.status === "pending_review" || task.status === "done") return subs.some((sub) => HANDED_SUB.includes(sub.status) || crossed(task, sub));
  return false;
}

/** The person's own work: their tasks less the echoes of what their people did. */
export function withoutEcho<T extends EchoTask>(tasks: readonly T[]): T[] {
  return tasks.filter((task) => !isEcho(task));
}

type CountTask = EchoTask & { closed_at: string | null };

/** «N закрыто за 30 дн.»: accepted by the director within the last 30 days — the person's own work only. */
export function closedIn30(tasks: readonly CountTask[], now: number): number {
  return tasks.filter((task) => task.status === "done" && task.closed_at !== null && now - Date.parse(task.closed_at) < CLOSED_WINDOW_MS && !isEcho(task)).length;
}

/** The card's «История · N»: every finished task, all time. */
export function finishedOf<T extends CountTask>(tasks: readonly T[]): T[] {
  return tasks.filter((task) => FINISHED.includes(task.status));
}

/**
 * «1 задача в работе · 1 на проверке · 2 не приняты» — the stages that have anything, the noun once,
 * on the first of them; nothing at all when nothing is open.
 */
export function taskStageParts(working: number, review: number, waiting: number): string[] {
  const parts: [number, (n: number) => string][] = [
    [working, () => "в работе"],
    [review, () => "на проверке"],
    [waiting, (n) => `не ${pluralRu(n, ["принята", "приняты", "приняты"])}`],
  ];
  return parts
    .filter(([n]) => n > 0)
    .map(([n, tail], index) => (index === 0 ? `${n} ${pluralRu(n, ["задача", "задачи", "задач"])} ${tail(n)}` : `${n} ${tail(n)}`));
}
