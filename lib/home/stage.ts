import { isTodo } from "@/lib/pulse/employee";
import { isOverdue, type TaskStatus } from "@/lib/tasks/status-text";
import { counted, pluralRu } from "@/lib/text/plural";
import { toneOf, type Tone } from "@/lib/tasks/tone";

/**
 * The stage of a person's own order as the home dashboard says it (D-264) — the six looks a card
 * goes through, in the owner's words: «Ожидает принятия» → «Принято · в работе» → «Срок близко» →
 * «Просрочено», with «Доработка» and «На проверке» beside them. Pure: the status and the deadline
 * against the screen's clock. The colours are the product's one map of states (`lib/tasks/tone.ts`,
 * D-194) — nothing here invents a colour.
 */
export type HomeStage = "waiting" | "working" | "soon" | "overdue" | "rework" | "review";

type StageTask = { status: TaskStatus; deadline: string | null };

/** «Срок близко» starts a day before the deadline — the rule of the deadline's own pill (`deadlineToneOf`). */
export const SOON_MS = 24 * 3_600_000;

/** null — the order is not on the home screen: closed, refused, recalled, not sent yet. */
export function stageOf(task: StageTask, now: Date): HomeStage | null {
  switch (task.status) {
    case "sent":
      return "waiting";
    case "rework":
      return "rework";
    case "pending_review":
      return "review";
    case "accepted":
    case "in_progress": {
      if (isOverdue(task, now)) return "overdue";
      if (task.deadline && new Date(task.deadline).getTime() - now.getTime() < SOON_MS) return "soon";
      return "working";
    }
    default:
      return null;
  }
}

export const STAGE_LABEL: Record<HomeStage, string> = {
  waiting: "Ожидает принятия",
  working: "Принято · в работе",
  soon: "Срок близко",
  overdue: "Просрочено",
  rework: "Доработка",
  review: "На проверке",
};

/**
 * The colour of a stage, read off the one map (`toneOf`): a new order and a return are the holder's
 * move — amber; work in hand — green; a deadline inside a day — amber, past it — red. Handed-in work
 * is grey: on the holder's own screen it waits for the other side's answer — the map's `wait`, the
 * hollow segment «на проверке» of «Мои дела» (`employeeScreen`, DESIGN §7). The amber `toneOf` gives
 * it calls whoever checks it and would ask the holder for a move that is not theirs; green is what
 * is in work. That it is handed in is said by the ring of the day, which counts it done.
 */
export function stageTone(stage: HomeStage): Tone {
  switch (stage) {
    case "waiting":
      return toneOf("sent", false, { attention: true });
    case "rework":
      return toneOf("rework", false);
    case "working":
      return toneOf("accepted", false);
    case "soon":
      return "warn";
    case "overdue":
      return toneOf("accepted", true);
    case "review":
      return "muted";
  }
}

/** Whether the stage asks the person for a tap right now — the loud cards on top (D-173). */
export function stageCalls(stage: HomeStage): boolean {
  return stage === "waiting" || stage === "rework" || stage === "overdue";
}

export type HomeSummary = {
  /** orders waiting for the person's move: new, returned, late — the number of the «Дела» tab badge (`awaitsMyMove`) */
  mine: number;
  /** taken and going in time; a late one waits for the person and is counted there */
  work: number;
  /** handed in, waiting for whoever checks them */
  review: number;
  /** of those that wait: in work past the deadline */
  overdue: number;
  /** of those in work: the deadline is inside a day */
  soon: number;
  /** new orders nobody has taken yet */
  fresh: number;
};

/**
 * The numbers of the summary tiles. Every order on the dashboard is in exactly one of `mine`,
 * `work` and `review` — the three groups of `groupsOf`, so a tile says how many cards its part of
 * the screen holds, and the three add up to the orders the person has.
 */
