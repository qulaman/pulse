import type { CalendarEvent } from "@/lib/calendar/queries";
import { hmAt, humanYmd, ymdAt } from "@/lib/datetime/calendar";
import { WORKING } from "@/lib/tasks/lifecycle";
import type { TaskWithPeople } from "@/lib/tasks/queries";

/*
 * «Дальше» of the desk's «Сегодня» (D-250): what comes next by the clock — a meeting, or the
 * deadline of a task still in work — so the band always says the nearest hour. Pure: the same rows
 * and the same clock give the same order on every screen.
 */

/** One thing ahead: a meeting (it starts at `at`) or an open task's deadline (it falls at `at`). */
export type NextItem = { kind: "event"; event: CalendarEvent; at: Date } | { kind: "due"; task: TaskWithPeople; at: Date };

const idOf = (item: NextItem) => (item.kind === "event" ? item.event.id : item.task.id);

/**
 * The nearest things ahead of `now`, soonest first: meetings that have not begun (one on now is
 * not ahead — the band shows the meeting of the moment by itself, `skip`) and the deadlines still
 * ahead of tasks in work (sent, taken, back for rework: a handed-in task waits for a decision, not for its
 * hour). At the same minute a meeting comes before a deadline.
 */
export function nextUp(events: readonly CalendarEvent[], tasks: readonly TaskWithPeople[], now: Date, skip: CalendarEvent | null = null): NextItem[] {
  const items: NextItem[] = [];
  for (const event of events) {
    const at = new Date(event.starts_at);
    if (event.cancelled_at || event.id === skip?.id || at.getTime() <= now.getTime()) continue;
    items.push({ kind: "event", event, at });
  }
  const seen = new Set<string>();
  for (const task of tasks) {
    if (!task.deadline || !WORKING.includes(task.status) || seen.has(task.id)) continue;
    const at = new Date(task.deadline);
    if (at.getTime() <= now.getTime()) continue;
    seen.add(task.id);
    items.push({ kind: "due", task, at });
  }
  return items.sort((a, b) => a.at.getTime() - b.at.getTime() || (a.kind === b.kind ? 0 : a.kind === "event" ? -1 : 1) || idOf(a).localeCompare(idOf(b)));
}

/** The hour of a thing ahead and its day said in words: «сегодня», «завтра», «пт, 5 декабря» — on the Aqtobe clock. */
export function whenOf(at: Date, now: Date): { day: string; hour: string } {
  return { day: humanYmd(ymdAt(at), now), hour: hmAt(at) };
}

/** Whole minutes from `now` to `at`, at least one: «через 1 мин», never «через 0 мин». */
export function minutesTo(at: Date | string, now: Date): number {
  return Math.max(1, Math.ceil((new Date(at).getTime() - now.getTime()) / 60_000));
}
