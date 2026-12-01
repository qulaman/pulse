"use client";

import { useMemo, type CSSProperties } from "react";

import { cellShownTitle, monthGrid, monthLayout, softHyphens, weekGrid, type MonthCell, type MonthWeek, type WeekDay, type WeekRow } from "@/lib/tv/calendar";
import type { TvCalendar as TvCalendarData } from "@/lib/tv/queries";
import type { CalendarView } from "@/lib/tv/state";

import { TvSceneHead } from "./TvSceneHead";

/**
 * The «Календарь» scene (D-96, D-98, D-185). Two views, switched from the remote:
 *  - «Неделя»: the week as a calendar — seven columns from Monday, each a day with its date on top and its
 *    meetings under it in the order of the clock: the hour, then the title. Today's column is the widest and
 *    framed in the live colour; the running meeting stands on the wall's one «now» plate (`.tv-now`) with its
 *    hours «13:30 – 14:30»; the days gone and today's finished meetings are dimmed; a day with nothing is a
 *    narrow column with its date alone. A column holds three meetings, a fuller day two and «ещё N». On a
 *    weekend with nothing left the week ahead is on the wall and the head says so;
 *  - «Месяц»: this month's weeks from Monday, today framed in the live colour, one event in a cell and «+N»;
 *    past weeks fold down to one line of their dates; the edge weeks are whole rows — the neighbouring months'
 *    days stand dimmed in them, the next month's with their meetings; nothing ahead — the head says «встреч нет».
 * Every word is at least `tv-small` (D-185). What does not fit is left out whole (the line goes entirely, it is
 * not clipped), the font does not shrink. Birthdays in gold. A guest gets no titles or places — the DB does not
 * send them (D-33).
 */
export function TvCalendar({ calendar, now, view }: { calendar: TvCalendarData | null; now: Date; view: CalendarView }) {
  // the calendar moves by the minute: the «now» mark and the notes are drawn from it, and a
  // minute is also what the server and the browser agree on at hydration
  const minute = now.getTime() - (now.getTime() % 60_000);
  return view === "month" ? <MonthView calendar={calendar} minute={minute} /> : <WeekView calendar={calendar} minute={minute} />;
}

/** Gold for a birthday — a celebration (D-185 colour roles); the rest is white or muted. */
const GOLD = "var(--tv-points)";
const INK = "var(--tv-text)";
const PAST_OPACITY = 0.42;

/* -------------------------------------------------------------------------- */
/* Week: seven columns from Monday                                            */
/* -------------------------------------------------------------------------- */

function WeekView({ calendar, minute }: { calendar: TvCalendarData | null; minute: number }) {
  const grid = useMemo(() => weekGrid(calendar, new Date(minute)), [calendar, minute]);
  const columns = useMemo(() => grid.days.map((day) => `minmax(0, ${day.weight}fr)`).join(" "), [grid]);
  const sub = [grid.next ? "следующая неделя" : null, grid.range, grid.note].filter(Boolean).join(" · ");

  return (
    <div className="tv-box" data-testid="tv-calendar" data-view="week">
      <TvSceneHead title="Календарь" sub={sub} />
      <div className="grid min-h-0 flex-1 gap-x-[1.2vh] pb-[1vh]" style={{ gridTemplateColumns: columns }} data-testid="tv-week-grid">
        {grid.days.map((day, i) => (
          <WeekColumn key={day.key} day={day} step={Math.min(i, 5)} />
        ))}
      </div>
    </div>
  );
}

/**
 * A day of the week: the weekday over the date, then the day's meetings. Today is the wall's «today» (`.tv-today`:
 * the raised plane in the accent's frame — a frame, not a fill, as in the month); a day off or a day with nothing
 * lies on a fainter plane. The columns come in one after another when the scene opens (`step`).
 */