export function summaryOf(tasks: readonly StageTask[], now: Date): HomeSummary {
  const summary: HomeSummary = { mine: 0, work: 0, review: 0, overdue: 0, soon: 0, fresh: 0 };
  for (const task of tasks) {
    const stage = stageOf(task, now);
    if (!stage) continue;
    if (stageCalls(stage)) summary.mine += 1;
    if (stage === "waiting") summary.fresh += 1;
    if (stage === "working" || stage === "soon") summary.work += 1;
    if (stage === "soon") summary.soon += 1;
    if (stage === "overdue") summary.overdue += 1;
    if (stage === "review") summary.review += 1;
  }
  return summary;
}

/**
 * «Ждёт вас» / «Ждут вас» — the tile's words under its number: «1 ждёт вас», «2 ждут вас». The
 * section of the same cards is a name and stays «Ждут вас» whatever its count.
 */
export function waitingLabel(mine: number): string {
  return pluralRu(mine, ["Ждёт вас", "Ждут вас", "Ждут вас"]);
}

/**
 * The quiet line under that number — what kind the waiting orders are: «1 просрочена» first (the
 * line of «Пульс»: «3 задачи ждут вас · 1 просрочена»), else «новая», «на доработке», or both —
 * «2 новые · 1 на доработке». With nothing waiting: «ничего не ждёт», and «нового нет» while a
 * deadline inside a day stands on the screen — the tile then only says nothing new has come.
 */
export function waitingHint(summary: HomeSummary): string {
  if (summary.mine === 0) return summary.soon > 0 ? "нового нет" : "ничего не ждёт";
  if (summary.overdue > 0) return counted(summary.overdue, ["просрочена", "просрочены", "просрочено"]);
  const returned = summary.mine - summary.fresh;
  if (returned === 0) return pluralRu(summary.fresh, ["новая", "новые", "новые"]);
  if (summary.fresh === 0) return "на доработке";
  return `${counted(summary.fresh, ["новая", "новые", "новых"])} · ${returned} на доработке`;
}

type Dated = StageTask & { id: string };

const time = (iso: string | null) => (iso ? new Date(iso).getTime() : Number.POSITIVE_INFINITY);

/**
 * The order whose deadline comes first among what the person still has to do (new, returned, in
 * work) — the deadline card's subject. A late one is the earliest of all, so it leads. null — no
 * order in hand has a deadline.
 */
export function nearestDeadline<T extends Dated>(tasks: readonly T[], now: Date): T | null {
  let best: T | null = null;
  for (const task of tasks) {
    const stage = stageOf(task, now);
    if (!stage || stage === "review" || !task.deadline) continue;
    if (!best || time(task.deadline) < time(best.deadline)) best = task;
  }
  return best;
}

export type HomeGroups<T> = {
  /** waits for the person's tap: new, returned, late — on top and loud (D-173) */
  mine: T[];
  /** in work and in time */
  work: T[];
  /** handed in */
  review: T[];
};

/** The first two are a tap away from being started; the late one is work — it follows them. */
const MINE_RANK: Record<HomeStage, number> = { waiting: 0, rework: 1, overdue: 2, soon: 3, working: 3, review: 4 };

/**
 * The cards of the home screen in their three groups. Inside a group — by deadline, the undated
 * last, and a stable order for equal ones (the list must not shuffle under the finger).
 */
export function groupsOf<T extends Dated>(tasks: readonly T[], now: Date): HomeGroups<T> {
  const groups: HomeGroups<T> = { mine: [], work: [], review: [] };
  const staged = tasks.flatMap((task, index) => {
    const stage = stageOf(task, now);
    return stage ? [{ task, stage, index }] : [];
  });
  staged.sort((a, b) => MINE_RANK[a.stage] - MINE_RANK[b.stage] || time(a.task.deadline) - time(b.task.deadline) || a.index - b.index);
  for (const { task, stage } of staged) {
    if (stage === "review") groups.review.push(task);
    else if (isTodo(task) || stage === "overdue") groups.mine.push(task);
    else groups.work.push(task);
  }
  return groups;
}
