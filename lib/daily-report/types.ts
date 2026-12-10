/**
 * The daily report contract (D-152, tasks/021): the shapes the database functions return as
 * jsonb and the screens read. One file for both sides — a change here is a change of contract.
 * Days are Asia/Aqtobe calendar days as "YYYY-MM-DD"; instants are ISO timestamptz strings.
 */

export type DailyReportStatus = "submitted" | "missed";

/** A task the person handed over or got closed on that day — written into the report by itself. */
export type DailyReportTask = {
  id: string;
  title: string;
  /** pending_review — «на проверке», done — «принята». */
  status: "pending_review" | "done";
  /** Hand-over time (`tasks.completed_at`). */
  completed_at: string | null;
  /** The director's «Принято» (`tasks.closed_at`), only for done. */
  closed_at: string | null;
  /** Handed over by the deadline; null — the task had none. */
  on_time: boolean | null;
};

/**
 * D-270: the person's own word for the day's load, one of four or none — «Мало дел», «Обычный»,
 * «Трудный», «Аврал» (lib/daily-report/load.ts). Asked for, never required.
 */
export type DayLoad = "light" | "normal" | "hard" | "rush";

/**
 * D-270: a task in the person's hands when the report went — taken and not handed in yet. A task
 * passed down to somebody (an open subtask) is that person's, not the holder's.
 */
export type DailyReportWorkTask = {
  id: string;
  title: string;
  status: "accepted" | "in_progress" | "rework";
  deadline: string | null;
};

export type DailyReport = {
  id: string;
  user_id: string;
  report_date: string;
  status: DailyReportStatus;
  arrived_at: string | null;
  left_at: string | null;
  /** «Чем занимался» — the person's own words. */
  summary: string | null;
  /** Snapshot taken at the last submit; [] on a missed day. */
  tasks: DailyReportTask[];
  /**
   * D-270: what was in the person's hands at the last submit — the day of a long task is a day of
   * work even when nothing was handed in. Optional: a cache or a base from before the migration has
   * none — read a missing field as [].
   */
  in_work?: DailyReportWorkTask[];
  /** D-270: the person's word for the day; null — not said. Optional as `in_work`. */
  day_load?: DayLoad | null;
  submitted_at: string | null;
  updated_at: string;
  /**
   * Points this report brought: +reward, −penalty or 0 (points off, a day off); net of a refund by
   * «Оспорить» and of a minus given back because no report came before it (D-155 §1).
   */
  points: number;
  /**
   * The director excused a missed day (D-183, `excuse_daily_report`): when and why; the minus is
   * given back by an appended transaction, so `points` is already net of it. null — not excused.
   */
  excused_at: string | null;
  excused_reason: string | null;
  /**
   * D-198 «Просмотрено»: the first time a director had the whole report on screen
   * (`mark_daily_reports_seen`); null — not yet, or the person changed the words since. Optional:
   * a cache or a base from before the migration has none — read a missing field as null.
   */
  seen_at?: string | null;
  /** D-198 «Проверено»: when and by which director; null — not checked. Only a submitted report is checked. */
  checked_at?: string | null;
  checked_by?: string | null;
  /**
   * D-198: the person changed the words after a check — the check came off then, the report waits
   * for the director again («изменён после проверки 19:12»). The next check clears it.
   */
  changed_after_check_at?: string | null;
};

/** The employee's screen for one day — `my_daily_report(p_date)`. */
export type MyDailyReportDay = {
  date: string;
  /** Only today's report can be submitted or edited. */
  today: boolean;
  /** A working day by `settings.daily_report.workdays` and not a holiday; points only on these. */
  workday: boolean;
  /** The day is in `settings.daily_report.holidays` (D-155 §7): no report is due, no points. */
  holiday: boolean;
  /** `settings.daily_report.enabled` — off: the screen says so and the form is hidden. */
  enabled: boolean;
  report: DailyReport | null;
  /** Live: what the day holds now (the form shows these before the first submit). */
  tasks: DailyReportTask[];
  /** D-270, live: the tasks in the person's hands now; today only, absent before the migration. */
  in_work?: DailyReportWorkTask[];
  /** Prefill: arrival — the last report's time of day or `work_start`; leaving — now. */
  suggest: { arrived_at: string; left_at: string };
  /**
   * `penalty` — what a miss costs this person: 0 until they have handed in a report before this
   * day (D-155 §1), else the company's rule.
   */
  points: { enabled: boolean; reward: number; penalty: number };
};

