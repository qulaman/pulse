import { shortName } from "@/lib/people/names";
import { bossOf, departmentBranch, type Department, type OrgPerson } from "@/lib/people/org";
import type { Database } from "@/lib/supabase/types";
import { dativeName, fromName } from "@/lib/tasks/issued";
import { WORKING } from "@/lib/tasks/lifecycle";
import { pluralRu } from "@/lib/tasks/status-text";

type TaskStatus = Database["public"]["Enums"]["task_status"];

/** What `reassign_task` takes (`declined` too, but that is the director's decision, not open work). */
export const MOVABLE: readonly TaskStatus[] = WORKING;
/** Open work the person's card counts: on top of the movable, what waits for «Принято» and what is not sent yet. */
export const OPEN: readonly TaskStatus[] = [...MOVABLE, "pending_review", "scheduled"];
/** A subtask still being done (R3, D-223): its parent is not its holder's to pass while it lives. */
export const LIVE_SUBTASK: readonly TaskStatus[] = ["sent", "accepted", "in_progress", "rework", "pending_review", "scheduled"];
/** A task passed down still in work: what goes over to a new head (D-236, the base's own rule); handed in stays. */
const GOING_ON: readonly TaskStatus[] = ["sent", "accepted", "in_progress"];

/**
 * One open task of the person. `department_id` and `author_name` say whose it is — a department's is
 * said «Продажи · от Марата» (R17, A-1); `delegated_from` — a subtask of a head's task (D-223);
 * `doer` — who does it in a live subtask: the task stays where it is (A-1).
 */
export type OpenTask = {
  id: string;
  title: string;
  status: TaskStatus;
  deadline: string | null;
  department_id?: string | null;
  author_name?: string | null;
  delegated_from?: string | null;
  doer?: string | null;
};

/**
 * The person's open work as the fire dialog says it. `tasks` — the movable ones, `doing` — those
 * somebody else does in a subtask (both the director's only: titles); `delegated` — how many of the
 * latter; `decisions` — the department's work handed in or refused that waits for the person as its
 * nearest head (A-6); `morning` — tasks the person gave for later, which leaving takes away (R7).
 */
export type OpenWork = {
  total: number;
  movable: number;
  review: number;
  scheduled: number;
  delegated: number;
  /**
   * Of `delegated`, the work still going on (`sent`, `accepted`, `in_progress`): what a new head of
   * the person's department takes over (D-236; handed in stays with who handed it in), and how many
   * of those are the director's own (no department).
   */
  moving?: number;
  movingDirector?: number;
  tasks: OpenTask[];
  doing: OpenTask[];
  decisions: number;
  morning: number;
};

/** Folds the open tasks; a viewer who may not read them gets the numbers alone. */
export function openWork(rows: readonly OpenTask[], withTasks: boolean, extra: { decisions?: number; morning?: number } = {}): OpenWork {
  const doing = rows.filter((task) => Boolean(task.doer));
  const movable = rows.filter((task) => MOVABLE.includes(task.status) && !task.doer);
  const moving = doing.filter((task) => GOING_ON.includes(task.status));
  return {
    total: rows.length,
    movable: movable.length,
    review: rows.filter((task) => task.status === "pending_review" && !task.doer).length,
    scheduled: rows.filter((task) => task.status === "scheduled" && !task.doer).length,
    delegated: doing.length,
    moving: moving.length,
    movingDirector: moving.filter((task) => !task.department_id).length,
    tasks: withTasks ? movable : [],
    doing: withTasks ? doing : [],
    decisions: extra.decisions ?? 0,
    morning: extra.morning ?? 0,
  };
}

/** What goes over to a new head: so many tasks, all of them the director's or not. */
export type TakeOver = { count: number; director: boolean };

/** The take-over a person's open work says before the change: the passed-down work still going on. */
export function takeOverOf(work: Pick<OpenWork, "moving" | "movingDirector"> | null | undefined): TakeOver {
  const count = work?.moving ?? 0;
  return { count, director: count > 0 && (work?.movingDirector ?? 0) === count };
}

/**
 * What a new head takes over (D-236, D-221): the tasks the former head passed down to the people of his
 * department, still in work — the same tasks, the same people at work on them — said before the
 * change. «задачи директора» when all of them are the director's; names by `shortName`, declined.
 * Null — nothing goes over, or nobody new comes.
 */
