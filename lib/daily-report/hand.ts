import type { Role } from "@/lib/routes";

import type { DailyReportReminder } from "./types";

/**
 * Who reads the team's daily reports, and what their hand may do there (D-152, D-198, D-222): the
 * director — the whole team and every move of the screen; a head of a department — the people of his
 * branch (the database gives him theirs and only theirs, `daily_report_branch()`), and «Напомнить»
 * (the owner, 2026-12-01: «руководитель видит отчёты своего отдела и может напомнить их сдать»).
 * «Просмотрено» / «Проверено», a good reason for a missed day, the answer to a disputed minus and the
 * module's settings stay the director's: a head sees the marks, never the buttons. Pure: the screens
 * read it, the database keeps the rule.
 */
export type ReportsHand = {
  /** whose reports: the company's team, or a head's branch — the screen's words follow it */
  scope: "team" | "branch";
  /** «Просмотрено» by sight, «Проверено», «Проверить все», «Не проверены» and its count, the «новый» dot */
  review: boolean;
  /** «Уважительная причина…» on a missed day and the answer to a disputed minus */
  settle: boolean;
  /** «Напомнить» one person or everybody who owes today's report */
  remind: boolean;
  /** the way into the module's settings («Открыть настройки» on a switched-off module) */
  settings: boolean;
};

const DIRECTOR: ReportsHand = { scope: "team", review: true, settle: true, remind: true, settings: true };
const HEAD: ReportsHand = { scope: "branch", review: false, settle: false, remind: true, settings: false };

/** The hand of this role on the team's reports; null — the role reads only its own (the team, the secretary, the wall). */
export function reportsHand(role: Role | null | undefined): ReportsHand | null {
  if (role === "director") return DIRECTOR;
  if (role === "manager") return HEAD;
  return null;
}

/** May this role open the team's reports at all (`/reports`, `/desk/reports`). */
export function readsTeamReports(role: Role | null | undefined): boolean {
  return reportsHand(role) !== null;
}

/**
 * Who sent the day's reminder, as the reader says it (principle 8): the evening sweep — «авто», the
 * reader himself — «напомнил»; a head's push to anybody else — by his name when the reader knows it
 * («Марат напомнил»), else by the role («руководитель напомнил»); the director's to a head —
 * «директор напомнил». The director reads his own and another director's alike as before: «напомнил».
 */
export function reminderWho(
  reminder: Pick<DailyReportReminder, "by" | "by_id">,
  reader: { role: Role | null | undefined; userId?: string | null; nameOf?: (id: string) => string | null | undefined },
): string {
  if (reminder.by === "auto") return "авто";
  if (reminder.by === "director") return reader.role === "director" ? "напомнил" : "директор напомнил";
  // a head's push (`meta.by = 'manager'`): his own says «напомнил», anybody else's names him
  if (reminder.by_id && reader.userId && reminder.by_id === reader.userId) return "напомнил";
  const name = reminder.by_id ? reader.nameOf?.(reminder.by_id)?.trim() : null;
  return name ? `${name} напомнил` : "руководитель напомнил";
}

/**
 * The quiet state of a head's way into his branch's reports from his own «Отчёты» (Q6b): «сдали 6
 * из 8» today while anything was due, «отчёт сегодня не нужен» on a day off, nothing to say — null
 * (the row stays, without a figure). Never a colour: the row is a way in, not an alarm.
 */
export function branchTodayWords(day: { workday: boolean; totals: { submitted: number; pending: number; missed: number; excused: number } } | undefined): string | null {
  if (!day) return null;
  const { submitted, pending, missed, excused } = day.totals;
  const due = submitted + pending + missed + excused;
  if (!day.workday) return submitted > 0 ? `сдали ${submitted} · выходной` : "сегодня выходной";
  if (due === 0) return null;
  return `сдали ${submitted} из ${due}`;
}

/**
 * The words of a forbidden read for a head (the database refuses one who leads no department):
 * the screen says what is going on instead of an error.
 */
export const NO_BRANCH_WORDS = {
  title: "Отчёты отдела пока недоступны",
  hint: "Отчёты людей видит тот, кто ведёт отдел",
} as const;

/** A head whose department has nobody in it yet: one calm line instead of an empty табель and feed. */
export const EMPTY_BRANCH_WORDS = {
  title: "В отделе пока никого",
  hint: "Отчёты появятся, когда в отдел придут люди",
} as const;