/**
 * POST body of the submit (both the RPC args and the outbox payload). D-198: the report no longer
 * asks «Пришёл / Ушёл» — a new client sends neither (null); a submit of an old build waiting in an
 * outbox still carries both and is accepted. Times are never shown (D-194).
 */
export type SubmitDailyReportInput = {
  arrived_at?: string | null;
  left_at?: string | null;
  /**
   * D-198: the Asia/Aqtobe day of the tap ("YYYY-MM-DD"). Without times only it tells a report sent
   * offline before midnight from today's; the base takes yesterday only until the morning tick closes it.
   */
  date?: string;
  summary: string;
  /**
   * D-270: the day's load. A value sets it, "" takes it off, null or absent leaves what is stored
   * (the one-tap «Сдать» of the home screen and an older build send none).
   */
  day_load?: DayLoad | "" | null;
  client_request_id: string;
};

/** `submit_daily_report(...)`: the stored report; `points_awarded` is 0 on an edit or a replay. */
export type SubmitDailyReportResult = {
  report: DailyReport;
  points_awarded: number;
};

/** One row of `my_daily_report_history(p_limit)`: newest first, submitted and missed days. */
export type DailyReportHistoryItem = DailyReport;

/**
 * Where a person stands on a day, for the director:
 * submitted — handed in; missed — a past required day without a report (the morning tick writes the fine,
 * the state is the same before it too); pending — today, not handed in yet;
 * a day the morning tick has closed (`settings.daily_report.checked_on`) and left without a row —
 * away (it skipped the person: leave or sick); days it has not closed yet use today's availability;
 * away — on leave or sick; off — not a workday / not working here yet / the module is off.
 */
export type TeamDayState = "submitted" | "missed" | "pending" | "away" | "off";

export type TeamDayActivity = {
  /** Tasks the person took («Принял») that day. */
  accepted: number;
  /** Tasks handed over («Выполнено») that day. */
  handed_over: number;
  /** Their tasks the director accepted («Принято») that day. */
  closed: number;
  /** Messages they wrote in task threads that day. */
  messages: number;
};

export type TeamDayRow = {
  user_id: string;
  full_name: string;
  position: string | null;
  avatar_url: string | null;
  availability: "active" | "vacation" | "sick";
  state: TeamDayState;
  report: DailyReport | null;
  /** Live, same rule as the report's tasks. */
  tasks: DailyReportTask[];
  activity: TeamDayActivity;
  /** left − arrived, hours with one decimal; null without a report. */
  hours: number | null;
  /**
   * The latest «Сдайте отчёт» push of the day (D-183): the director's «Напомнить» or the sweep's own;
   * its receipt as the delivery queue keeps it. null — nobody was reminded that day.
   */
  reminded: DailyReportReminder | null;
  /**
   * Left the team since (migration 20261124130000): the row is history, the day's counts are the
   * team's now (lib/people/team.ts). Absent before that migration — then read from the roster.
   */
  gone?: boolean;
};

export type DailyReportReminder = {
  /** Queued at. */
  at: string;
  /** who: the director, a head of a department (his branch, Q6b), or the evening sweep */
  by: "director" | "manager" | "auto";
  /** the one who pressed «Напомнить»; absent for the sweep and before the heads could remind */
  by_id?: string | null;
  sent_at: string | null;
  seen_at: string | null;
};

/** The director's day — `team_daily_report_day(p_date)`; rows: submitted, pending, missed, away, off; by name inside. */
export type TeamDay = {
  date: string;
  today: boolean;
  workday: boolean;
  rows: TeamDayRow[];
  totals: {
    team: number;
    submitted: number;
    missed: number;
    pending: number;
    away: number;
    /** Missed days the director excused (D-183); `missed` leaves them out. */
    excused: number;
    handed_over: number;
    closed: number;
  };
};

