import { headDeadlineTasks } from "@/lib/calendar/head-deadlines";
import type { Department } from "@/lib/people/org";
import { isTeamMember, type TeamPerson } from "@/lib/people/team";
import type { Reach } from "@/lib/tasks/department";
import { awaitsMyMove } from "@/lib/tasks/my-move";
import type { Me, TaskWithPeople } from "@/lib/tasks/queries";
import { closedTodayCount, type Segment, type StatusScreen } from "@/lib/tasks/overview";
import { REASON_ORDER, type DeskItem, type DeskReason } from "@/lib/tasks/reasons";
import { compareTasks, type Groupable } from "@/lib/tasks/grouping";
import { isOverdue, pluralRu, type TaskStatus } from "@/lib/tasks/status-text";
import type { BarTone } from "@/lib/tasks/tone";
import type { BoardTask } from "@/lib/pulse/board";

import { matchesDue, worstLoad, type LoadState } from "./tasks";

/**
 * «Сегодня» of a head of a department on the desk (D-245): the director's day (D-164, D-196) told
 * about his branch only — what waits for him, what is late, his people, his meetings and deadlines.
 * The rules of what waits are «Задачи»'s own (`headReasons`, `awaitsMyMove`, R14 with the stand-in
 * of D-236), so the number here and «Ждут меня» never disagree. Pure: the screen reads, this decides.
 */

const OPEN: readonly TaskStatus[] = ["sent", "accepted", "in_progress", "rework", "pending_review", "declined", "scheduled"];

const isOpen = (task: { status: TaskStatus }) => OPEN.includes(task.status);

/**
 * The departments of a head's branch as their own company: the one he heads at the top (its place
 * above him dropped), every department under it below — `crewLanes` then draws his tree and nobody
 * else's. Empty — he heads nothing.
 */
export function branchDepartments(departments: readonly Department[], rootId: string | null | undefined, branch: ReadonlySet<string>): Department[] {
  if (!rootId) return [];
  return departments.filter((department) => branch.has(department.id)).map((department) => (department.id === rootId ? { ...department, parent_id: null } : department));
}

/** What waits for the head and what is late, split the way the day's blocks show it. */
export type HeadWork<T extends BoardTask, O> = {
  /** handed in, a question, a request for time, a refusal — where he is the nearest head (R14, D-236) */
  decisions: DeskItem[];
  /** late tasks he runs, where he is the nearest head */
  late: DeskItem[];
  /** his own orders waiting for his move as their holder: new, returned, in work past the deadline */
  own: O[];
  /** the open tasks he runs, the director's orders to his people and a group's own work left out */
  runs: T[];
};

/**
 * The head's day's work (D-245) from «Задачи»'s rows: `lane` — the department's work as `departmentLane`
 * gives it; `quiet` — what he sees and does not run (the director's orders to his people); `reasons` —
 * `headReasons` (only where he is the nearest head). The decisions in the queue's order (`queueOf`).
 */
export function headWork<T extends BoardTask, O extends Groupable & { status: TaskStatus; deadline: string | null }>(
  lane: readonly T[],
  quiet: ReadonlySet<string>,
  reasons: ReadonlyMap<string, DeskReason>,
  own: readonly O[],
  now: Date,
): HeadWork<T, O> {
  const items: DeskItem[] = [];
  for (const task of lane) {
    const reason = reasons.get(task.id);
    if (reason) items.push({ task, reason });
  }
  items.sort((a, b) => REASON_ORDER.indexOf(a.reason) - REASON_ORDER.indexOf(b.reason) || compareTasks(a.task, b.task));
  return {
    decisions: items.filter((item) => item.reason !== "overdue"),
    late: items.filter((item) => item.reason === "overdue"),
    own: own.filter((task) => awaitsMyMove(task, now)).sort(compareTasks),
    runs: lane.filter((task) => !quiet.has(task.id) && isOpen(task)),
  };
}