export function takeOverWords(take: TakeOver | null | undefined, former: string, next: string | null | undefined): string | null {
  const n = take?.count ?? 0;
  if (n === 0 || !next) return null;
  const what = take?.director
    ? pluralRu(n, ["задача директора, делегированная людям отдела, перейдёт", "задачи директора, делегированные людям отдела, перейдут", "задач директора, делегированных людям отдела, перейдут"])
    : pluralRu(n, ["делегированная людям отдела задача перейдёт", "делегированные людям отдела задачи перейдут", "делегированных людям отдела задач перейдут"]);
  return `${n} ${what} ${fromName(former)} к ${dativeName(next)}: работу по ${n === 1 ? "ней" : "ним"} продолжают те же люди`;
}

/**
 * The toast after the change (D-236), from the base's own count — said whether the department had a
 * head before or not: «Данияр теперь ведёт 2 задачи директора, делегированные людям отдела». Null —
 * nothing went over.
 */
export function tookOverWords(take: TakeOver | null | undefined, next: string | null | undefined): string | null {
  const n = take?.count ?? 0;
  if (n === 0 || !next) return null;
  const what = take?.director
    ? pluralRu(n, ["задачу директора, делегированную людям отдела", "задачи директора, делегированные людям отдела", "задач директора, делегированных людям отдела"])
    : pluralRu(n, ["делегированную людям отдела задачу", "делегированные людям отдела задачи", "делегированных людям отдела задач"]);
  return `${shortName(next)} теперь ведёт ${n} ${what}`;
}

/**
 * Where a department's tasks go when handed to a person of `receiverDepartment` (R1): a subtask stays
 * a subtask of its head's task, whoever gets it; a department's task stays in its department when the
 * new person is in that department's tree, else it becomes the caller's own. The director's tasks
 * stay the director's and are not said. A line per department and outcome.
 */
export type PassNote = { departmentId: string; count: number; stays: boolean };

export function passNotes(tasks: readonly OpenTask[], receiverDepartment: string | null, departments: readonly Department[]): PassNote[] {
  const notes = new Map<string, PassNote>();
  const trees = new Map<string, Set<string>>();
  for (const task of tasks) {
    const id = task.department_id;
    if (!id) continue;
    let tree = trees.get(id);
    if (!tree) trees.set(id, (tree = departmentBranch(id, departments)));
    const stays = Boolean(task.delegated_from) || (receiverDepartment !== null && tree.has(receiverDepartment));
    const key = `${id}:${stays}`;
    const note = notes.get(key) ?? { departmentId: id, count: 0, stays };
    note.count += 1;
    notes.set(key, note);
  }
  return [...notes.values()].sort((a, b) => Number(b.stays) - Number(a.stays) || b.count - a.count);
}

/**
 * Who decides a leaving head's waiting work (A-6): the new head chosen in the dialog, else the nearest
 * head above the department, the leaver aside; null — the director.
 */
export function heirOf<P extends OrgPerson>(led: Department, leavingId: string, nextHeadId: string | null, people: readonly P[], departments: readonly Department[]): P | null {
  if (nextHeadId) return people.find((p) => p.id === nextHeadId) ?? null;
  return led.parent_id ? bossOf({ id: leavingId, department_id: led.parent_id }, people, departments) : null;
}

export type Failed<T> = { task: T; reason: string };

/**
 * Hands each task over, a few at a time: one failure stays that task's, the rest go on. `pass`
 * throws to say it failed, the error's message is the reason. Nothing is ever dropped silently:
 * every task comes back in one of the two lists.
 */
export async function passAll<T>(tasks: readonly T[], pass: (task: T) => Promise<unknown>, width = 3): Promise<{ passed: T[]; failed: Failed<T>[] }> {
  const passed: T[] = [];
  const failed: Failed<T>[] = [];
  const queue = [...tasks];
  const worker = async () => {
    for (let task = queue.shift(); task !== undefined; task = queue.shift()) {
      try {
        await pass(task);
        passed.push(task);
      } catch (error) {
        failed.push({ task, reason: error instanceof Error && error.message ? error.message : "Не получилось передать" });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(width, tasks.length)) }, worker));
  return { passed, failed };
}
