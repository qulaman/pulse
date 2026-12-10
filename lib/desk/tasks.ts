import { aqtobeDay, humanAqtobe } from "@/lib/ai/time";
import { hmFrom } from "@/lib/datetime/calendar";
import { ARCHIVE_STATUSES, type ArchiveStatus } from "@/lib/desk/archive";
import { formatNum } from "@/lib/desk/format";
import { HELD_STATUS, type BoardTask } from "@/lib/pulse/board";
import { isWaiting, receiptText, type DeskAction, type DeskReason } from "@/lib/tasks/desk";
import { isStaleUnaccepted, sentAtOf, type AttentionReason } from "@/lib/tasks/attention";
import { doerStatus } from "@/lib/tasks/department";
import { compareTasks, groupTasks } from "@/lib/tasks/grouping";
import { canEdit } from "@/lib/tasks/edit";
import { canNudgeAgain, isClosed, isWorking, untilWords, WORKING } from "@/lib/tasks/lifecycle";
import {
  closedAtOf,
  closedSections,
  REASON_TONE,
  REASON_WORD,
  spanRu,
  statusWord,
  workingSections,
  yoursSections,
  type DirectorTab,
  type ListTask,
  type Section,
} from "@/lib/tasks/overview";
import { RELAY_SHORT, relayDetail, relayLine, relayOf, relayTone, type RelayReader } from "@/lib/tasks/chain";
import { receiptLine, type DeliveryRow } from "@/lib/tasks/receipts";
import { isOverdue, pluralRu, TEXT, wordText, type TaskStatus } from "@/lib/tasks/status-text";
import { toneOf, type Tone } from "@/lib/tasks/tone";
import { firstNameOf } from "@/lib/text/normalize";
import { POINTS_FORMS } from "@/lib/text/plural";

/**
 * What the desk's task table says about a row (D-153, tasks/022 A; moved to lib/desk so the suite runs its test): the filters of its tool
 * bar, the stage in a word, «доставка» and «последнее». Pure — the clock comes in — so the
 * words are tested here and the screen only renders them; every word itself comes from
 * lib/tasks (principle 8 included: «не открывал с 9:14», never «не получил»).
 */

export const TABS: readonly DirectorTab[] = ["yours", "working", "closed"];

export function parseTab(value: string | null | undefined): DirectorTab | null {
  return TABS.includes(value as DirectorTab) ? (value as DirectorTab) : null;
}

/* -------------------------------------------------------------------------- */
/* What a screen knows about its data                                          */
/* -------------------------------------------------------------------------- */

/** The part of a query the screens read. Pure on purpose: the states are tested here. */
export type QueryView = {
  data: unknown;
  status: "pending" | "error" | "success";
  fetchStatus: "fetching" | "paused" | "idle";
  dataUpdatedAt: number;
  errorUpdatedAt: number;
};

/**
 * A screen's honest position towards its data. `failed` — nothing to show: an error, or no
 * network with no copy (TanStack pauses such a query, and it would stay a skeleton forever).
 * `stale` — a refresh of the copy on screen failed. Never an empty list standing for either. A
 * copy merely waiting for the network is `ready`: the app's own line says «Нет связи · данные на
 * 14:32» (OfflineBanner), the screen need not say it again.
 */
export type LoadState =
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "failed"; offline: boolean }
  | { kind: "stale"; failedAt: number; dataAt: number };

export function loadStateOf(query: QueryView): LoadState {
  if (query.data === undefined) {
    if (query.fetchStatus === "paused") return { kind: "failed", offline: true };
    return query.status === "error" ? { kind: "failed", offline: false } : { kind: "loading" };
  }
  return query.status === "error" ? { kind: "stale", failedAt: query.errorUpdatedAt, dataAt: query.dataUpdatedAt } : { kind: "ready" };
}

/** What several queries of one screen add up to: a failure first, then waiting, then a stale copy — the oldest. */
export function worstLoad(states: readonly LoadState[]): LoadState {
  const failed = states.find((state) => state.kind === "failed");
  if (failed) return failed;
  if (states.some((state) => state.kind === "loading")) return { kind: "loading" };
  const stale = states.filter((state) => state.kind === "stale");
  if (stale.length === 0) return { kind: "ready" };
  return stale.reduce((oldest, state) => (state.dataAt < oldest.dataAt ? state : oldest));
}

/** The time of a stale note: «в 14:32» today, «вчера 23:50» across midnight. */
function atWords(ms: number, now: Date): string {
  const words = humanAqtobe(new Date(ms), now);
  return words.startsWith("сегодня ") ? `в ${words.slice("сегодня ".length)}` : words;
}

/** The quiet note over a copy that could not be refreshed: when the refresh failed, how old the copy is in the hint. */
export function staleNote(state: Extract<LoadState, { kind: "stale" }>, now: Date = new Date()): { text: string; title?: string } {
  const when = state.failedAt || now.getTime();
  return { text: `Не обновилось ${atWords(when, now)}`, title: state.dataAt ? `На экране данные ${atWords(state.dataAt, now).replace(/^в /, "на ")}` : undefined };
}

/* -------------------------------------------------------------------------- */
/* Filters                                                                     */
/* -------------------------------------------------------------------------- */

export type DueFilter = "today" | "tomorrow" | "week" | "overdue" | "none";

export const DUE_LABEL: Record<DueFilter, string> = {
  today: "Сегодня",
  tomorrow: "Завтра",
  week: "На неделе",
  overdue: "Просрочено",
  none: "Без срока",
};

export const DUE_FILTERS: readonly DueFilter[] = ["today", "tomorrow", "week", "overdue", "none"];

type Dated = { status: TaskStatus; deadline: string | null };

/** The deadline filter: «сегодня» and the rest are what is still ahead — a late task is «просрочено» only. */
export function matchesDue(task: Dated, due: DueFilter | null, now: Date = new Date()): boolean {
  if (!due) return true;
  if (due === "none") return !task.deadline;
  if (!task.deadline) return false;
  if (due === "overdue") return isOverdue(task, now);
  if (isOverdue(task, now)) return false;
  // a handed-in or closed task is never late: its past days are not «сегодня» either
  const days = aqtobeDay(new Date(task.deadline)) - aqtobeDay(now);
  if (due === "today") return days === 0;
  if (due === "tomorrow") return days === 1;
  return days >= 0 && days <= 7;
}

/** «В работе» is one word for two statuses (D-04: `in_progress` is not shown), so it is one filter. */
export type StatusFilter = Exclude<TaskStatus, "in_progress">;

export const STATUS_FILTERS: readonly StatusFilter[] = ["sent", "accepted", "rework", "pending_review", "declined", "scheduled", "done", "revoked"];

/**
 * One word per status on the desk, the director's: the phone's `STATUS_LABEL` speaks to the
 * employee too («На проверке у директора»), and three words for one status read as three states.
 */
