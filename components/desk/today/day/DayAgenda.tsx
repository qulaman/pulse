"use client";

import { BellRing, CalendarClock, Check, Users } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";

import { humanAqtobe } from "@/lib/ai/time";
import { isOver, peopleCount, timeRange, ymdOfEvent } from "@/lib/calendar/agenda";
import type { CalendarEvent } from "@/lib/calendar/queries";
import { todayYmd } from "@/lib/datetime/calendar";
import { shortName } from "@/lib/people/names";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { isOverdue, pluralRu } from "@/lib/tasks/status-text";

import { Card, DayList, Head, Mark, Person, toneOf, DayItem } from "./kit";

/** How many of today's deadlines stand before «ещё N в задачах». */
const DUE_SHOWN = 4;

/** «сегодня 18:00» → «18:00» and no day; «вчера 17:00» → «17:00» and «вчера». */
function hourOf(iso: string, now: Date): { hour: string; day: string } {
  const words = humanAqtobe(new Date(iso), now);
  const cut = words.lastIndexOf(" ");
  const day = cut > 0 ? words.slice(0, cut) : "";
  return { hour: cut > 0 ? words.slice(cut + 1) : words, day: day === "сегодня" ? "" : day };
}

/** One tile of the row: comes and goes by opacity and scale, the rest slide to their places. */
function Tile({ children }: { children: ReactNode }) {
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1, transition: { duration: 0.2, ease: [0.2, 0.8, 0.2, 1] } }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14 } }}
      className="min-w-0"
    >
      {children}
    </motion.li>
  );
}

/** The day's meetings and deadlines worth a line here; none — the block is a capsule (TodayScreen). */
export function agendaOf(events: readonly CalendarEvent[], now: Date, band: CalendarEvent | null): CalendarEvent[] {
  const today = todayYmd(now);
  return events
    .filter((event) => ymdOfEvent(event) === today && event.id !== band?.id)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

/**
 * «Встречи и сроки» (D-164, D-196): the day as a row of tiles, each with its hour in large figures —
 * the day's meetings in order (the past ones quiet and struck through, the one of «Сейчас» left to
 * its card), then the deadlines of the director's tasks that fall today, each a tile that opens the
 * task; a deadline gone is a block of red. Under the row — «ещё N» and «Напомню сегодня · N».
 */
export function DayAgenda({
  events,
  due,
  reminders,
  onOpenTask,
  now,
  note,
  index,
  meId = null,
}: {
  /** who looks: a deadline of his own order says «вы», not his name (a head's day, D-245) */
  meId?: string | null;
  /** today's meetings without the one «Сейчас» shows (`agendaOf`) */
  events: readonly CalendarEvent[];
  /** the director's open tasks due today, the earliest first */
  due: readonly TaskWithPeople[];
  reminders: { count: number; next: Date | null } | null;
  onOpenTask: (id: string) => void;
  now: Date;
  /** the meetings did not load, or are an old copy */
  note: ReactNode;
  index: number;
}) {
  const reminding = reminders && reminders.count > 0 ? reminders : null;
  return (
    <Card ink="sky" index={index} testId="today-agenda">
      <Head icon={CalendarClock} sign="calendar" title="Встречи и сроки" href="/desk/calendar" />
      {note}
      <ul className="day-times" data-testid="today-times">
        <AnimatePresence initial={false}>
          {events.map((event) => {
            const over = isOver(event, now);
            const ahead = Math.ceil((new Date(event.starts_at).getTime() - now.getTime()) / 60_000);
            const soon = !over && ahead > 0 && ahead <= 30;
            return (
              <Tile key={event.id}>
                <Link
                  href={`/desk/calendar?e=${encodeURIComponent(event.id)}`}
                  prefetch={false}
                  className="day-time desk-focus"
                  style={toneOf(over ? "muted" : "sky")}
                  title={timeRange(event)}
                  data-over={over ? "" : undefined}
                  data-cal={event.id}
                  data-testid="today-meeting"
                >
                  <span className="day-time-top">
                    <Mark icon={over ? Check : CalendarClock} ink={over ? "muted" : "sky"} />
                    <span className="truncate">встреча</span>
                    <span className="ml-auto inline-flex items-center gap-1" title={`Участников: ${peopleCount(event)}`}>
                      <Users size={12} aria-hidden />
                      <span className="nums">{peopleCount(event)}</span>
                    </span>
                  </span>
                  <span className="day-time-title" title={event.title}>
                    {event.title}
                  </span>
                  <span className="day-time-foot">
                    <span className="day-time-figure nums">{hourOf(event.starts_at, now).hour}</span>
                    <span className="day-time-word">{over ? "прошла" : soon ? `через ${ahead} мин` : ""}</span>
                  </span>
                </Link>
              </Tile>
            );
          })}
          {due.slice(0, DUE_SHOWN).map((task) => {
            const late = isOverdue(task, now);
            const who = task.assignee?.full_name ?? "";
            const at = task.deadline ? hourOf(task.deadline, now) : { hour: "сегодня", day: "" };
            return (
              <Tile key={task.id}>
                <button
                  type="button"
                  onClick={() => onOpenTask(task.id)}
                  className="day-time desk-focus"
                  style={toneOf(late ? "pencil" : "pen")}
                  title={late ? "Срок прошёл" : "Срок сегодня"}
                  data-testid="today-due"
                  data-overdue={late ? "" : undefined}
                  data-task={task.id}
                >
                  <span className="day-time-top">
                    <Person id={task.assignee_id} name={who || "?"} size={20} />
                    <span className="truncate">{meId && task.assignee_id === meId ? "вы" : shortName(who) || "Без исполнителя"}</span>
                  </span>
                  <span className="day-time-title" title={task.title}>
                    {task.title}
                  </span>
                  <span className="day-time-foot">
                    <span className="day-time-figure nums">{at.hour}</span>
                    <span className="day-time-word">{late ? `просрочено${at.day ? ` · ${at.day}` : ""}` : "срок"}</span>
                  </span>
                </button>
              </Tile>
            );
          })}
        </AnimatePresence>
      </ul>
      <DayList>
        {due.length > DUE_SHOWN ? (
          <DayItem key="due-more">
            <Link href="/desk/tasks?due=today" prefetch className="day-row desk-focus day-muted" style={{ gridTemplateColumns: "1fr" }} data-testid="today-due-more">
              ещё {due.length - DUE_SHOWN} {pluralRu(due.length - DUE_SHOWN, ["срок", "срока", "сроков"])} — в «Задачах»
            </Link>
          </DayItem>
        ) : null}
        {reminding ? (
          <DayItem key="reminders">
            {/* a quiet line, not a list (D-177): the thoughts are private, «Заметки» shows them */}
            <Link href="/desk/notes" prefetch className="day-row desk-focus day-muted" data-testid="today-reminders">
              <span className="day-when">{reminding.next ? humanAqtobe(reminding.next, now).replace(/^сегодня /, "") : "сегодня"}</span>
              <span className="flex min-w-0 items-center gap-2">
                <Mark icon={BellRing} ink="warn" />
                <span className="truncate">
                  Напомню сегодня · <span className="nums">{reminding.count}</span>
                </span>
              </span>
              <span />
            </Link>
          </DayItem>
        ) : null}
      </DayList>
    </Card>
  );
}