export type TeamPeriodRow = {
  user_id: string;
  full_name: string;
  position: string | null;
  avatar_url: string | null;
  /** Days the report was due: workdays in the period from `started_on`, after the person joined, not after today. */
  workdays: number;
  /** Reports handed in on the days they were due (D-183: a report on a day off is not counted). */
  submitted: number;
  /** Due days without a report, the excused ones left out. */
  missed: number;
  /** Missed days the director excused (D-183). */
  excused: number;
  /** submitted / (submitted + missed), 0..1; null when nothing was due yet. */
  submit_rate: number | null;
  /** Average local time of day, "HH:MM"; null without reports. */
  avg_arrived: string | null;
  avg_left: string | null;
  avg_hours: number | null;
  hours_total: number;
  handed_over: number;
  closed: number;
  /** Of the handed-over tasks with a deadline: by it / after it. */
  on_time: number;
  late: number;
  /** Sum of the report rules' points in the period (+ for submitted, − for missed). */
  points: number;
  /**
   * When the person usually hands the report in — the average local time of `submitted_at`, "HH:MM"
   * (migration 20261124130000); null without reports, absent before the migration. The typed
   * `avg_arrived` / `avg_left` / `avg_hours` are what the form prefilled — never shown as attendance (D-194).
   */
  usual_submitted?: string | null;
  /** Left the team since: history, out of the period's counts (as `TeamDayRow.gone`). */
  gone?: boolean;
};

/** The director's period — `team_daily_report_period(p_from, p_to)`, both days inclusive, at most 92 days. */
export type TeamPeriod = {
  from: string;
  to: string;
  rows: TeamPeriodRow[];
  /** One entry per calendar day of the period, oldest first — the team's line of the period. */
  days: { date: string; workday: boolean; submitted: number; missed: number; excused: number; handed_over: number; closed: number }[];
  totals: {
    team: number;
    submitted: number;
    missed: number;
    excused: number;
    submit_rate: number | null;
    handed_over: number;
    closed: number;
    hours_total: number;
  };
};

/** RPC names of the module — the only way the screens talk to the database for it. */
export const DAILY_REPORT_RPC = {
  my: "my_daily_report",
  submit: "submit_daily_report",
  history: "my_daily_report_history",
  teamDay: "team_daily_report_day",
  teamPeriod: "team_daily_report_period",
  /** One person's reports for the director, newest first (D-183). */
  person: "person_daily_reports",
  /** «Уважительная причина» on a missed day (D-183). */
  excuse: "excuse_daily_report",
  /** «Напомнить» — called through POST /api/reports/remind, which also kicks the delivery queue. */
  remind: "remind_daily_report",
  /** D-198: all reports, days in a row, newest first, with the director's filters. */
  feed: "team_daily_reports_feed",
  /** D-198: «Просмотрено» — set once per report by what stayed on a director's screen. */
  seen: "mark_daily_reports_seen",
  /** D-198: «Проверено» on / off — called through POST /api/reports/check (outbox, принцип 7). */
  check: "check_daily_reports",
} as const;

/** D-198: a report in the director's feed — the report and whose it is. */
export type FeedReport = DailyReport & {
  full_name: string;
  position: string | null;
  avatar_url: string | null;
  /** Left the team since: the report stays, out of the day's counts (as `TeamDayRow.gone`). */
  gone?: boolean;
};

/** D-198: a past due day without a report, in the feed's day line «без отчёта: …». */
export type FeedMissed = {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  /** The director recorded «Уважительная причина» (D-183). */
  excused: boolean;
  /** The missed row (excuse needs it); null — the morning tick has not written it yet. */
  report_id: string | null;
};

/**
 * D-198: one day of the feed. Counts are the «Табель»'s for that day (the team now, due days only —
 * D-183, D-194) and do not depend on the filters; `reports` and `missed_people` do.
 */