const ROW_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The tasks whose push receipts «Доставка» reads: not accepted yet, and already rows of the database —
 * a task just given stands on screen under a temporary id (`pending:<request>:0`) until the server
 * answers; sent in `task_id=in.(…)` it would fail the whole read (400).
 */
export function receiptIds(tasks: readonly { id: string; status: TaskStatus }[]): string[] {
  return tasks.filter((task) => task.status === "sent" && ROW_ID.test(task.id)).map((task) => task.id);
}

/**
 * The question of «Отозвать» (D-128): the task stays in history, and «Стереть без следа — «Удалить»»
 * is said only to whom «Удалить» is given — not a head of a department (D-229, D-245).
 */
export function revokeQuestion(canRemove: boolean): string {
  return canRemove ? TEXT.revokeConfirm : TEXT.revokeConfirm.replace(/\.\s*Стереть без следа — «Удалить»\s*$/, "");
}

export const DESK_STATUS_LABEL: Record<TaskStatus, string> = {
  scheduled: "Отложена",
  sent: "Не принята",
  accepted: "В работе",
  in_progress: "В работе",
  pending_review: "На проверке",
  done: "Готово",
  rework: "На доработке",
  declined: "Отказ",
  revoked: "Отозвана",
};

export function statusFilterLabel(status: StatusFilter): string {
  return DESK_STATUS_LABEL[status];
}

export function parseStatus(value: string | null | undefined): StatusFilter | null {
  return STATUS_FILTERS.includes(value as StatusFilter) ? (value as StatusFilter) : null;
}

export function parseDue(value: string | null | undefined): DueFilter | null {
  return DUE_FILTERS.includes(value as DueFilter) ? (value as DueFilter) : null;
}

export function matchesStatus(task: { status: TaskStatus }, status: StatusFilter | null): boolean {
  if (!status) return true;
  if (status === "accepted") return task.status === "accepted" || task.status === "in_progress";
  return task.status === status;
}

/** The status filter as «Закрытые» reads it: a status that never lives there narrows nothing. */
export function archiveStatusOf(status: StatusFilter | null): ArchiveStatus | null {
  return ARCHIVE_STATUSES.find((one) => one === status) ?? null;
}

/* -------------------------------------------------------------------------- */
/* A row's words                                                               */
/* -------------------------------------------------------------------------- */

export type Line = { text: string; tone?: Tone };

/**
 * «Стадия» in one word and the colour of its dot: the director's move by its name (на проверке,
 * отказ, просрочена — the card's own words), else the stage as the director reads it.
 */
export function stageOf(task: Dated & { scheduled_send_at?: string | null; passed_to?: string | null }, reason: DeskReason | null, now: Date = new Date()): Required<Line> {
  if (reason && reason !== "question") return { text: REASON_WORD[reason], tone: REASON_TONE[reason] };
  return { text: statusWord(task, "director", now), tone: toneOf(task.status, isOverdue(task, now)) };
}

/**
 * The stage «Делегирована» of an order its holder passed down (D-269), as the desk says it on a card,
 * in a line of «Сегодня» and on the panel: «Делегирована · Ерлан · в работе» and its colour. The words
 * and the colour are lib/tasks/chain.ts's: lime, red once late for everybody; to the head who holds the
 * order the doer's hand-in is amber and a refusal red (his move). `delegate` — the order's live subtask
 * (`delegatesByParent`); `meId` — the reader: the holder himself, else whoever stands above him. Null —
 * nobody below does it, or the order is out of its holder's hands: its own stage says where it is.
 */
export type RelayStage = {
  text: string;
  /** the stage without its name: «Ерлан · в работе» */
  detail: string;
  tone: Tone;
  reader: RelayReader;
  /** the shape of its ring — the doer's (`doerStatus`): not taken yet, or in work */
  ring: TaskStatus;
};

export function relayStage(
  task: { status: TaskStatus; deadline: string | null; assignee_id: string; assignee?: { full_name: string } | null },
  delegate: { status: TaskStatus; assignee?: { full_name: string } | null } | null | undefined,
  meId: string,
  now: Date = new Date(),
): RelayStage | null {
  const relay = relayOf(task, delegate);
  if (!relay) return null;
  const reader: RelayReader = task.assignee_id === meId ? "holder" : "above";
  const holder = task.assignee?.full_name ?? null;
  return {
    text: relayLine(relay, reader, holder),
    detail: relayDetail(relay, reader, holder),
    tone: relayTone(relay, reader, isOverdue(task, now)),
    reader,
    ring: doerStatus(task, delegate),
  };
}

/** The same stage among small words — «делегирована · Ерлан · в работе»: a person's list, a line of «Сегодня». */
export function relaySmall(stage: RelayStage): string {
  return `${RELAY_SHORT} · ${stage.detail}`;
}

export type TodayCounts = { working: number; untaken: number; today: number; overdue: number; held: number };

/**
 * The counters of the director's «Сегодня» (D-194, D-251), as «Задачи» counts them: `open` — his open
 * orders, `reasons` — those waiting for his move (counted by «Ждут вас», not here), `statusOf` — the
 * stage an order stands at (`doerStatus`: passed down, its doer's — «не принята» until the doer takes
 * it). Taken work only is «в работе», never an untaken order; «Отложены» — of all of his.
 */
export function todayCounts<T extends { id: string } & Dated>(all: readonly T[], open: readonly T[], reasons: ReadonlyMap<string, unknown>, statusOf: (task: T) => TaskStatus, now: Date): TodayCounts {
  const free = open.filter((task) => !reasons.has(task.id));
  return {
    working: free.filter((task) => statusOf(task) !== "sent" && task.status !== HELD_STATUS).length,
    untaken: free.filter((task) => statusOf(task) === "sent").length,
    today: open.filter((task) => matchesDue(task, "today", now)).length,
    overdue: open.filter((task) => isOverdue(task, now)).length,
    held: all.filter((task) => task.status === HELD_STATUS).length,
  };
}

/** «9:14» today, «вчера 18:02» further back — a receipt's time. */
function at(iso: string, now: Date): string {
  return humanAqtobe(new Date(iso), now).replace(/^сегодня /, "");
}

const TAKEN: readonly TaskStatus[] = ["accepted", "in_progress", "rework", "pending_review", "done"];

/**
 * «Доставка» (principle 8): until the task is taken — the push receipt in the thread's words
 * («не открывал с 9:14», «увидел 9:20», «отправлю в 08:00»), else what the receipt cannot say
 * yet; once taken — «принял 9:22». Nothing to say honestly — null.
 */
export function deliveryLine(
  task: { status: TaskStatus; accepted_at: string | null },
  delivery: DeliveryRow | null | undefined,
  now: Date = new Date(),
): Line | null {
  if (task.status === "sent") {
    if (!delivery) return null;
    const line = receiptLine(delivery, now);
    if (line) return { text: line.text, tone: line.tone };
    const words = receiptText(delivery, task.status, now);
    return { text: words.text, tone: words.tone };
  }
  if (TAKEN.includes(task.status) && task.accepted_at) return { text: `принял ${at(task.accepted_at, now)}`, tone: "ok" };
  return null;
}

