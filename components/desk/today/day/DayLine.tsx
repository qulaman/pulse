"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type RefObject } from "react";

import { aqtobeDay } from "@/lib/ai/time";
import { hhmm, spanOf } from "@/lib/calendar/agenda";
import type { CalendarEvent } from "@/lib/calendar/queries";
import {
  askAt,
  askRange,
  askStep,
  askWords,
  clockWords,
  DAY_FROM,
  dayLines,
  dayPassedWords,
  inWorkingDay,
  lineMeetings,
  minuteOf,
  pulseColumns,
  shareOf,
  SLOT_MINUTES,
  SLOTS,
  spreadMarks,
  type AskRange,
} from "@/lib/desk/day-feed";
import { shortWhen } from "@/lib/desk/home";
import { shortName } from "@/lib/people/names";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { isOverdue } from "@/lib/tasks/status-text";
import type { TvEvent } from "@/lib/tv/feed";

import { KIND, wordsOf } from "./DayFeed";
import { Card, toneOf, useArrivals } from "./kit";

/*
 * «Линия дня» (D-250): the working day 08–19 as one horizon across the top of «Сегодня». Above the
 * axis — what the company did, a column of bricks a quarter of an hour, a brick an event in its ink
 * (the same events as «Лента дня»); under it — the director's own day: meetings from start to end,
 * deadlines as diamonds at their hour. A stroke at the current minute; the part of the day already
 * gone is drawn stronger. The line builds itself once as the page first shows (app/desk/today-line.css)
 * and then stands still: the minute's tick only moves the stroke. Every mark says what it is by its
 * ids (`data-ev`, `data-cal`, `data-task`), so the hand over it lights its row in the feed and its
 * tile in «Встречи и сроки» (hot.ts).
 *
 * The line is also a way in (D-251) where the screen has an order line (`onAsk`): the part ahead of
 * now answers the hand — a quiet mark stands at the nearest half hour, «+ 15:00», and a click opens
 * the order line with «Сегодня в 15:00 » in it, so a meeting or a deadline is one move. The marks of
 * the day stand above it and keep their own clicks; the part gone answers nothing.
 */

/** The hours the axis names, 08 to 19. */
const HOURS = Array.from({ length: 12 }, (_, index) => 8 + index);
/** Bricks in one column of the line; a busier quarter of an hour says its count in the hint. */
const BRICKS = 5;
/** The first showing's wave runs left to right in at most this many steps. */
const STEPS = 20;
/** Two deadlines never stand closer than this, in pixels: each stays a diamond of its own. */
const DUE_GAP = 14;
/** The stroke's time label goes to the stroke's left once the line's end is nearer than this, in pixels. */
const FLIP_PX = 48;
/** How far from the stroke, on the label's side, an hour's figure gives way to the time label, in pixels. */
const CLOCK_PX = 54;
/** How near the stroke, on its other side, an hour's figure gives way to the stroke itself. */
const STROKE_PX = 10;
/** The marks that land after the line first stood (the day was still loading) rise for this long. */
const LANDING_MS = 900;
/** The asked hour's label goes to the mark's left once the line's end is nearer than this, in pixels. */
const ASK_FLIP_PX = 64;

const pct = (value: number) => `${(value * 100).toFixed(3)}%`;
/** A place on the line as its step in the first showing's wave. */
const stepOf = (share: number) => Math.min(STEPS - 1, Math.floor(share * STEPS));

