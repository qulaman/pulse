import { isOver, ymdOfEvent } from "@/lib/calendar/agenda";
import { isRunning } from "@/lib/calendar/overview";
import type { CalendarEvent } from "@/lib/calendar/queries";
import { todayYmd } from "@/lib/datetime/calendar";

/** How soon a meeting counts as «now»: it starts within this many minutes. */
const SOON_MIN = 30;

/**
 * The meeting of the moment: on now, else the next one of today within half an hour. It stands in
 * «Дальше» (DayNext); «Встречи и сроки» keeps the rest of the day.
 */
export function meetingNow(events: readonly CalendarEvent[], now: Date): CalendarEvent | null {
  const today = todayYmd(now);
  const todays = events.filter((event) => ymdOfEvent(event) === today && !isOver(event, now)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const running = todays.find((event) => isRunning(event, now));
  if (running) return running;
  const ahead = todays.find((event) => {
    const minutes = (new Date(event.starts_at).getTime() - now.getTime()) / 60_000;
    return minutes > 0 && minutes <= SOON_MIN;
  });
  return ahead ?? null;
}