/**
 * «Встречи и сроки»'s deadlines (D-232) for a head: today's of the work he answers for — the very rule
 * of his calendar's «Сроки задач» (`headDeadlineTasks`): the tasks of his branch he runs and his own
 * orders, an order passed down once, by its subtask. Open ones only, the earliest first.
 */
export function headDueToday(own: readonly TaskWithPeople[], rows: readonly TaskWithPeople[], who: Pick<Me, "userId" | "role">, reach: Reach, now: Date): TaskWithPeople[] {
  return headDeadlineTasks(own, rows, who, reach)
    .filter((task) => isOpen(task) && matchesDue(task, "today", now))
    .sort((a, b) => (a.deadline ?? "").localeCompare(b.deadline ?? ""));
}

/**
 * Whom a head's «Эфир» counts (D-245): the announcement is everybody's, his card is about his
 * department — the working people of his branch and he himself; «ознакомились N из M» and the faces
 * of «ещё нет» come from these only. Null — the people are not read yet (the card then says the count alone).
 */
export function branchAudience<P extends { id: string } & TeamPerson>(people: readonly P[] | null | undefined, branch: ReadonlySet<string>, meId: string): P[] | null {
  if (!people) return null;
  return people.filter((person) => (branch.has(person.id) || person.id === meId) && isTeamMember(person));
}

/**
 * Whether a head's branch can be told (D-245): its people and departments are read («heads» — he heads
 * one, «none» — he heads none); `loading` — on their way; `failed` — an error, or no network with no
 * copy. «Вы пока не ведёте отдел» is said only on «none»: a read that failed is no answer.
 */
export type BranchRead = "loading" | "failed" | "none" | "heads";

export function branchRead(reads: readonly LoadState[], department: unknown): BranchRead {
  const load = worstLoad(reads);
  if (load.kind === "failed") return "failed";
  if (load.kind === "loading") return "loading";
  return department ? "heads" : "none";
}

/**
 * The database does not have the function the call named (D-245, `head_desk` not applied yet):
 * PostgREST's «no such function» (PGRST202), or Postgres's own (42883) about that very function — a
 * missing column, table or helper inside it is a failure to be said, never a card quietly gone.
 */
export function isMissingFunction(error: { code?: string; message: string } | null | undefined, fn: string): boolean {
  if (!error) return false;
  if (error.code === "PGRST202") return true;
  return error.code === "42883" && error.message.includes(fn);
}

const plural = (count: number, forms: [string, string, string]) => `${count} ${pluralRu(count, forms)}`;

type Counted = { status: TaskStatus; deadline: string | null; closed_at: string | null; updated_at: string };

/**
 * The moment over a head's day (D-245) — the director's «Момент» (`directorScreen`) about the branch:
 * the big number is what waits for him, the very number of «Ждут меня» (`headWaitingCount`: the
 * department's decisions plus his own orders waiting for his move); nothing waits — the late tasks
 * he runs; nothing late — how much the department has in hand, «решений от вас не ждут».
 */