export type FeedDay = {
  date: string;
  today: boolean;
  workday: boolean;
  /** People the report was due from that day. */
  due: number;
  /** Of them, handed in. */
  submitted: number;
  /** Due, not handed in, not excused (past days; today — 0). */
  missed: number;
  excused: number;
  /** Today only: due and not handed in yet. */
  pending: number;
  /** Submitted reports matching the filters, the latest hand-in first. */
  reports: FeedReport[];
  /** Past days: who did not hand in, by name. [] under a word or «не проверены» filter. */
  missed_people: FeedMissed[];
};

/**
 * D-198: `team_daily_reports_feed(p_before, p_days, p_user, p_query, p_unchecked)` — the days of
 * [p_before − p_days, p_before), newest first; a day is listed when it is today or has reports or
 * missed people under the filters. `next_before` — pass as `p_before` for the page before; null —
 * nothing earlier (before the module started or the first report).
 */
export type ReportsFeedPage = {
  days: FeedDay[];
  /** The oldest day this page looked at (inclusive). */
  from: string;
  next_before: string | null;
};

/** D-198: what the director narrowed the feed to — every field lives in the address. */
export type ReportsFeedFilter = {
  /** One person (`?who=`): the feed goes through months for them alone. */
  who: string | null;
  /** Words to find in the report's words and its tasks' titles (`?q=`); "" — none. */
  q: string;
  /** «Не проверены» (`?only=new`): submitted reports without «Проверено». */
  unchecked: boolean;
};

/** D-198: the review fields of one report — what seen / check return and the caches are patched with. */
export type ReviewMark = Pick<DailyReport, "id" | "seen_at" | "checked_at" | "checked_by" | "changed_after_check_at">;

/** D-198: POST /api/reports/check body → `check_daily_reports(p_ids, p_on, client_request_id)`. */
export type CheckDailyReportsInput = {
  ids: string[];
  on: boolean;
  client_request_id: string;
};

/** D-198: the marks as stored after the call; reports that were not submitted or not the company's are left out. */
export type CheckDailyReportsResult = { reports: ReviewMark[]; duplicate?: boolean };

/** One row of `person_daily_reports(p_user_id, p_from, p_to)`: the report and the dispute on its minus. */
export type PersonDailyReport = DailyReport & {
  /**
   * The person's dispute of this report's minus; null — none. `text` — their words, the director's
   * to read; a head gets the dispute without them (null, Q6b): it is between the person and the director.
   */
  dispute: { id: string; transaction_id: string; text: string | null; created_at: string; resolved: boolean } | null;
};

/** `excuse_daily_report(...)`: the stored report and the points given back (0 — there was no minus). */
export type ExcuseDailyReportResult = { report: DailyReport; points_returned: number };

/** POST /api/reports/remind → `remind_daily_report(p_user_ids, ...)`. */
export type RemindDailyReportResult = {
  /** Who got a push queued now. */
  reminded: string[];
  /**
   * Who did not, and why: already reminded today, the report is in, away, not due today,
   * `not_signed_in` — never signed in yet, the report waits for the first sign-in (D-266),
   * `first_day` — signed in for the first time today, the report is expected from tomorrow, or
   * `late` — the delivery window is shut till tomorrow, a push then would be about a day that is over.
   */
  skipped: { user_id: string; reason: "already" | "submitted" | "away" | "not_due" | "not_signed_in" | "first_day" | "late" }[];
  /** Before the window opens (08:00) the pushes wait for it: when they leave; null — now. */
  deliver_after?: string | null;
};

/** Errors the RPCs raise (`raise exception '<code>'`), mapped to Russian words by the screens. */
export type DailyReportError =
  | "daily_report_disabled"
  | "not_team_member"
  | "bad_times"
  | "summary_required"
  | "summary_too_long"
  | "bad_period"
  | "not_missed"
  | "already_excused"
  | "disputed"
  | "reason_required"
  /** D-198: check_daily_reports got no ids or more than 200. */
  | "bad_ids"
  /** D-270: submit_daily_report got a day's load outside the four. */
  | "bad_day_load";