/** The width of the line's field, kept up to date: deadlines are spread apart in pixels. */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setWidth(Math.round(node.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

export function DayLine({
  feed,
  events,
  due,
  now,
  onOpenTask,
  loading = false,
  onAsk,
}: {
  /** the company's day: the same events «Лента дня» gets (`useTvDay`) */
  feed: readonly TvEvent[];
  /** today's meetings, the past ones too */
  events: readonly CalendarEvent[];
  /** the director's open tasks whose deadline is today */
  due: readonly TaskWithPeople[];
  now: Date;
  onOpenTask: (id: string) => void;
  /** the feed or the calendar still lands: the axis stands, no marks yet */
  loading?: boolean;
  /**
   * The screen's order line takes a text (D-251): an hour picked on the line ahead of now opens it
   * with «Сегодня в 15:00 ». None — a screen without an order line (a head's): the line only shows.
   */
  onAsk?: (text: string) => void;
}) {
  const field = useRef<HTMLDivElement>(null);
  const width = useWidth(field);
  // the line stood while the day was loading: its marks rise as they land, not as the page shows
  const [startedLoading] = useState(loading);
  const minute = minuteOf(now);
  const at = shareOf(minute);
  const working = inWorkingDay(now);
  const range = onAsk ? askRange(now) : null;
  const flip = width > 0 ? (1 - at) * width < FLIP_PX : at > 0.95;
  // the hour the time label lands on gives way to it: the minute is the more exact of the two
  const covered = (hour: number) => {
    if (!working || width <= 0) return false;
    const off = (shareOf(hour * 60) - at) * width;
    return flip ? off > -CLOCK_PX && off < STROKE_PX : off > -STROKE_PX && off < CLOCK_PX;
  };
  return (
    <Card ink="sky" className="day-line" testId="today-line">
      <div className="day-line-body">
        <div className="day-line-name">
          <h2 className="day-head-link">Линия дня</h2>
          <p className="day-line-passed">{dayPassedWords(now)}</p>
        </div>
        <div ref={field} className="day-line-field" style={{ "--at": at } as CSSProperties} data-ask={range ? "" : undefined}>
          <span aria-hidden className="day-line-axis" />
          <span aria-hidden className="day-line-past" />
          {HOURS.map((hour) => (
            <span key={hour} aria-hidden className="day-line-hour" style={{ left: pct(shareOf(hour * 60)) }} data-covered={covered(hour) ? "" : undefined}>
              {hour}
            </span>
          ))}
          {/* under the marks of the day: a brick, a meeting or a diamond keeps its own click */}
          {range && onAsk ? <Ask range={range} at={at} width={width} onAsk={onAsk} /> : null}
          {loading ? null : <Marks feed={feed} events={events} due={due} now={now} width={width} onOpenTask={onOpenTask} landing={startedLoading} />}
          {/* the stroke stands only inside the working day: before and after it the caption says so */}
          {working ? (
            <span aria-hidden className="day-line-now" style={{ left: pct(at) }} data-flip={flip ? "" : undefined}>
              <span className="day-line-clock">{clockWords(minute)}</span>
            </span>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

/**
 * The line as a way in (D-251): one catcher over the part of the field ahead of now, under the marks
 * of the day. The hand over it stands a quiet mark at the nearest half hour it may ask for («+ 15:00»,
 * never before the next half hour, never past 19:00); a click asks that hour. From the keyboard it is
 * one stop: ← / → move the mark by half an hour, Enter or Space asks. The screen's J/K stay its own.
 */
function Ask({ range, at, width, onAsk }: { range: AskRange; at: number; width: number; onAsk: (text: string) => void }) {
  const [hour, setHour] = useState<number | null>(null);
  // the mark was brought by the keyboard: the hand leaving the line does not take it away
  const keyed = useRef(false);
  // the minute's tick may pass the hour shown: it moves on to the first one still offered
  const shown = hour === null ? null : askStep(hour, 0, range);
  const share = shown === null ? 0 : shareOf(shown);
  const flip = width > 0 && (1 - share) * width < ASK_FLIP_PX;
  const hourAt = (event: ReactMouseEvent<HTMLElement>) => {
    const box = event.currentTarget.parentElement?.getBoundingClientRect();
    return box && box.width > 0 ? askAt((event.clientX - box.left) / box.width, range) : range.from;
  };
  return (
    <>
      <div
        role="button"
        tabIndex={0}
        aria-label="Новое поручение на время — выберите час на линии"
        className="day-line-ask"
        style={{ left: pct(at) }}
        onPointerMove={(event) => setHour(hourAt(event))}
        onPointerLeave={() => {
          if (!keyed.current) setHour(null);
        }}
        onClick={(event) => onAsk(askWords(hourAt(event)))}
        onFocus={(event) => {
          // only a keyboard's focus brings the mark: a click focuses too, and the hand already holds it
          if (!event.currentTarget.matches(":focus-visible")) return;
          keyed.current = true;
          setHour((was) => was ?? range.from);
        }}
        onBlur={() => {
          keyed.current = false;
          setHour(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            keyed.current = true;
            setHour(shown === null ? range.from : askStep(shown, event.key === "ArrowRight" ? 1 : -1, range));
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onAsk(askWords(shown ?? range.from));
          }
        }}
        data-testid="today-line-ask"
      />
      {shown !== null ? (
        <span
          aria-hidden
          className="day-line-ask-mark"
          style={{ transform: `translateX(${(share * width).toFixed(1)}px)` }}
          data-flip={flip ? "" : undefined}
          data-testid="today-line-ask-mark"
        >
          <span className="day-line-ask-time">+ {clockWords(shown)}</span>
        </span>
      ) : null}
    </>
  );
}

/**
 * The marks of the day: mounted once the day is in, so those standing then are the first paint; a
 * mark that comes later (a new event, a meeting just made) rises in its place once.
 */
function Marks({
  feed,
  events,
  due,
  now,
  width,
  onOpenTask,
  landing,
}: {
  feed: readonly TvEvent[];
  events: readonly CalendarEvent[];
  due: readonly TaskWithPeople[];
  now: Date;
  width: number;
  onOpenTask: (id: string) => void;
  landing: boolean;
}) {
  const lines = useMemo(() => dayLines(feed, now), [feed, now]);
  const columns = useMemo(() => pulseColumns(lines), [lines]);
  const meetings = useMemo(() => lineMeetings(events, now), [events, now]);
  const byId = useMemo(() => new Map(events.map((event) => [event.id, event])), [events]);
  const today = aqtobeDay(now);
  // a deadline of another day has no hour on this line
  const deadlines = useMemo(
    () => due.flatMap((task) => (task.deadline && aqtobeDay(new Date(task.deadline)) === today ? [{ task, deadline: task.deadline }] : [])),
    [due, today],
  );
  // the field's width is known after the first layout; until then the diamonds stand at their hours
  const room = width > 0 ? width : 1000;
  const placed = spreadMarks(
    deadlines.map((item) => shareOf(minuteOf(new Date(item.deadline))) * room),
    room,
    DUE_GAP,
  );

  const ids = useMemo(
    () => [...lines.map((line) => line.id), ...meetings.map((item) => `cal:${item.id}`), ...deadlines.map((item) => `task:${item.task.id}`)],
    [lines, meetings, deadlines],
  );
  const arrived = useArrivals(ids);

  const [land, setLand] = useState(landing);
  useEffect(() => {
    if (!land) return;
    const timer = window.setTimeout(() => setLand(false), LANDING_MS);
    return () => clearTimeout(timer);
  }, [land]);

  return (
    <>
      <div className="day-line-bricks" role="img" aria-label={`События дня по времени: ${lines.length}`} data-landing={land ? "" : undefined} data-testid="today-feed-pulse">
        {columns.map((column) => {
          const from = DAY_FROM + column.slot * SLOT_MINUTES;
          const bricks = column.lines.slice(-BRICKS);
          return (
            <span
              key={column.slot}
              className="day-line-col"
              style={{ left: pct(column.slot / SLOTS), width: pct(1 / SLOTS), "--i": stepOf(column.slot / SLOTS) } as CSSProperties}
              title={column.lines.length > BRICKS ? `${clockWords(from)}–${clockWords(from + SLOT_MINUTES)} · событий: ${column.lines.length}` : undefined}
            >
              {bricks.map((line) => (
                <i
                  key={line.id}
                  className="day-brick"
                  style={toneOf(KIND[line.kind].ink)}
                  title={`${shortWhen(line.at, now)} · ${wordsOf(line)}`}
                  data-kind={line.kind}
                  data-ev={line.id}
                  data-task={line.taskId ?? undefined}
                  data-fresh={arrived.has(line.id) ? "" : undefined}
                />
              ))}
            </span>
          );
        })}
      </div>
      <div className="day-line-marks" data-landing={land ? "" : undefined}>
        {meetings.map((item) => {
          const event = byId.get(item.id);
          const words = `${event ? spanOf(event) : ""} · ${event?.title ?? "Встреча"}`;
          return (
            <Link
              key={item.id}
              href={`/desk/calendar?e=${encodeURIComponent(item.id)}`}
              prefetch={false}
              className="day-line-meet desk-focus"
              style={{ left: pct(item.from), width: pct(item.to - item.from), "--i": stepOf(item.from) } as CSSProperties}
              title={words}
              aria-label={`Встреча ${words}`}
              data-lane={item.lane}
              data-state={item.state}
              data-cal={item.id}
              data-fresh={arrived.has(`cal:${item.id}`) ? "" : undefined}
              data-testid="today-line-meeting"
            />
          );
        })}
        {deadlines.map(({ task, deadline }, index) => {
          const late = isOverdue(task, now);
          const who = task.assignee?.full_name ? ` — ${shortName(task.assignee.full_name)}` : "";
          const words = `срок ${hhmm(deadline)}${late ? " прошёл" : ""} · ${task.title}${who}`;
          const share = (placed[index] ?? 0) / room;
          return (
            <button
              key={task.id}
              type="button"
              className="day-line-due desk-focus"
              style={{ left: pct(share), "--i": stepOf(share) } as CSSProperties}
              title={words}
              aria-label={words}
              onClick={() => onOpenTask(task.id)}
              data-late={late ? "" : undefined}
              data-task={task.id}
              data-fresh={arrived.has(`task:${task.id}`) ? "" : undefined}
              data-testid="today-line-due"
            />
          );
        })}
      </div>
    </>
  );
}