export function headMoment(work: Pick<HeadWork<BoardTask, { status: TaskStatus; deadline: string | null }>, "decisions" | "late" | "own">, lane: readonly Counted[], runs: readonly { status: TaskStatus }[], now: Date): StatusScreen {
  const by: Partial<Record<DeskReason, number>> = {};
  for (const item of work.decisions) by[item.reason] = (by[item.reason] ?? 0) + 1;
  const ownLate = work.own.filter((task) => isOverdue(task, now)).length;
  const late = work.late.length;
  const waiting = work.decisions.length + work.own.length;
  const working = runs.filter((task) => task.status === "accepted" || task.status === "in_progress" || task.status === "rework").length;
  const unseen = runs.filter((task) => task.status === "sent").length;
  const scheduled = runs.filter((task) => task.status === "scheduled").length;
  const segments: Segment[] = [
    { key: "overdue", label: pluralRu(late, ["просрочена", "просрочены", "просрочено"]), count: late, tone: "danger" as BarTone },
    { key: "waiting", label: pluralRu(waiting, ["ждёт решения", "ждут решения", "ждут решения"]), count: waiting, tone: "warn" as BarTone },
    { key: "working", label: "в работе", count: working, tone: "ok" as BarTone },
    { key: "unseen", label: pluralRu(unseen, ["не принята", "не приняты", "не приняты"]), count: unseen, tone: "wait" as BarTone },
    { key: "scheduled", label: pluralRu(scheduled, ["отложена", "отложены", "отложено"]), count: scheduled, tone: "muted" as BarTone },
  ].filter((segment) => segment.count > 0);
  const open = runs.length;
  const base = { segments, open, nearest: null, closedToday: closedTodayCount(lane, now), closedWeek: closedTodayCount(lane, now, 7) };

  if (waiting > 0) {
    const parts: string[] = [];
    if (by.review) parts.push(`${by.review} на проверке`);
    if (by.time) parts.push(plural(by.time, ["просьба о сроке", "просьбы о сроке", "просьб о сроке"]));
    if (by.question) parts.push(plural(by.question, ["вопрос", "вопроса", "вопросов"]));
    if (by.declined) parts.push(plural(by.declined, ["отказ", "отказа", "отказов"]));
    if (work.own.length) parts.push(plural(work.own.length, ["ваше поручение", "ваших поручения", "ваших поручений"]));
    if (late) parts.push(plural(late, ["просрочка в отделе", "просрочки в отделе", "просрочек в отделе"]));
    return {
      ...base,
      eyebrow: "Ваш ход",
      tone: late > 0 || ownLate > 0 ? "danger" : "warn",
      value: waiting,
      label: pluralRu(waiting, ["задача ждёт вас", "задачи ждут вас", "задач ждут вас"]),
      detail: parts.join(" · "),
      focus: null,
    };
  }
  if (late > 0) {
    return {
      ...base,
      eyebrow: "Просрочено",
      tone: "danger",
      value: late,
      label: pluralRu(late, ["задача отдела просрочена", "задачи отдела просрочены", "задач отдела просрочено"]),
      detail: "решений от вас не ждут",
      focus: null,
    };
  }
  if (open > 0) {
    const taken = working > 0;
    return {
      ...base,
      eyebrow: taken ? "Всё идёт по плану" : "Ждём ответа",
      tone: taken ? "ok" : "muted",
      value: open,
      label: pluralRu(open, ["задача у отдела", "задачи у отдела", "задач у отдела"]),
      detail: "решений от вас не ждут",
      focus: null,
    };
  }
  return { ...base, eyebrow: "", tone: "ok", value: null, label: "У отдела нет открытых задач", detail: "", focus: null };
}

/**
 * The head line of the day: «Сегодня · Продажи». A head who heads nothing yet — the day alone; the
 * screen says why under it (`headTodayNone`).
 */
export function headTodayTitle(department: Pick<Department, "name"> | null | undefined): string {
  return department ? `Сегодня · ${department.name}` : "Сегодня";
}

/** Names before «и ещё N». */
const UNREACHED_NAMES = 3;

/**
 * «N без уведомлений» of the director's «Команда», over a head's people (S2): who of his branch pushes
 * do not reach — the count, then the names and what it means. Null — everybody is reached (or the
 * read is not there).
 */
export function unreachedWords(names: readonly string[]): { count: string; rest: string; title: string } | null {
  if (names.length === 0) return null;
  const shown = names.slice(0, UNREACHED_NAMES).join(", ");
  const more = names.length > UNREACHED_NAMES ? ` и ещё ${names.length - UNREACHED_NAMES}` : "";
  const verb = names.length === 1 ? "увидит" : "увидят";
  return {
    count: `${names.length} без уведомлений`,
    rest: ` · ${shown}${more} ${verb} задачи, только открыв Pulse`,
    title: names.join(", "),
  };
}

/** Why a head's day is empty of a department (he heads none): said once, with where it is decided. */
export const HEAD_TODAY_NONE = "Вы пока не ведёте отдел. Отдел и его людей назначает директор или секретарь в «Команде → Структура»; ваши поручения — в «Задачах».";
