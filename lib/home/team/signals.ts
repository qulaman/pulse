import { matchesDue } from "@/lib/desk/tasks";
import { isWorking } from "@/lib/tasks/lifecycle";
import { pluralRu, type TaskStatus } from "@/lib/tasks/status-text";

/**
 * The side figures of a head's home (D-264): today's reports of the branch, whether pushes reach
 * his people, the branch's week of points. Each folds a read that already exists (`team_daily_report_day`
 * narrowed to his branch, `branch_push_reach`, `branch_rating`); a read that did not come gives null —
 * the tile is then not there, never a zero.
 */

type DayTotals = { workday: boolean; totals: { submitted: number; pending: number; missed: number; excused: number; away?: number } };

/** «Отчёты отдела» today: how many are in of how many were due. */
export type ReportsFigure = {
  submitted: number;
  /** the reports due today; 0 — a day off, or nobody owes one */
  due: number;
  /** 0…1 for the meter */
  share: number;
  /** everybody who owed one has handed it in */
  done: boolean;
  /** a day off: nothing is due, the tile says so */
  off: boolean;
  /** people of the branch who are not at work today and owe no report: why «из N» is fewer than the people */
  away: number;
};

/**
 * The branch's reports of today — the very sum `branchTodayWords` says («сдали 6 из 8»): due is what
 * is in, what is still awaited, what was missed and what was excused. Null — the day did not come
 * (the module is off for the head, or the read failed), or nothing was due on a working day.
 */
export function reportsFigure(day: DayTotals | null | undefined): ReportsFigure | null {
  if (!day) return null;
  const { submitted, pending, missed, excused } = day.totals;
  const due = submitted + pending + missed + excused;
  const away = day.totals.away ?? 0;
  if (!day.workday) return { submitted, due: 0, share: 0, done: false, off: true, away };
  if (due === 0) return null;
  return { submitted, due, share: Math.min(1, submitted / due), done: submitted >= due, off: false, away };
}

/** Whether the pushes reach the people at work: the names of those they do not, in the strip's order. */
export type ReachFigure = {
  /** people of the branch counted */
  total: number;
  /** whom a push does not reach: they see a task only by opening the app */
  missing: { id: string; name: string }[];
  ok: boolean;
};

/**
 * `unreached` — `useBranchPushReach` (undefined — the read is not there: null, no tile); `people` —
 * the people of the branch shown on the home.
 */
export function reachFigure(people: readonly { id: string; name: string }[], unreached: ReadonlySet<string> | null | undefined): ReachFigure | null {
  if (!unreached || people.length === 0) return null;
  const missing = people.filter((person) => unreached.has(person.id)).map(({ id, name }) => ({ id, name }));
  return { total: people.length, missing, ok: missing.length === 0 };
}

/**
 * «2 без уведомлений» / «доходят всем» — the row's words. «Уведомлений» whatever the number: one
 * person has no notifications too, not «no notification».
 */
export function reachWords(figure: ReachFigure): string {
  if (figure.ok) return "доходят всем";
  return `${figure.missing.length} без уведомлений`;
}

/** What it means for them, under the names: the verb goes by how many they are. */
export function reachNote(figure: ReachFigure): string {
  return `о задаче ${pluralRu(figure.missing.length, ["узнает", "узнают", "узнают"])}, только открыв приложение`;
}

type Rated = { user_id: string; display_name: string; points: number; rank: number; is_me: boolean };

/** «Неделя отдела»: the first places by points of the last seven days. */
export type RatingFigure = {
  /** the leaders, the best first; only people with points */
  top: { id: string; name: string; points: number; me: boolean }[];
  /** the head's own place among his branch; null — he has no points this week */
  mine: { place: number; points: number } | null;
  /** everybody's points of the week together */
  total: number;
};

/** How many leaders the tile names. */
export const RATING_TOP = 3;

/**
 * The branch's week (`branch_rating`, the rows of `fn_rating`). Null — the read did not come; an
 * empty week is a figure with nobody in it: the tile says «очков за неделю пока нет».
 */
export function ratingFigure(rows: readonly Rated[] | null | undefined): RatingFigure | null {
  if (!rows) return null;
  const scored = rows.filter((row) => row.points > 0).sort((a, b) => b.points - a.points || a.rank - b.rank);
  const place = scored.findIndex((row) => row.is_me);
  return {
    top: scored.slice(0, RATING_TOP).map((row) => ({ id: row.user_id, name: row.display_name, points: row.points, me: row.is_me })),
    mine: place >= 0 ? { place: place + 1, points: scored[place].points } : null,
    total: scored.reduce((sum, row) => sum + row.points, 0),
  };
}

/** A task with a deadline, as the row of deadlines near reads it. */
type Dated = { id: string; status: TaskStatus; deadline: string | null };

/** «Срок сегодня M · завтра ещё N»: the deadlines of the department's work that fall today and tomorrow. */
export type BurningFigure<T extends Dated> = {
  /** due before today ends, the earliest first; nothing late is here — that is «просрочено» */
  today: T[];
  /** due tomorrow, the earliest first */
  tomorrow: T[];
  /** the row's number: what is left of today, or — with nothing left today — tomorrow's */
  count: number;
  /** which day the number is about */
  day: "tomorrow" | "today";
};

