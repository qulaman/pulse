import { isNearestHead, runsTask, type HeadTree, type LaneTask, type Reach } from "@/lib/tasks/department";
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
  // the pile's colour is its loudest order's, as the holder reads it: a new one's, else a return's (`toneOf` with `mine`)
  const tone = mine.some((task) => task.status === "sent") ? "fresh" : "redo";
  return mine.length > 0 ? [{ key: "new", title: "Ждут вас", tone, tasks: [...mine].sort(compareTasks) }] : [];
}

/**
 * The main move of the head's own row, its holder's: «Принял» on a new one, «Выполнено» on work in
 * hand; none while somebody of his branch does the work (`doing`) — the phone's keys step aside the
 * same way (`taskDetailModel`, D-223).
 */
export function ownMainMove(task: { status: TaskStatus }, doing: boolean = false): "accept" | "complete" | null {
  if (doing) return null;
  if (task.status === "sent") return "accept";
  if (task.status === "rework" || isWorking(task.status)) return "complete";
  return null;
}

/** A move of the holder of the head's own order: the phone's keys, «Передать» (D-226), «Забрать себе» (D-223). */
export type OwnMove = "accept" | "complete" | "delegate" | "pass" | "ask" | "cant" | "takeBack";

/**
 * What the head may do to his own order as its holder — the panel's keys and «Ещё», the row's «⋯» —
 * the phone's rule (`TaskDetail`, D-223, D-226). While the work is passed down (`doing` — the live
 * subtask, or the tap still in its «Отменить» window) the holder's keys step aside: nothing is handed
 * in, refused or passed on over the person doing it — the server refuses a refusal anyway
 * (`subtask_open`, B-10); «Уточнить» stays, and «Забрать себе» recalls the subtask once the server
 * has made it.
 */
export function ownMoves(
  task: { status: TaskStatus },
  { delegable, passable, doing }: { delegable: boolean; passable: boolean; doing: { id: string | null } | null },
): OwnMove[] {
  const open = task.status === "sent" || task.status === "rework" || isWorking(task.status);
  if (doing) {
    const moves: OwnMove[] = open ? ["ask"] : [];
    if (doing.id) moves.push("takeBack");
    return moves;
  }
  const moves: OwnMove[] = [];
  if (task.status === "sent") moves.push("accept");
  if (task.status === "rework" || isWorking(task.status)) moves.push("complete");
  if (delegable) moves.push("delegate");
  if (passable) moves.push("pass");
  if (open) moves.push("ask", "cant");
  return moves;
}

/**
 * The colleague a refusal suggests, as a head may take him up (D-226, B-17): «Передать · Айгуль» is
 * one press only while Айгуль is of his branch — the server refuses anybody else
 * (`not_your_person`). Outside it, the press opens the choice among his own people and says why.
 * `people` — whom the hand may give work to; null — anybody (the director).
 */
export function suggestionFit<T extends { id: string; name: string }>(
  suggestion: T | null | undefined,
  people: ReadonlySet<string> | null | undefined,
): { inside: T | null; outside: T | null } {
  if (!suggestion) return { inside: null, outside: null };
  if (!people || people.has(suggestion.id)) return { inside: suggestion, outside: null };
  return { inside: null, outside: suggestion };
}

/** Why the choice opened instead of the one press: «Айгуль — не из вашего отдела. Передать можно своим людям». */
export function outsideWords(name: string): string {
  const who = name.trim().split(/\s+/)[0] || "Этот человек";
  return `${who} — не из вашего отдела. Передать можно своим людям`;
}

type Laned = LaneTask & Pick<TaskRow, "id" | "status" | "deadline">;
type Asking = { question?: string | null; time_request?: unknown };

/**
 * Why a task of «Отдел» waits for the head — handed in, a question, a request for time, a refusal, a
 * deadline gone — only for what he runs: the director's order to his person he sees and does not run,
 * so it never waits for him (D-222). The head's own orders are «Мои дела», never here. With the tree
 * given, only where he is the nearest head (R14, `isNearestHead` — the one SQL `task_owner` calls): a
 * group's work its own head decides stands «У отдела» for the head above, who may still decide it.
 */
export function headReasons<T extends Laned & Asking>(
  rows: readonly T[],
  me: Who,
  reach: Reach,
  now: Date = new Date(),
  tree?: HeadTree | null,
): Map<string, DeskReason> {
  const reasons = new Map<string, DeskReason>();
  for (const task of rows) {
    if (task.assignee_id === me.userId || !runsTask(task, me, reach)) continue;
    if (tree && !isNearestHead(task, me, tree)) continue;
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

/** The key of «От директора» among the groups of «Отдел». */
export const FROM_DIRECTOR_GROUP = "from-director";

/**
 * «Отдел» of a head (D-241): the director's orders to his people — seen, not run (the director accepts
 * and recalls them, D-222) — stand apart at the end as one quiet group «От директора», out of the
 * groups of the work the head runs; none — the groups as they were. The tasks of a department above
 * stay where they are (their head runs them, `quiet` too).
 */
export function apartFromDirector<T extends Groupable & Pick<TaskRow, "id" | "department_id">>(sections: readonly Section<T>[], quiet: ReadonlySet<string>): Section<T>[] {
  const apart = (task: T) => quiet.has(task.id) && task.department_id == null;
  const his: T[] = [];
  const kept: Section<T>[] = [];
  for (const section of sections) {
    const rest = section.tasks.filter((task) => !apart(task));
    his.push(...section.tasks.filter(apart));
    if (rest.length > 0) kept.push(rest.length === section.tasks.length ? section : { ...section, tasks: rest });
  }
  if (his.length === 0) return [...sections];
  return [...kept, { key: FROM_DIRECTOR_GROUP, title: "От директора", tone: "muted", tasks: [...his].sort(compareTasks) }];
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