/** «в срок» / «позже на 3 ч» — one verdict on a handed-in task. */
export type HandIn = { late: boolean; text: string };

/**
 * Handed in by the deadline or after it, and by how much — what the points of D-133 will read
 * (`tasks_points`), so the director sees it before pressing «Принять»: the same instants, the same
 * rule, `completed_at <= deadline` is in time, to the very second.
 *
 * - No deadline, or no hand-in on record: nothing to say — null, never a guess.
 * - The deadline that counts is the task's present one: a date moved before the hand-in moves the
 *   verdict too, as it moves the points.
 * - A hand-in is the latest one: `completed_at` is stamped anew on every `→ pending_review`, so
 *   work returned for rework and handed in again is judged by the second time. A task on rework
 *   has no verdict at all: the earlier hand-in no longer stands.
 * - Instants, not wall clocks: a span means the same in Aqtobe and anywhere else, whatever offset
 *   each timestamp was written with.
 */
export function handInVerdict(task: { status: TaskStatus; deadline: string | null; completed_at: string | null }): HandIn | null {
  if (task.status !== "pending_review" && task.status !== "done") return null;
  if (!task.deadline || !task.completed_at) return null;
  const over = new Date(task.completed_at).getTime() - new Date(task.deadline).getTime();
  if (Number.isNaN(over)) return null;
  return over <= 0 ? { late: false, text: "в срок" } : { late: true, text: `позже на ${spanRu(over)}` };
}

/** «В срок» as a column sorts: late work on one end, the rows with nothing to say on the other. */
export function verdictRank(verdict: HandIn | null): number {
  return !verdict ? 0 : verdict.late ? 2 : 1;
}

/**
 * «Последнее» — what waits in the task's words: the open question, a request for time, the
 * refusal's reason, or the handed-in work («сдано с фото · не всё»). Null when none of that.
 */
export function latestLine(
  task: { status: TaskStatus; assignee_id: string; deadline?: string | null; completed_at?: string | null },
  row: Pick<BoardTask, "question" | "time_request" | "decline_reason" | "partial" | "last_message"> | undefined,
  now: Date = new Date(),
): Line | null {
  if (!row) return null;
  if (row.question && isWorking(task.status)) return { text: `«${row.question}»`, tone: "warn" };
  if (row.time_request && isWorking(task.status)) return { text: `просит срок ${untilWords(row.time_request.proposed, now)}`, tone: "warn" };
  if (task.status === "declined") return { text: row.decline_reason ? `отказ: ${row.decline_reason}` : "отказ без причины", tone: "danger" };
  if (task.status === "pending_review") {
    const last = row.last_message && row.last_message.sender_id === task.assignee_id ? row.last_message : null;
    const photo = last?.type === "photo";
    const words = last?.content ? ` · «${last.content}»` : "";
    const verdict = handInVerdict({ status: task.status, deadline: task.deadline ?? null, completed_at: task.completed_at ?? null });
    // nominal — a name gives no gender (lib/tv/feed.ts)
    return { text: `сдано${photo ? " с фото" : ""}${verdict ? ` · ${verdict.text}` : ""}${row.partial ? " · не всё" : ""}${words}`, tone: verdict?.late ? "warn" : undefined };
  }
  return null;
}

/**
 * «Что»'s grey line: the newest word of the thread when «Последнее» does not already say it —
 * the director's own as «Вы: …», the employee's as it is (whose it is stands in «Кто»).
 */
export function underTitle(
  task: { status: TaskStatus; assignee_id: string; deadline?: string | null; completed_at?: string | null },
  row: Pick<BoardTask, "question" | "time_request" | "decline_reason" | "partial" | "last_message"> | undefined,
  meId: string,
  now: Date = new Date(),
): string | null {
  if (!row?.last_message || latestLine(task, row, now)) return null;
  const text = wordText(row.last_message);
  if (!text) return null;
  return row.last_message.sender_id === meId ? `Вы: ${text}` : text;
}

/* -------------------------------------------------------------------------- */
/* Keeping one's place in a list that changes under the hand                    */
/* -------------------------------------------------------------------------- */

/**
 * The row that takes the place of one that has left the list: the one now standing where it
 * stood, else the last one; null — the list is empty.
 */
export function inPlaceOf(ids: readonly string[], index: number): string | null {
  if (ids.length === 0) return null;
  return ids[Math.min(Math.max(index, 0), ids.length - 1)] ?? null;
}

/** The queue of «Разобрать» with what the director skipped this session moved to its end, in the order skipped. */
export function withSkipped<T>(items: readonly T[], idOf: (item: T) => string, skipped: readonly string[]): T[] {
  if (skipped.length === 0) return [...items];
  const rest = items.filter((item) => !skipped.includes(idOf(item)));
  const later = skipped.map((id) => items.find((item) => idOf(item) === id)).filter((item): item is T => item !== undefined);
  return [...rest, ...later];
}

/* -------------------------------------------------------------------------- */
/* A row that changed under the director's eyes (Realtime)                       */
/* -------------------------------------------------------------------------- */

/** What the table shows of a row, as one string: a change of any of it is a change worth a glow. */
export function rowSignature(
  task: { status: TaskStatus; updated_at: string },
  row: Pick<BoardTask, "question" | "time_request" | "last_message"> | undefined,
): string {
  return [task.status, task.updated_at, row?.last_message?.id ?? "", row?.question ?? "", row?.time_request?.id ?? ""].join("|");
}

/**
 * The first row whose signature moved since the last look, or a new open row (a new order). A
 * new closed row is a page of history coming in («Показать ещё»), not news. Null — nothing.
 */