/**
 * The deadlines still ahead among the work somebody is to do: today's (not yet late) and tomorrow's,
 * by the very rule of the «Сроки» filter (`matchesDue`, the day of Asia/Aqtobe). `tasks` — the list of
 * «Отдел», one card per work, so a task passed down is one deadline. Work handed in, refused or held
 * for the morning burns nobody: only what is in somebody's hands counts. The nearer day leads: while
 * anything is left of today the number is today's, and tomorrow's is said beside it. Null — nothing
 * burns.
 */
export function burningFigure<T extends Dated>(tasks: readonly T[], now: Date): BurningFigure<T> | null {
  const doing = tasks.filter((task) => isWorking(task.status) && task.deadline);
  const byDate = (a: T, b: T) => (a.deadline as string).localeCompare(b.deadline as string);
  const today = doing.filter((task) => matchesDue(task, "today", now)).sort(byDate);
  const tomorrow = doing.filter((task) => matchesDue(task, "tomorrow", now)).sort(byDate);
  if (today.length === 0 && tomorrow.length === 0) return null;
  return today.length > 0 ? { today, tomorrow, count: today.length, day: "today" } : { today, tomorrow, count: tomorrow.length, day: "tomorrow" };
}

/**
 * «Срок сегодня» / «Срок завтра» — the row's words over its number: the plain name of the fact. The
 * words promise nothing worse than they mean: a task whose day has passed is late, not lost.
 */
export function burningWords(figure: Pick<BurningFigure<Dated>, "day">): string {
  return figure.day === "today" ? "Срок сегодня" : "Срок завтра";
}

/** The quiet line under them — the other day: «завтра ещё 3», «на завтра сроков нет», «на сегодня сроков нет». */
export function burningNote(figure: Pick<BurningFigure<Dated>, "day" | "tomorrow">): string {
  if (figure.day === "tomorrow") return "на сегодня сроков нет";
  return figure.tomorrow.length > 0 ? `завтра ещё ${figure.tomorrow.length}` : "на завтра сроков нет";
}

type DayRow = { user_id: string; state: string; reminded?: unknown; gone?: boolean };

/**
 * Whom «Напомнить» of the reports asks in one tap: everybody of the branch still owing today's report
 * and not reminded today — the rule of the roll call's «Напомнить всем» (`TeamDayPanel`). `waiting` —
 * all who still owe it, the reminded included: the tile says how many it waits for.
 */
export function reportDebtors<R extends DayRow>(day: { today: boolean; workday: boolean; rows: readonly R[] } | null | undefined): { waiting: R[]; askable: R[] } {
  if (!day || !day.today || !day.workday) return { waiting: [], askable: [] };
  const waiting = day.rows.filter((row) => row.state === "pending" && !row.gone);
  return { waiting, askable: waiting.filter((row) => !row.reminded) };
}

/** Why «Напомнить · N» asks fewer people than still owe a report: who is left out, and how many. */
export type RemindGap = {
  /** reminded today already: one push a person a day */
  reminded: number;
  /** the day is closed for them without a report */
  missed: number;
  /** excused by the director */
  excused: number;
  /** of those the key does ask: pushes do not reach them */
  blind: number;
};

type GapDay = { today: boolean; workday: boolean; rows: readonly (DayRow & { reminded?: unknown })[]; totals: { missed: number; excused: number } };

/**
 * The people between «сдали 13 из 24» and «Напомнить · 8» (D-264): everybody who owes a report and is
 * not asked by the key, by the reason — so the row's numbers close: due − in = asked + reminded +
 * missed + excused. `unreached` — whose pushes do not reach them (`useBranchPushReach`): they are
 * asked all the same, and the row says the reminder will not ring. Null — nothing to explain.
 */
export function remindGap(day: GapDay | null | undefined, unreached?: ReadonlySet<string> | null): RemindGap | null {
  if (!day || !day.today || !day.workday) return null;
  const { waiting, askable } = reportDebtors(day);
  const gap: RemindGap = {
    reminded: waiting.length - askable.length,
    missed: day.totals.missed,
    excused: day.totals.excused,
    blind: unreached ? askable.filter((row) => unreached.has(row.user_id)).length : 0,
  };
  return gap.reminded + gap.missed + gap.excused + gap.blind > 0 ? gap : null;
}

/**
 * «уже напомнили: 2 · не сдали: 3» — the gap in words, in the people's own names of the day's states.
 * A number never parts from its words at the line's end: the space before it does not break.
 */
export function remindGapWords(gap: RemindGap | null): string {
  if (!gap) return "";
  return [
    gap.reminded > 0 ? `уже напомнили:\u00A0${gap.reminded}` : "",
    gap.missed > 0 ? `не сдали:\u00A0${gap.missed}` : "",
    gap.excused > 0 ? `уважительная причина:\u00A0${gap.excused}` : "",
    gap.blind > 0 ? `без уведомлений:\u00A0${gap.blind}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

type Sent = { id: string; status: TaskStatus; assignee_id: string };

/**
 * Whom «Напомнить» of the untaken orders asks in one tap: the orders the head runs that nobody has
 * taken for long (`stale` — the ids the attention verdict names as «не принята»), one per person —
 * a person with three untaken orders hears one reminder, about the oldest.
 */
export function nudgeTargets<T extends Sent>(tasks: readonly T[], stale: ReadonlySet<string>): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const task of tasks) {
    if (task.status !== "sent" || !stale.has(task.id) || seen.has(task.assignee_id)) continue;
    seen.add(task.assignee_id);
    out.push(task);
  }
  return out;
}
