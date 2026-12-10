/**
 * D-270: how a handed-in report reads its two new fields — the person's own word for the day
 * (`day_load`) and the tasks that were in their hands (`in_work`) — on the director's and the
 * head's screens, in «Прошлые отчёты», in the file for Excel and on paper. Pure: the screens draw
 * from these, the tests pin them. A report from before the migration has neither field: no word,
 * no tasks, nothing said about it.
 */
import { aqtobeIsoToYmdHm, MONTHS_ABBR_RU, parseYmd, type Ymd } from "@/lib/datetime/calendar";

import { shortHm } from "./format";
import { asDayLoad, dayLoadLabel } from "./load";
import type { DailyReport, DailyReportWorkTask, DayLoad } from "./types";

/* ---- «Каким был день» ---------------------------------------------------------------------------- */

/** The stored load of a report; null — not said, an older report, or a code this build does not know. */
export function dayLoadOf(report: Pick<DailyReport, "day_load">): DayLoad | null {
  return asDayLoad(report.day_load);
}

/**
 * The mark beside the hand-in time: «день: трудный». The word alone beside a name would read as a
 * word about the person («Обычный», «Трудный»), so the mark says whose word it is about — the day.
 * "" — nothing said: no mark at all, never «не указано».
 */
export function dayLoadWords(load: DayLoad | string | null | undefined): string {
  const label = dayLoadLabel(load);
  return label ? `день: ${label.toLowerCase()}` : "";
}

/**
 * «Трудный» and «Аврал» stand a shade above the quiet grey — the person's own word, not an alarm:
 * never the colour of an error.
 */
export function heavyLoad(load: DayLoad | string | null | undefined): boolean {
  return load === "hard" || load === "rush";
}

/* ---- «В работе» ---------------------------------------------------------------------------------- */

/** The tasks in the person's hands when the report went; [] — none, or a report from before D-270. */
export function inWorkOf(report: Pick<DailyReport, "in_work">): DailyReportWorkTask[] {
  return Array.isArray(report.in_work) ? report.in_work : [];
}

/** How many titles a folded line names before «и ещё K». */
export const IN_WORK_TITLES = 2;

/**
 * The titles a line names and how many it leaves to «и ещё K». «и ещё 1» costs as much room as the
 * one title it would hide, so that one is named instead.
 */
export function inWorkSplit<T>(tasks: readonly T[], max: number = IN_WORK_TITLES): { shown: T[]; more: number } {
  if (tasks.length <= max + 1) return { shown: [...tasks], more: 0 };
  return { shown: tasks.slice(0, max), more: tasks.length - max };
}

/** «В работе» for one task, «В работе 3» for more. */
export function inWorkHead(count: number): string {
  return count === 1 ? "В работе" : `В работе ${count}`;
}

/**
 * The quiet line under the day's closed tasks: «В работе 4: Смета по Северному, Акт сверки и ещё 2»,
 * one task — «В работе: Смета по Северному»; "" — nothing in the hands (the line is not drawn).
 */
export function inWorkLine(tasks: readonly Pick<DailyReportWorkTask, "title">[], max: number = IN_WORK_TITLES): string {
  if (tasks.length === 0) return "";
  const { shown, more } = inWorkSplit(tasks, max);
  const titles = shown.map((task) => task.title.trim()).join(", ");
  return `${inWorkHead(tasks.length)}: ${titles}${more ? ` и ещё ${more}` : ""}`;
}

/**
 * A deadline as the report's day reads it: the same day — its hour, «18:00»; another day — «12 дек.»,
 * another year — «12 дек. 2027». The day of the report, not today: the line is that day's snapshot.
 */
export function deadlineWord(iso: string | null | undefined, reportDate: Ymd): string {
  const at = aqtobeIsoToYmdHm(iso ?? null);
  if (!at) return "";
  if (at.ymd === reportDate) return shortHm(at.hm);
  const day = parseYmd(at.ymd);
  if (!day) return "";
  const text = `${day.day} ${MONTHS_ABBR_RU[day.month - 1]}`;
  return parseYmd(reportDate)?.year === day.year ? text : `${text} ${day.year}`;
}

/**
 * What a task in work says under its title in an open list: «на доработке · срок 12 дек.»; a task
 * taken and without a deadline says nothing (the list's caption already says «В работе»).
 */
export function inWorkMeta(task: Pick<DailyReportWorkTask, "status" | "deadline">, reportDate: Ymd): string {
  const deadline = deadlineWord(task.deadline, reportDate);
  return [task.status === "rework" ? "на доработке" : "", deadline ? `срок ${deadline}` : ""].filter(Boolean).join(" · ");
}

/* ---- No words ------------------------------------------------------------------------------------ */

/**
 * What a phone card says in place of the words when there are none — true to what the card shows
 * under it: the day's closed tasks, else only the tasks in work, else nothing at all. The server
 * takes a report without words only with the day's tasks in it (D-155 §7), so the last two are a
 * guard: a row that came some other way still reads true.
 */
export function noWordsLine(report: Pick<DailyReport, "tasks" | "in_work">): string {
  if (Array.isArray(report.tasks) && report.tasks.length > 0) return "Без слов — только задачи дня";
  if (inWorkOf(report).length > 0) return "Без слов — только задачи в работе";
  return "Без слов и задач";
}

/** The cell of the file for Excel: the titles through «; »; null — none (an empty cell). */
export function inWorkTitles(tasks: readonly Pick<DailyReportWorkTask, "title">[]): string | null {
  const titles = tasks.map((task) => task.title.trim()).filter(Boolean);
  return titles.length ? titles.join("; ") : null;
}
