import { isTodo } from "@/lib/pulse/employee";
import { aboveLabel, aboveNote, aboveOf, aboveTone, checkWords, type AboveLane } from "@/lib/tasks/chain";
import { runnerOf } from "@/lib/tasks/issued";
import { isOverdue, type TaskStatus } from "@/lib/tasks/status-text";
import { counted, pluralRu } from "@/lib/text/plural";
import { toneOf, type Tone } from "@/lib/tasks/tone";

/**
 * The stage of a person's own order as the home dashboard says it (D-264) — the six looks a card
 * goes through, in the owner's words: «Ожидает принятия» → «Принято · в работе» → «Срок близко» →
 * «Просрочено», with «Доработка» and «На проверке» beside them. Pure: the status and the deadline
 * against the screen's clock. The colours are the product's one map of states (`lib/tasks/tone.ts`,
 * D-194) — nothing here invents a colour.
 *
 * Work handed in stays «На проверке» for its doer until the chain above it closes (D-269): accepted by
 * their head while the order above is still open, it is the same stage — its words and colour then say
 * where the order above stands (`checkOf`).
 */
export type HomeStage = "waiting" | "working" | "soon" | "overdue" | "rework" | "review";

type StageTask = { status: TaskStatus; deadline: string | null; above_status?: TaskStatus | null; above_lane?: string | null };

/**
 * «Срок близко» is the last three hours before the deadline. Until then an order taken in hand is
 * green «Принято · в работе» — «Принял» on an order due today must not paint its card amber under
 * the thumb — and the deadline speaks in its own colour beside it: the figures, the bar and the hour
 * are amber inside a day (`DUE_DAY_MS`, the rule of the deadline's pill, `deadlineToneOf`).
 */
export const SOON_MS = 3 * 3_600_000;

/** A deadline is amber inside a day — the pill's rule (`deadlineToneOf`), for what has a deadline and no task at hand. */
export const DUE_DAY_MS = 24 * 3_600_000;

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
    case "done":
      // accepted by the head, the order above still open: handed-in work to its doer (D-269)
      return aboveOf(task) ? "review" : null;
    default:
      return null;
  }
}

/**
 * Handed-in work as its doer reads it (D-269), in the words and colours of the chain (`lib/tasks/chain.ts`):
 * `label` — the stage («Ждёт проверки руководителя», «Ждёт проверки директора», «Возвращена на
 * доработку»); `note` — the quiet line of what has already happened («Руководитель принял работу»);
 * `by` — who checks it now; `returned` (with `by` null) — the order above went back to the head:
 * nothing here is the doer's to press.
 */
export type Check = { label: string; note: string | null; tone: Tone; by: AboveLane | null; returned: boolean };

type CheckTask = StageTask & { department_id?: string | null; assignee_id?: string | null };

/**
 * Who checks the work now: handed in — whoever runs it (`runnerOf`: the director, or the head of its
 * department); accepted by the head — whoever checks the order above. null — not handed-in work.
 */
export function checkOf(task: CheckTask): Check | null {
  const above = aboveOf(task);
  if (above) {
    const by = above.kind === "review" ? above.by : null;
    return { label: aboveLabel(above), note: aboveNote(above), tone: aboveTone(above), by, returned: by === null };
  }
  if (task.status !== "pending_review") return null;
  const by = runnerOf({ department_id: task.department_id ?? null, assignee_id: task.assignee_id });
  return { label: checkWords(by), note: null, tone: stageTone("review"), by, returned: false };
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
 * The colour of a stage, read off the one map as the holder reads it (`toneOf` with `mine`) — six
 * stages, six colours: a new order — blue, a return — orange; work in hand — green; in the last
 * three hours before its deadline (`SOON_MS`) — amber, past it — red. Handed-in work
 * is grey: on the holder's own screen it waits for the other side's answer — the map's `wait`, the
 * hollow segment «на проверке» of «Мои дела» (`employeeScreen`, DESIGN §7). That it is handed in is
 * said by the ring of the day, which counts it done. So «Принял» always repaints the card — blue
 * becomes green (amber or red only when the deadline is hours away or gone) — and «Выполнено» turns
 * any of them grey.
 */
export function stageTone(stage: HomeStage): Tone {
  switch (stage) {
    case "waiting":
      return toneOf("sent", false, { mine: true });
    case "rework":
      return toneOf("rework", false, { mine: true });
    case "working":
      return toneOf("accepted", false, { mine: true });
    case "soon":
      return "warn";
    case "overdue":
      return toneOf("accepted", true, { mine: true });
    case "review":
      return toneOf("pending_review", false, { mine: true });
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
  /** of those in work: the deadline is hours away (`SOON_MS`) */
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
 * The colour of what waits for the person, said as one thing — the «Ждут вас» tile, the head over its
 * cards: the colour of the loudest card in it (`stageTone`). Late work is red; else a new order's
 * blue; with nothing but returns — orange. With nothing waiting the tile is at rest and keeps amber,
 * the colour of «чей-то ход».
 */
export function waitingTone(summary: Pick<HomeSummary, "mine" | "overdue" | "fresh">): Tone {
  if (summary.overdue > 0) return stageTone("overdue");
  if (summary.fresh > 0) return stageTone("waiting");
  return summary.mine > 0 ? stageTone("rework") : "warn";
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
 * deadline hours away stands on the screen — the tile then only says nothing new has come.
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

/**
 * What waits for the person, in the order the «Ждут вас» tile names it: late work first («1 просрочена»
 * is the tile's first word), then the new orders, then the returns. The main deed is picked by
 * `focusOf` and stands over this list — the order here is of the cards under it and in the tile's sheet.
 */
const MINE_RANK: Record<HomeStage, number> = { overdue: 0, waiting: 1, rework: 2, soon: 3, working: 3, review: 4 };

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