export function firstChanged(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
  statusOf: (id: string) => TaskStatus | undefined,
): string | null {
  if (before.size === 0) return null;
  for (const [id, signature] of after) {
    const was = before.get(id);
    if (was === undefined) {
      const status = statusOf(id);
      if (status && !isClosed(status)) return id;
      continue;
    }
    if (was !== signature) return id;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* How the table is grouped (D-154)                                             */
/* -------------------------------------------------------------------------- */

/**
 * `?group=`: by the reason (a stage in «В работе»), by the person, by the deadline (a day in
 * «Закрытые»), by the department (D-224) — the screen draws that one itself, a folded line each.
 */
export type GroupMode = "reason" | "person" | "due" | "department";

export type GroupChoice = { value: GroupMode; label: string };

const BY_DEPARTMENT: GroupChoice = { value: "department", label: "По отделу" };

/**
 * The groupings a tab offers; the first is the tab's own and the default. The departments' lane
 * opens grouped by the department (its lines are what the director came for); «Все» offers it last,
 * and so does «Мои» in a company with departments (D-241: his tasks by the department of the person
 * who has them).
 */
export function groupChoices(tab: DirectorTab, whose: "mine" | "departments" | "all" = "mine", departments = false): GroupChoice[] {
  const own = ownChoices(tab);
  if (whose === "departments") return [BY_DEPARTMENT, ...own];
  if (whose === "all" || departments) return [...own, BY_DEPARTMENT];
  return own;
}

function ownChoices(tab: DirectorTab): GroupChoice[] {
  if (tab === "yours") {
    return [
      { value: "reason", label: "По причине" },
      { value: "person", label: "По человеку" },
      { value: "due", label: "По сроку" },
    ];
  }
  if (tab === "working") {
    return [
      { value: "due", label: "По сроку" },
      { value: "reason", label: "По стадии" },
      { value: "person", label: "По человеку" },
    ];
  }
  return [
    { value: "due", label: "По дню" },
    { value: "person", label: "По человеку" },
  ];
}

/** The address's grouping when the tab offers it, else the tab's own. */
export function groupOf(tab: DirectorTab, value: string | null | undefined, whose: "mine" | "departments" | "all" = "mine", departments = false): GroupMode {
  const choices = groupChoices(tab, whose, departments);
  return choices.find((choice) => choice.value === value)?.value ?? choices[0].value;
}

type Grouped = ListTask & { closed_at: string | null; updated_at: string };

const STAGES: { key: string; title: string; statuses: readonly TaskStatus[]; tone: Tone }[] = [
  { key: "stage-sent", title: "Не приняты", statuses: ["sent"], tone: "accent" },
  { key: "stage-work", title: "В работе", statuses: ["accepted", "in_progress"], tone: "ok" },
  // a return has its own colour in the one map (`toneOf`): orange, never the amber of «your move»
  { key: "stage-rework", title: "На доработке", statuses: ["rework"], tone: "redo" },
  { key: "stage-review", title: "На проверке", statuses: ["pending_review"], tone: "warn" },
  { key: "stage-scheduled", title: "Отложены", statuses: ["scheduled"], tone: "muted" },
];

/** «В работе» by the stage the work is at — who has not taken it yet, who is on it, who redoes it. */
function stageSections<T extends Grouped>(tasks: readonly T[]): Section<T>[] {
  const known = new Set<TaskStatus>(STAGES.flatMap((stage) => stage.statuses));
  const sections: Section<T>[] = STAGES.map((stage) => ({
    key: stage.key,
    title: stage.title,
    tone: stage.tone,
    tasks: tasks.filter((task) => stage.statuses.includes(task.status)).sort(compareTasks),
  }));
  const rest = tasks.filter((task) => !known.has(task.status));
  if (rest.length > 0) sections.push({ key: "stage-other", title: "Прочие", tone: "muted", tasks: [...rest].sort(compareTasks) });
  return sections.filter((section) => section.tasks.length > 0);
}

const LOUD: Record<Tone, number> = { danger: 0, warn: 1, redo: 2, fresh: 2, accent: 2, ok: 3, relay: 3, gold: 4, muted: 5 };

const closedFirst = (a: Grouped, b: Grouped) => (closedAtOf(a) > closedAtOf(b) ? -1 : closedAtOf(a) < closedAtOf(b) ? 1 : 0);

/** A pile per person: the loudest reason among their tasks gives the tone, and the loudest people come first. */
function personSections<T extends Grouped>(tasks: readonly T[], reasons: ReadonlyMap<string, DeskReason>, closed: boolean): Section<T>[] {
  const piles = new Map<string, T[]>();
  for (const task of tasks) {
    const pile = piles.get(task.assignee_id);
    if (pile) pile.push(task);
    else piles.set(task.assignee_id, [task]);
  }
  const sections = [...piles].map(([id, pile]) => {
    const tone = pile.reduce<Tone>((loudest, task) => {
      const reason = reasons.get(task.id);
      const own: Tone = reason ? REASON_TONE[reason] : "muted";
      return LOUD[own] < LOUD[loudest] ? own : loudest;
    }, "muted");
    return {
      key: `person:${id}`,
      title: pile[0].assignee?.full_name ?? "Без исполнителя",
      tone,
      tasks: [...pile].sort(closed ? closedFirst : compareTasks),
    };
  });
  return sections.sort((a, b) => LOUD[a.tone] - LOUD[b.tone] || b.tasks.length - a.tasks.length || a.title.localeCompare(b.title, "ru"));
}

const DUE_TONE: Record<string, Tone> = { overdue: "danger", urgent: "warn", review: "warn", today: "accent", closed: "danger" };

/**
 * The table's groups for a tab and a grouping. «Ждут вас» by the reason is the queue's own order
 * (`yoursSections`); by the deadline — the phone's piles with приёмка near the top, the refusals
 * last (they are the only «closed» status this tab holds). «В работе» by the deadline is the
 * phone's `workingSections`, by the stage — not taken, in work, redone, held. History — by the day.
 */
export function tableSections<T extends Grouped>(
  tab: DirectorTab,
  mode: GroupMode,
  tasks: readonly T[],
  reasons: ReadonlyMap<string, DeskReason>,
  now: Date = new Date(),
): Section<T>[] {
  if (mode === "person") return personSections(tasks, reasons, tab === "closed");
  // by the department the screen groups itself (it knows the departments): here — the tab's own order
  if (mode === "department") return tableSections(tab, ownChoices(tab)[0].value, tasks, reasons, now);
  if (tab === "closed") {
    // those are the last seven days, whichever week they fall in: the phone's own word stays the phone's
    return closedSections(tasks, now).map((section) => (section.key === "closed-week" ? { ...section, title: "За 7 дней" } : section));
  }
  if (tab === "yours") {
    if (mode === "reason") {
      return yoursSections(
        tasks.flatMap((task) => {
          const reason = reasons.get(task.id);
          return reason ? [{ task, reason }] : [];
        }),
      );
    }
    return groupTasks([...tasks], "deadline", now, { reviewFirst: true }).map((group) => ({
      key: `due-${group.key}`,
      title: group.key === "closed" ? "Отказы" : group.title,
      tone: DUE_TONE[group.key] ?? "muted",
      tasks: group.tasks,
    }));
  }
  if (mode === "reason") return stageSections(tasks);
  return workingSections(tasks, now, { reviewTitle: "На проверке" });
}

/* -------------------------------------------------------------------------- */
/* A row's moves under the hand and its letters (D-154)                         */
/* -------------------------------------------------------------------------- */

/** The table's letters, by the physical key — a Russian layout presses the same «A». */
export type MoveKey = "KeyA" | "KeyR" | "KeyO" | "KeyN" | "KeyD" | "KeyT" | "KeyE";

export const KEY_CAP: Record<MoveKey, string> = { KeyA: "A", KeyR: "R", KeyO: "O", KeyN: "N", KeyD: "D", KeyT: "T", KeyE: "E" };

/**
 * One button of a row: the phone's action, a short word, the letter that does the same. `main` —
 * the director's own move (the accent); `held` — a reminder went out less than half an hour ago,
 * the button says when instead of asking again.
 */
export type Move = { action: DeskAction; label: string; main: boolean; key?: MoveKey; title?: string; held?: boolean };

export type MoveFlags = {
  /** the employee asks for another deadline (D-128) */
  request?: { proposed: string } | null;
  /**
   * the colleague the refusal suggests (D-128); `outside` — not of the head's branch, so the press
   * asks whom among his own people instead (B-17)
   */
  suggestion?: { name: string; outside?: boolean } | null;
  /** the director's last reminder (D-128) */
  nudgedAt?: string | null;
  /**
   * A subtask asks past its parent's deadline (D-242): «Да» would be refused — the words of the cap
   * («Не позже срока директора: пт 18:00»), and «Другой срок» answers instead.
   */
  capWords?: string | null;
};

/** The answer to a request past the cap: another deadline within it, said why under the hand. */
const capMove = (words: string): Move => ({ action: "retime", label: "Другой срок", main: true, key: "KeyD", title: words });

function nudgeMove(nudgedAt: string | null | undefined, main: boolean, now: Date): Move {
  if (nudgedAt && !canNudgeAgain(nudgedAt, now)) {
    return { action: "nudge", label: `Напомнили ${at(nudgedAt, now)}`, main: false, held: true, title: "Снова напомнить можно через полчаса после прошлого раза" };
  }
  return { action: "nudge", label: "Напомнить", main, key: "KeyN" };
}

const EXTEND: Move = { action: "extend", label: "Срок", main: false, key: "KeyD" };

/**
 * «Передать · Айгуль» — the refusal's suggested colleague, one press. Outside a head's branch the
 * server would refuse it (B-17): the same move asks whom among his own people, and its hint says why.
 */
function handoffMove(suggestion: { name: string; outside?: boolean }): Move {
  if (suggestion.outside) return { action: "handoff", label: "Передать…", main: true, title: `${suggestion.name} — не из вашего отдела: выбрать из своих людей` };
  return { action: "handoff", label: `Передать · ${firstNameOf(suggestion.name)}`, main: true, title: `Передать: ${suggestion.name}` };
}

/**
 * The two buttons a row offers under the hand (hovered or chosen), the reason's own move first —
 * a hand-in «Принять · Доработать», a late one «Напомнить · Срок», a refusal «Передать · Настоять»,
 * a question «Ответить», a request for time «Да · Нет». The actions are the phone card's (`cardKeysFor`):
 * the same transitions, the same sheets. A row with no reason offers the card's quiet keys; a
 * closed one — none, its «⋯» holds the rest.
 */
export function rowMoves(
  task: { status: TaskStatus; created_at: string; scheduled_send_at?: string | null },
  reason: DeskReason | null,
  flags: MoveFlags = {},
  now: Date = new Date(),
): Move[] {
  switch (reason) {
    case "review":
      return [
        { action: "approve", label: "Принять", main: true, key: "KeyA" },
        { action: "rework", label: "Доработать", main: false, key: "KeyR" },
      ];
    case "time": {
      const until = flags.request ? untilWords(flags.request.proposed, now) : null;
      return [
        flags.capWords ? capMove(flags.capWords) : { action: "grant", label: "Да", main: true, title: until ? `Согласовать срок ${until}` : "Согласовать срок" },
        { action: "keep", label: "Нет", main: false, title: "Оставить прежний срок" },
      ];
    }
    case "question":
      return [{ action: "answer", label: "Ответить", main: true, key: "KeyO" }];
    case "declined":
      return flags.suggestion
        ? [handoffMove(flags.suggestion), { action: "insist", label: "Настоять", main: false }]
        : [
            { action: "insist", label: "Настоять", main: true },
            { action: "reassign", label: "Передать", main: false, key: "KeyT" },
          ];
    case "overdue":
      return [nudgeMove(flags.nudgedAt, true, now), EXTEND];
  }
  if (task.status === "scheduled") return [{ action: "sendNow", label: "Отправить сейчас", main: false }, EXTEND];
  if (!WORKING.includes(task.status)) return [];
  if (isWaiting(task, now)) return [nudgeMove(flags.nudgedAt, false, now), EXTEND];
  return [EXTEND, { action: "reassign", label: "Передать", main: false, key: "KeyT" }];
}

/**
 * The buttons of a task on the stack of «Разобрать» (D-154): the row's moves and the phone card's
 * third — «Передать» on a late task, «Отменить» on a refusal, «Оставить прежний» on a request for
 * time. The first that can be pressed is the main one, and Enter presses it.
 */
export function stackMoves(
  task: { status: TaskStatus; created_at: string; scheduled_send_at?: string | null },
  reason: DeskReason,
  flags: MoveFlags = {},
  now: Date = new Date(),
): Move[] {
  switch (reason) {
    case "question":
      return [{ action: "answer", label: "Ответить", main: true, key: "KeyO" }, EXTEND];
    case "declined":
      return [
        flags.suggestion ? handoffMove(flags.suggestion) : { action: "reassign", label: "Передать", main: true, key: "KeyT" },
        { action: "insist", label: "Настоять", main: false },
        { action: "cancel", label: "Отменить", main: false },
      ];
    case "time":
      return flags.capWords
        ? [capMove(flags.capWords), { action: "keep", label: "Оставить прежний", main: false }]
        : [
            { action: "grant", label: flags.request ? `Согласовать · ${untilWords(flags.request.proposed, now)}` : "Согласовать", main: true },
            { action: "retime", label: "Другой срок", main: false, key: "KeyD" },
            { action: "keep", label: "Оставить прежний", main: false },
          ];
    case "overdue": {
      const [nudge, extend] = rowMoves(task, reason, flags, now);
      // a reminder already on its way: the new date is the move
      return [nudge, nudge.held ? { ...extend, main: true } : extend, { action: "reassign", label: "Передать", main: false, key: "KeyT" }];
    }
    default:
      return rowMoves(task, reason, flags, now);
  }
}

/** The move Enter presses: the main one that can be pressed. */
export function enterMove(moves: readonly Move[]): Move | null {
  return moves.find((move) => move.main && !move.held) ?? null;
}

/**
 * A letter of the table and what it does to the chosen row. «reply» — the panel with the caret in
 * the answer field; «edit» — the form «Изменить задачу» (D-200), the desk's own, not a phone action.
 */
export type RowKey = { code: MoveKey; action: DeskAction | "reply" | "edit"; label: string };

/**
 * The letters that work on this row — the hint under the table names only these (D-154). The
 * moves are the ones the phone allows the task (`allActionsFor`): A and R on handed-in work, N and
 * D while the work is in hand, T while it can still change hands. «Передать» by a letter always
 * asks whom — the suggested colleague is the button's one-click way, not a key's. E changes the
 * whole task while it is open (D-200).
 */
export function rowKeys(task: { status: TaskStatus }, flags: { request?: boolean } = {}): RowKey[] {
  const keys: RowKey[] = [];
  const inHand = WORKING.includes(task.status);
  if (task.status === "pending_review") {
    keys.push({ code: "KeyA", action: "approve", label: "принять" }, { code: "KeyR", action: "rework", label: "на доработку" });
  }
  if (task.status !== "revoked") keys.push({ code: "KeyO", action: "reply", label: "ответить" });
  if (inHand && !flags.request) keys.push({ code: "KeyN", action: "nudge", label: "напомнить" });
  if ((inHand && !flags.request) || task.status === "scheduled") keys.push({ code: "KeyD", action: "extend", label: "срок" });
  else if (inHand) keys.push({ code: "KeyD", action: "retime", label: "другой срок" });
  if (inHand || task.status === "declined") keys.push({ code: "KeyT", action: "reassign", label: "передать" });
  if (canEdit(task.status)) keys.push({ code: "KeyE", action: "edit", label: "изменить" });
  return keys;
}

/* -------------------------------------------------------------------------- */
/* Why a task waits — in words with a number (D-154)                           */
/* -------------------------------------------------------------------------- */

const since = (iso: string, now: Date) => spanRu(now.getTime() - new Date(iso).getTime());

type Waiting = Pick<
  BoardTask,
  "deadline" | "completed_at" | "assignee_id" | "question" | "question_at" | "decline_reason" | "time_request" | "suggestion" | "partial" | "last_message" | "nudged_at"
>;

/**
 * The headline of «Разобрать»: how long the director's move has waited — «Просрочена на 7 дней»,
 * «Сдана 40 мин назад — ждёт проверки». The words themselves (the question, the refusal, the
 * request) stand in the card under it. The task's gender, never the person's.
 */
export function reasonHeadline(reason: DeskReason, task: Waiting & { closed_at: string | null; updated_at: string }, now: Date = new Date()): string {
  switch (reason) {
    case "review": {
      const verdict = handInVerdict({ status: "pending_review", deadline: task.deadline, completed_at: task.completed_at });
      return task.completed_at ? `Сдана ${since(task.completed_at, now)} назад${verdict ? ` · ${verdict.text}` : ""} — ждёт проверки` : "Сдана — ждёт проверки";
    }
    case "question":
      return task.question_at ? `Вопрос ждёт ответа ${since(task.question_at, now)}` : "Вопрос ждёт ответа";
    case "declined":
      return `Отказ ${since(closedAtOf(task), now)} назад — решение за вами`;
    case "time":
      return task.time_request ? `Просьба о сроке ждёт ответа ${since(task.time_request.at, now)}` : "Просьба о сроке ждёт ответа";
    case "overdue":
      return task.deadline ? `Просрочена на ${since(task.deadline, now)}` : "Просрочена";
  }
}

/**
 * The grey line of a decision on «Сегодня», part by part: what exactly waits —
 * «сдано 40 мин назад · позже на 3 ч · фото · «всё во вложении»»,
 * ««какой адрес?» · 14 мин без ответа», «не может: «нет доступа»». Nominal, so it never guesses
 * the person's gender. A part with a tone is the one thing of the line worth a colour: a hand-in
 * after the deadline.
 */
export function decisionParts(reason: DeskReason, task: Waiting, now: Date = new Date()): Line[] {
  const words = (parts: (string | Line | null | false | undefined)[]): Line[] =>
    parts.flatMap((part) => (!part ? [] : typeof part === "string" ? [{ text: part }] : [part]));
  switch (reason) {
    case "review": {
      const last = task.last_message && task.last_message.sender_id === task.assignee_id ? task.last_message : null;
      const verdict = handInVerdict({ status: "pending_review", deadline: task.deadline, completed_at: task.completed_at });
      return words([
        task.completed_at ? `сдано ${since(task.completed_at, now)} назад` : "сдано",
        verdict && (verdict.late ? { text: verdict.text, tone: "warn" } : verdict.text),
        last?.type === "photo" && "фото",
        task.partial && "не всё",
        last?.content && `«${last.content}»`,
      ]);
    }
    case "question":
      return words([task.question ? `«${task.question}»` : "вопрос", task.question_at && `${since(task.question_at, now)} без ответа`]);
    case "declined":
      return words([
        task.decline_reason ? `не может: «${task.decline_reason}»` : "отказ без причины",
        task.suggestion && `предлагает: ${firstNameOf(task.suggestion.name)}`,
      ]);
    case "time":
      return words([
        task.time_request ? `просит срок ${untilWords(task.time_request.proposed, now)}` : "просит другой срок",
        task.time_request?.words && `«${task.time_request.words}»`,
      ]);
    case "overdue":
      return words([task.deadline ? `просрочено на ${since(task.deadline, now)}` : "просрочено", task.nudged_at && `напомнили ${at(task.nudged_at, now)}`]);
  }
}

/** The same line as plain words. */
/**
 * The grey line of a task that needs the director without waiting for his decision (lib/tasks/attention.ts):
 * «Сегодня» lists them under «Требует внимания» (D-194) — how long it has lain untaken, that a
 * push will not reach its holder, how soon the deadline is. The decisions and the late ones say their
 * own lines (`decisionLine`): null here.
 */
export function attentionLine(
  reason: AttentionReason,
  task: { created_at: string; scheduled_send_at?: string | null; deadline: string | null },
  now: Date = new Date(),
): string | null {
  switch (reason) {
    case "unaccepted":
      return `не принята с ${humanAqtobe(new Date(sentAtOf(task)), now).replace(/^сегодня /, "")}`;
    case "no_push":
      return "уведомления не доходят — позвоните";
    case "soon":
      return task.deadline ? `срок ${humanAqtobe(new Date(task.deadline), now).replace(/^сегодня /, "в ")}` : null;
    default:
      return null;
  }
}

export function decisionLine(reason: DeskReason, task: Waiting, now: Date = new Date()): string {
  return decisionParts(reason, task, now)
    .map((part) => part.text)
    .join(" · ");
}

/* -------------------------------------------------------------------------- */
/* «Ждут вашего решения» beyond tasks: points disputes and shop orders (D-133)   */
/* -------------------------------------------------------------------------- */

type DisputeWords = { text: string; created_at: string; tx: { amount: number; reason: string } | null };

/** A dispute in a row: the minus and what it was for, then the person's own words. */
export function disputeLines(dispute: DisputeWords, now: Date = new Date()): { title: string; line: string; refund: number } {
  const amount = dispute.tx?.amount ?? 0;
  const reason = dispute.tx?.reason?.trim();
  const minus = amount ? formatNum(amount, { signed: true }) : "";
  return {
    title: ["Оспаривает", minus, reason ? `· ${reason}` : ""].filter(Boolean).join(" "),
    line: `«${dispute.text}» · ${since(dispute.created_at, now)} назад`,
    refund: Math.abs(amount),
  };
}

type OrderWords = { price: number; created_at: string; item: { title: string } | null };

/** An order to hand out in a row: the reward, what it cost, how long it has waited. */
export function orderLines(order: OrderWords, now: Date = new Date()): { title: string; line: string } {
  const points = `${formatNum(order.price)} ${pluralRu(order.price, POINTS_FORMS)}`;
  return { title: order.item?.title ?? "Награда", line: `заказ · ${points} · ${since(order.created_at, now)} назад` };
}

/** The moment's quiet line when no task waits but people do: «1 спор · 2 заказа ждут вас». */
export function extrasWord(disputes: number, orders: number): string | null {
  const total = disputes + orders;
  if (total === 0) return null;
  const parts = [
    disputes > 0 && `${disputes} ${pluralRu(disputes, ["спор", "спора", "споров"])}`,
    orders > 0 && `${orders} ${pluralRu(orders, ["заказ", "заказа", "заказов"])}`,
  ].filter(Boolean);
  return `${parts.join(" · ")} ${total === 1 ? "ждёт" : "ждут"} вас`;
}

/* -------------------------------------------------------------------------- */
/* «Команда сейчас» of «Сегодня» (D-154)                                         */
/* -------------------------------------------------------------------------- */

/** The load colours of lib/people/loads.ts (D-118), by name — this module stays free of hooks. */
export type LoadColorName = "gray" | "green" | "yellow" | "red";

export type PersonNow = {
  /** The avatar's ring: late — red, the director's move or a deadline within a day — amber; calm — none. */
  ring: Tone | null;
  /** What to read about the person in one line. */
  line: string;
  /** Where the person stands in the list: trouble first. */
  rank: number;
};

type OpenTask = { id: string; title: string; deadline: string | null; status: TaskStatus; created_at?: string; scheduled_send_at?: string | null };

const byDeadline = (a: OpenTask, b: OpenTask) => (a.deadline ?? "9").localeCompare(b.deadline ?? "9");

/**
 * One person of «Команда сейчас»: away — why, late — how many and the first title, the director's
 * move — which, a deadline within a day — when, in work — how much (the taken ones only), given and
 * not taken — how many and the first title (amber after half an hour, never green: D-194),
 * nothing — «дел нет».
 * `tasks` — the director's own open tasks of the person (for the titles); `load` — the person's load
 * as the director's alarm reads it (`alarmLoad`, R17): how much — all their work, the same as the
 * team's circles on the phone (D-118); late, handed in and the nearest deadline — his own lane only.
 */
export function personNow(
  person: { availability: string },
  load: { active: number; overdue: number; nearest: string | null; waiting?: number; review?: number; handedIn?: number } | undefined,
  color: LoadColorName,
  tasks: readonly OpenTask[],
  reasons: ReadonlyMap<string, DeskReason>,
  now: Date = new Date(),
): PersonNow {
  if (person.availability === "vacation") return { ring: null, line: "в отпуске", rank: 5 };
  if (person.availability === "sick") return { ring: null, line: "на больничном", rank: 5 };
  const titled = (task: OpenTask | undefined) => (task ? ` · «${task.title}»` : "");
  if (color === "red" && load) {
    const late = tasks.filter((task) => isOverdue(task, now)).sort(byDeadline);
    const count = Math.max(load.overdue, late.length);
    return { ring: "danger", line: `${count} ${pluralRu(count, ["просрочка", "просрочки", "просрочек"])}${titled(late[0])}`, rank: 0 };
  }
  const yours = tasks.filter((task) => reasons.has(task.id) && reasons.get(task.id) !== "overdue");
  if (yours.length === 1) return { ring: "warn", line: `${REASON_WORD[reasons.get(yours[0].id) as DeskReason]}${titled(yours[0])}`, rank: 1 };
  if (yours.length > 1) {
    return { ring: "warn", line: `${yours.length} ${pluralRu(yours.length, ["ждёт вас", "ждут вас", "ждут вас"])}${titled(yours[0])}`, rank: 1 };
  }
  if (color === "yellow" && load?.nearest) {
    const soon = tasks.find((task) => task.deadline === load.nearest);
    return { ring: "warn", line: `срок ${at(load.nearest, now)}${titled(soon)}`, rank: 2 };
  }
  // given and not taken: counted apart from the work in hand, by the company's load or the director's own rows
  const untaken = tasks.filter((task) => task.status === "sent");
  const waiting = Math.max(load?.waiting ?? 0, untaken.length);
  const notTaken = waiting > 0 ? `${waiting} не ${pluralRu(waiting, ["принята", "приняты", "приняты"])}` : "";
  if (color === "green" && load) {
    // «в работе» is what is in hand: neither the untaken nor anything handed in, whoever accepts it
    // (`handedIn` of `alarmLoad`); «на проверке» names only what waits on the viewer (R17)
    const review = load.review ?? 0;
    const taken = Math.max(0, load.active - (load.waiting ?? 0) - (load.handedIn ?? review));
    const parts = [
      taken > 0 ? `${taken} в работе` : "",
      review > 0 ? `${review} на проверке` : "",
      notTaken,
    ].filter(Boolean);
    return { ring: null, line: `${parts.join(" · ")}${load.nearest ? ` · срок ${at(load.nearest, now)}` : ""}`, rank: 3 };
  }
  if (waiting > 0) {
    const stale = untaken.some((task) => task.created_at !== undefined && isStaleUnaccepted({ status: task.status, created_at: task.created_at, scheduled_send_at: task.scheduled_send_at }, now));
    return { ring: stale ? "warn" : null, line: `${notTaken}${titled(untaken[0])}`, rank: 3 };
  }
  return { ring: null, line: "дел нет", rank: 4 };
}

/* -------------------------------------------------------------------------- */
/* The desk's own hand on a task: menus, many rows at once, the pickers (wave 3) */
/* -------------------------------------------------------------------------- */

/**
 * A move's name in a desk menu — a little longer than a button's, «…» when it asks something
 * first (a date, a person, a word, a confirmation). The phone's «Действия» say the same.
 */
export const ACT_LABEL: Record<DeskAction, string> = {
  approve: "Принять",
  rework: "На доработку…",
  answer: "Ответить",
  insist: "Настоять",
  reassign: "Передать…",
  cancel: "Отменить задачу…",
  extend: "Срок…",
  revoke: "Отозвать…",
  sendNow: "Отправить сейчас",
  open: "Открыть",
  remove: "Удалить…",
  grant: "Согласовать срок",
  retime: "Другой срок…",
  keep: "Оставить прежний срок",
  handoff: "Передать предложенному",
  nudge: "Напомнить",
  reissue: "Выдать снова…",
};

/** The letter a move answers to in the table, the panel and the stack — shown in a menu only when it works on that row. */
export function keyOfAction(action: DeskAction | "reply" | "edit", keys: readonly RowKey[]): string | undefined {
  const wanted = action === "answer" ? "reply" : action;
  const key = keys.find((one) => one.action === wanted);
  return key ? KEY_CAP[key.code] : undefined;
}

/** Moves that take a task back or away: red in a menu, asked twice. */
export function isDangerAction(action: DeskAction): boolean {
  return action === "revoke" || action === "cancel" || action === "remove";
}

type Bulky = { id: string; status: TaskStatus; nudged_at?: string | null; time_request?: unknown };

/** What the bar over many marked rows can do to each of them (principle 3: «Принять» is never in bulk). */
export type BulkPlan<T> = { nudge: T[]; extend: T[]; revoke: T[] };

/**
 * The marked rows each bulk move applies to — the same rule as one row's «⋯»: a reminder to work
 * in hand whose last one is older than half an hour and whose holder does not ask for time (a
 * request is answered, not reminded about — D-128), a new date to work in hand or held for the
 * morning, «Отозвать» to anything not closed yet (a refusal's «Отменить» is the same revoke).
 */
export function bulkPlan<T extends Bulky>(tasks: readonly T[], now: Date = new Date()): BulkPlan<T> {
  return {
    nudge: tasks.filter((task) => WORKING.includes(task.status) && !task.time_request && canNudgeAgain(task.nudged_at ?? null, now)),
    extend: tasks.filter((task) => WORKING.includes(task.status) || task.status === "scheduled"),
    revoke: tasks.filter((task) => task.status !== "done" && task.status !== "revoked"),
  };
}

/** The rows between two of them in the table's order, both ends in — a Shift-click. */
export function pickRange(ids: readonly string[], from: string | null, to: string): string[] {
  const end = ids.indexOf(to);
  if (end < 0) return [];
  const start = from ? ids.indexOf(from) : -1;
  if (start < 0) return [to];
  const [a, b] = start <= end ? [start, end] : [end, start];
  return ids.slice(a, b + 1);
}

/** One row in or out of the marked set — a Ctrl-click or X. */
export function togglePick(picked: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(picked);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** The marked rows still on screen, in the table's order — a row that left the table leaves the mark too. */
export function pickedInOrder(ids: readonly string[], picked: ReadonlySet<string>): string[] {
  return ids.filter((id) => picked.has(id));
}

/**
 * A column as wide as its longest word (D-154 wave 3): every row of the desk's grid is a grid of
 * its own, so `auto` would size each row apart and break the columns — the width is reckoned
 * from the words instead. 14 px Inter averages about 7.4 px a letter.
 */
export function fitColumn(texts: readonly string[], { min, max, extra = 24, perChar = 7.4 }: { min: number; max: number; extra?: number; perChar?: number }): string {
  const longest = texts.reduce((most, text) => Math.max(most, text.length), 0);
  return `${Math.round(Math.min(max, Math.max(min, longest * perChar + extra)))}px`;
}

/**
 * The table's columns by the width the list really has — the panel takes it from the window, a
 * person can drag it wider still. The title and the person never give way — a list of tasks
 * without who has them says nothing (D-194): below each floor a column that only repeats
 * something leaves first — the waiting words (the panel and the stage say them), the receipt (the
 * panel's), the stage (the ring at the title says it), the tick (X and Ctrl-click still mark) and,
 * on the very narrowest list, the deadline. `who` at 0: it fits every width, a narrow one tighter.
 */
export const COLUMN_FLOOR = { last: 960, delivery: 760, stage: 640, pick: 500, due: 340, who: 0 } as const;

/** Under this list width the person's column keeps to the face and a short first name. */
export const WHO_TIGHT = 440;

export type TableColumn = keyof typeof COLUMN_FLOOR;

/** The width buckets the table is redrawn at: dragging the panel between two of them costs no render. */
export const COLUMN_FLOORS: readonly number[] = [...new Set<number>([...Object.values(COLUMN_FLOOR), WHO_TIGHT])].sort((a, b) => b - a);

/** The bucket a width falls in — the highest floor it reaches, 0 under all of them. */
export function widthBucket(width: number): number {
  return COLUMN_FLOORS.find((floor) => width >= floor) ?? 0;
}

export function columnFits(column: TableColumn, bucket: number): boolean {
  return bucket >= COLUMN_FLOOR[column];
}

/** The person's column at its tight width: the list is narrower than `WHO_TIGHT`. */
export function whoTight(bucket: number): boolean {
  return bucket < WHO_TIGHT;
}

/** The next row under the cursor of a list (J/K): stays at the ends, the first one when none is held. */
export function cursorStep(ids: readonly string[], current: string | null, delta: 1 | -1): string | null {
  if (ids.length === 0) return null;
  const at = current ? ids.indexOf(current) : -1;
  if (at < 0) return delta > 0 ? ids[0] : ids[ids.length - 1];
  return ids[Math.min(ids.length - 1, Math.max(0, at + delta))];
}

/* ---- dates of the deadline picker (Aqtobe wall clock, +05:00; the days are lib/datetime/calendar's) ---- */

// the picker's quick choices (digits 1…6) are the phone's sheet's too: one set in lib/tasks
export { deadlinePresets, wallIso, type DeadlinePreset } from "@/lib/tasks/deadline-choices";

/**
 * What a person types into the time box, as «HH:MM»: «9» → 09:00, «930» → 09:30, «18.30» → 18:30,
 * «18 30» → 18:30. Null — not a time.
 */
export function parseTimeInput(text: string): string | null {
  const typed = text.trim().replace(/[.\s,-]+/g, ":");
  let hours: number;
  let minutes: number;
  const parts = /^(\d{1,2})(?::(\d{1,2}))?$/.exec(typed);
  if (parts) {
    hours = Number(parts[1]);
    minutes = parts[2] === undefined ? 0 : Number(parts[2].padEnd(2, "0"));
  } else if (/^\d{3,4}$/.test(typed)) {
    hours = Number(typed.slice(0, typed.length - 2));
    minutes = Number(typed.slice(-2));
  } else {
    return null;
  }
  if (hours > 23 || minutes > 59) return null;
  return hmFrom(hours, minutes);
}

/** The time box's ↑/↓: a quarter of an hour, around the clock. */
export function stepHm(hm: string, minutes: number): string {
  const [h, m] = hm.split(":").map(Number);
  const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return hmFrom(Math.floor(total / 60), total % 60);
}

/* ---- the thread at the desk's density ---- */

type Spoken = { sender_id: string; created_at: string; type: string };

/** A word of the same person within this long of the last one hangs under it, without its own name. */
export const THREAD_RUN_MS = 5 * 60_000;

/**
 * Whether a message of the thread opens with its sender's name and time (the desk's dense feed,
 * as a messenger on a computer does): a new person, a pause of five minutes, a new Aqtobe day or
 * a line of history between them — yes; the same person's next word — no.
 */
export function opensRun(previous: Spoken | undefined, current: Spoken): boolean {
  if (!previous) return true;
  const said = (message: Spoken) => message.type !== "status_change" && message.type !== "system";
  if (!said(previous) || !said(current)) return true;
  if (previous.sender_id !== current.sender_id) return true;
  if (aqtobeDay(new Date(previous.created_at)) !== aqtobeDay(new Date(current.created_at))) return true;
  return new Date(current.created_at).getTime() - new Date(previous.created_at).getTime() > THREAD_RUN_MS;
}