function WeekColumn({ day, step }: { day: WeekDay; step: number }) {
  const quiet = day.weekend || day.rows.length === 0;
  return (
    // the entrance fades the wrapper in; the column's own dimming (a day gone) is on the plane inside it
    <div className="tv-in flex min-h-0 min-w-0" style={{ "--tv-i": step } as CSSProperties}>
      <div
        className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-[1.6vh] pb-[1.6vh] pt-[1.2vh] ${day.today ? "tv-today" : ""}`}
        style={{
          background: day.today ? undefined : quiet ? "var(--tv-plane-quiet)" : "var(--tv-plane)",
          borderRadius: "var(--tv-radius)",
          opacity: day.past ? PAST_OPACITY : 1,
        }}
        data-today={day.today || undefined}
        data-past={day.past || undefined}
      >
        <p className={`tv-small whitespace-nowrap ${day.today ? "font-semibold" : "text-muted"}`} style={day.today ? { color: INK } : undefined}>
          {day.weekday}
        </p>
        <p className="tv-lead tv-num" style={{ color: day.today ? "var(--tv-live)" : INK }}>
          {day.day}
        </p>
        <div className="mt-[1.6vh] flex min-h-0 flex-1 flex-col gap-[1.6vh]">
          {day.rows.map((row) => (
            <WeekMeeting key={row.id} row={row} />
          ))}
          {day.more > 0 ? <p className="tv-small tv-num font-semibold text-muted">ещё {day.more}</p> : null}
        </div>
      </div>
    </div>
  );
}

/** A meeting in its day's column: the hour, then the title in whole lines; the running one on the «now» plate with its end. */
function WeekMeeting({ row }: { row: WeekRow }) {
  const now = row.state === "now";
  return (
    <div
      // the plate of «now» stops short of today's frame, the words keep the column's line
      className={now ? "tv-now -mx-[0.8vh] rounded-[var(--tv-radius-inner)] px-[0.8vh] py-[0.8vh]" : undefined}
      style={{ opacity: row.state === "past" ? PAST_OPACITY : 1 }}
      data-state={row.state}
    >
      <p className="tv-small tv-num whitespace-nowrap font-semibold" style={{ color: INK }}>
        {row.until ? `${row.time} – ${row.until}` : row.time}
      </p>
      <p
        className="tv-small"
        style={{
          // the lines `weekGrid` counted for this column: the title is whole in them
          maxHeight: `${row.lines}lh`,
          overflow: "hidden",
          overflowWrap: "anywhere",
          // breaks at the soft hyphens `weekGrid` put into a word wider than the column; never the browser's guess
          hyphens: "manual",
          color: row.birthday ? GOLD : INK,
          fontWeight: now || row.birthday ? 600 : 400,
        }}
      >
        {row.shown}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Месяц сеткой                                                               */
/* -------------------------------------------------------------------------- */

/** The line of `tv-small` (4.4 vh × 1.2): a cell's title is cut at whole lines of it. */
const SMALL_LINE = "5.28vh";

function MonthView({ calendar, minute }: { calendar: TvCalendarData | null; minute: number }) {
  const grid = useMemo(() => monthGrid(calendar, new Date(minute)), [calendar, minute]);
  // past weeks fold to their numbers; the weeks ahead share the rest by the lines their cells want, so a week
  // of long titles gets its lines and a quiet one gives them up
  const layout = useMemo(() => monthLayout(grid), [grid]);

  return (
    <div className="tv-box" data-testid="tv-calendar" data-view="month">
      <TvSceneHead title={grid.month} sub={grid.note ? `${grid.year} · ${grid.note}` : String(grid.year)} />
      <div className="tv-in grid min-h-0 flex-1 grid-cols-7 gap-[0.4vh]" style={{ gridTemplateRows: layout.rows, "--tv-i": 1 } as CSSProperties}>
        {grid.weekdays.map((day, i) => (
          <span key={day} className="tv-small px-[1.2vh] text-muted" style={{ opacity: i >= 5 ? 0.7 : 1 }}>
            {day}
          </span>
        ))}
        {grid.weeks.map((week, i) => week.days.map((cell) => <MonthDay key={cell.key} cell={cell} week={week} lines={layout.lines[i]} />))}
      </div>
    </div>
  );
}

/**
 * A day of the month: its number and the first event's time on the top line, the title — whole, when it fits the
 * lines the cell has left — «+N» on the last line for the rest. Today is framed in the live colour — a frame, not a
 * fill: the loudest thing on the month is the date, not a green block.
 */
function MonthDay({ cell, week, lines }: { cell: MonthCell; week: MonthWeek; lines: number }) {
  // a folded week shows no meetings
  const first = week.past ? null : (cell.rows[0] ?? null);
  const hidden = first ? cell.rows.length + cell.more - 1 : 0;
  const title = first ? softHyphens(cellShownTitle(cell, lines)) : "";
  // another month's day is quieter than the month's own: a fainter cell, its number in muted
  const background = !cell.inMonth || cell.weekend ? "var(--tv-plane-quiet)" : "var(--tv-plane)";
  return (
    <div
      // a folded week is one line of dates standing in the middle of its strip
      // today is the wall's «today» (`.tv-today`): its frame sits inside the cell, nothing moves when the day turns
      className={`flex min-h-0 min-w-0 flex-col overflow-hidden px-[1.2vh] ${week.past ? "justify-center" : "py-[0.4vh]"} ${cell.today ? "tv-today" : ""}`}
      style={{
        background: cell.today ? undefined : background,
        borderRadius: "var(--tv-radius-inner)",
        opacity: cell.past ? PAST_OPACITY : 1,
      }}
      data-today={cell.today || undefined}
      data-other={cell.inMonth ? undefined : true}
    >
      <div className="flex shrink-0 items-baseline gap-[1.2vh] whitespace-nowrap">
        <span
          className={`tv-small tv-num font-bold ${cell.inMonth ? "" : "text-muted"}`}
          style={{ color: cell.today ? "var(--tv-live)" : cell.inMonth ? INK : undefined, opacity: cell.weekend && !cell.today && cell.inMonth ? 0.75 : 1 }}
        >
          {cell.day}
          {cell.mark ? <span className="font-semibold"> {cell.mark}</span> : null}
        </span>
        {first && !cell.mark ? <span className="tv-small tv-num text-muted">{first.time}</span> : null}
      </div>
      {title ? (
        // the title takes the whole lines the cell has left — a short cell shows a line, a tall one two or three
        <div className="relative min-h-0 flex-1">
          <p
            className="tv-small absolute inset-x-0 top-0"
            style={{
              maxHeight: `round(down, 100%, ${SMALL_LINE})`,
              overflow: "hidden",
              overflowWrap: "anywhere",
              // breaks at the soft hyphens of `softHyphens`, with a hyphen drawn; never the browser's guess
              hyphens: "manual",
              color: first?.birthday ? GOLD : INK,
              fontWeight: first?.birthday ? 600 : 400,
            }}
            data-state={first?.state}
          >
            {title}
          </p>
        </div>
      ) : (
        <div className="flex-1" />
      )}
      {hidden > 0 ? <span className="tv-small tv-num shrink-0 font-semibold text-muted">+{hidden}</span> : null}
    </div>
  );
}
