import { lineWidth, textLines } from "./boardText";
import { tvTime } from "./clock";
import type { TvCalendar, TvCalendarEvent } from "./queries";

/**
 * The «Календарь» scene (D-96, D-98, D-185) as pure functions: how the week lies in its seven columns, how the
 * month lies in its grid and which event is running. Checked by a test, not by eye on the TV.
 *
 * Негатива в календаре нет по определению (D-45); гостю названий и мест не отдают уже из
 * БД (D-33) — здесь пустое название становится «Мероприятие».
 */

const AQTOBE_OFFSET_MS = 5 * 3_600_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** Мероприятие без конца считается часовым: иначе «идёт» не погасло бы никогда. */
const DEFAULT_LENGTH_MS = 60 * 60_000;
/**
 * A month cell holds one event — its time by the day's number, its title in whole lines of the
 * wall's smallest readable size — and «+N» for the rest (D-185): seven columns leave a cell about
 * eight letters a line, a second event would never be read from across the room.
 */
export const PER_CELL = 1;
export type CalendarState = "past" | "now" | "next" | "later";

export type CalendarRow = {
  id: string;
  time: string;
  title: string;
  /** The place, if set. */
  place: string | null;
  /** «8 чел.», for «всех» — «все». */
  people: string | null;
  state: CalendarState;
  /** A birthday is a celebration: in gold on the wall. */
  birthday: boolean;
  /** The title came through (not for a guest, and then `title` is «Мероприятие»). */
  named: boolean;
};

const dayMonthFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Aqtobe", day: "numeric", month: "long" });
const monthFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Aqtobe", month: "long" });

/** Номер суток по Актобе — фиксированный +05:00 без летнего времени. */
function dayIndex(date: Date): number {
  return Math.floor((date.getTime() + AQTOBE_OFFSET_MS) / DAY_MS);
}

/** Полдень суток с этим номером — безопасная точка для форматирования даты. */
function noonOf(index: number): Date {
  return new Date(index * DAY_MS - AQTOBE_OFFSET_MS + 12 * HOUR_MS);
}

/** 0 — воскресенье … 6 — суббота, по календарю Актобе. */
function weekdayOf(index: number): number {
  return new Date(index * DAY_MS).getUTCDay();
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function startOf(event: TvCalendarEvent): number {
  return new Date(event.starts_at).getTime();
}

function endOf(event: TvCalendarEvent): number {
  const start = startOf(event);
  const end = event.ends_at ? new Date(event.ends_at).getTime() : Number.NaN;
  return Number.isFinite(end) && end > start ? end : start + DEFAULT_LENGTH_MS;
}

function titleOf(event: TvCalendarEvent): string {
  return event.title?.trim() || "Мероприятие";
}

function peopleOf(event: TvCalendarEvent): string | null {
  if (event.everyone) return "все";
  return event.people > 0 ? `${event.people} чел.` : null;
}

/** «День рождения Асель», «ДР Марата»: a celebration, not a meeting. */
export function isBirthday(title: string | null | undefined): boolean {
  if (!title) return false;
  return /(^|[\s«"(])(день|дня|днём|днем|дню)\s+рождени/iu.test(title) || /^\s*др(\s|$|[.,:!])/iu.test(title);
}

/**
 * A month cell holds about ten letters a line: «День рождения Асель» would lose the name, so a
 * birthday there is «ДР Асель» (in gold, as everywhere on the wall).
 */
export function cellTitle(row: Pick<CalendarRow, "title" | "birthday" | "named">): string {
  // a guest's month: «Мероприятие» in every cell says nothing the time does not
  if (!row.named) return "";
  if (!row.birthday) return row.title;
  const name = row.title.replace(/^\s*(с\s+)?(день|дня|днём|днем|дню)\s+рождения\s*/iu, "").replace(/^\s*др\s*/iu, "").trim();
  return name ? `ДР ${name}` : row.title;
}

/*
 * Soft hyphens for the month's cells. A cell is eight letters wide at the wall's smallest readable size
 * (D-185): «Корпоратив» or «Планёрка» break in any case, and a break at a syllable with a hyphen reads,
 * a break at any letter («Планёрк|а») does not. The browser's own `hyphens: auto` needs a Russian dictionary
 * a television may not have, so the breaks are put in the text: Khristov's rules — after й/ъ/ь, between
 * vowels, between consonants — and never one letter alone at either end of a word.
 */
const VOWEL = "[аеёиоуыэюя]";
const CONSONANT = "[бвгджзклмнпрстфхцчшщ]";
const LETTER = "[а-яё]";
const SIGN = "[йъь]";
const SYLLABLE_BREAKS = [
  `(${SIGN})(?=${LETTER}${LETTER})`,
  `(${VOWEL})(?=${VOWEL}${LETTER})`,
  `(${VOWEL}${CONSONANT})(?=${CONSONANT}${VOWEL})`,
  `(${CONSONANT}${VOWEL})(?=${CONSONANT}${VOWEL})`,
  `(${VOWEL}${CONSONANT})(?=${CONSONANT}${CONSONANT}${VOWEL})`,
  `(${VOWEL}${CONSONANT}${CONSONANT})(?=${CONSONANT}${CONSONANT}${VOWEL})`,
].map((rule) => new RegExp(rule, "giu"));
const SHY = "­";

/** «Корпоратив» → «Кор·по·ра·тив» with soft hyphens: the browser breaks a long word there, with a hyphen. */
export function softHyphens(text: string): string {
  return text.replace(/[а-яё]{4,}/giu, (word) => {
    let marked = word;
    for (const rule of SYLLABLE_BREAKS) marked = marked.replace(rule, `$1${SHY}`);
    const parts = marked.split(SHY);
    // two letters at least on each side of a break
    while (parts.length > 1 && parts[0].length < 2) parts.splice(0, 2, parts[0] + parts[1]);
    while (parts.length > 1 && parts[parts.length - 1].length < 2) parts.splice(-2, 2, parts[parts.length - 2] + parts[parts.length - 1]);
    return parts.join(SHY);
  });
}

function sorted(calendar: TvCalendar | null | undefined): TvCalendarEvent[] {
  return [...(calendar?.events ?? [])].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

/**
 * One event is lit: the one running now, otherwise the nearest ahead. Worked out over the whole
 * calendar at once, so the table, «Дальше» and the month do not disagree.
 */
function statesOf(events: readonly TvCalendarEvent[], now: Date): Map<string, CalendarState> {
  const at = now.getTime();
  const running = events.filter((e) => startOf(e) <= at && at < endOf(e));
  const next = running.length === 0 ? (events.find((e) => startOf(e) > at) ?? null) : null;
  const states = new Map<string, CalendarState>();
  for (const event of events) {
    states.set(
      event.id,
      running.includes(event) ? "now" : event === next ? "next" : endOf(event) <= at ? "past" : "later",
    );
  }
  return states;
}

function rowOf(event: TvCalendarEvent, state: CalendarState): CalendarRow {
  return {
    id: event.id,
    time: tvTime(new Date(event.starts_at)),
    title: titleOf(event),
    place: event.location?.trim() || null,
    people: peopleOf(event),
    state,
    birthday: isBirthday(event.title),
    named: Boolean(event.title?.trim()),
  };
}

/* -------------------------------------------------------------------------- */
/* The week as a calendar: seven columns from Monday                          */
/* -------------------------------------------------------------------------- */

/** The week's query: this week and the next, so a weekend with nothing left can show the week ahead. */
export const WEEK_FETCH_DAYS = 14;
/** A day's column holds three meetings at most; the rest are «ещё N». */
export const WEEK_CARDS = 3;
/** A title takes four lines at most: a longer one is not read in passing. */
export const WEEK_TITLE_LINES = 4;

/*
 * The week's measures on a 16:9 wall, vh (the scene box of `tv-type.css` and the column of `TvCalendar`): the grid's
 * width less the gaps between its seven columns; a column's padding left and right; the room under a column's date
 * for its meetings; the gap between two meetings; the air the «now» plate adds round its meeting.
 */
const WEEK_WIDTH = 154.6;
const WEEK_COLUMN_PAD = 3.2;
const WEEK_BODY = 53;
const WEEK_GAP = 1.6;
const WEEK_NOW_PAD = 1.6;
const WEEK_LH = 5.28;
const WEEK_SIZE = 4.4;

export type WeekRow = CalendarRow & {
  /** When the running one ends («17:25»): it stands as «16:00 – 17:25» on the wall's «now» plate. Null for the rest. */
  until: string | null;
  /** The title as the column shows it: a word wider than the column carries soft hyphens, the rest wrap whole. */
  shown: string;
  /** Whole lines the title takes in its column. */
  lines: number;
};

export type WeekDay = {
  key: string;
  /** «Пн». */
  weekday: string;
  day: number;
  today: boolean;
  past: boolean;
  weekend: boolean;
  rows: WeekRow[];
  /** Meetings of the day that are not on the wall. */
  more: number;
  /** The column's share of the width: today is the widest, a day with nothing the narrowest. */
  weight: number;
};

export type WeekGrid = {
  /** «30 ноября – 6 декабря», «7–13 декабря». */
  range: string;
  /** The week ahead is on the wall: this one is over. */
  next: boolean;
  days: WeekDay[];
  /** Nothing ahead in the week: «встреч нет», or «дальше встреч нет» when past ones stand dimmed. Null when something is. */
  note: string | null;
};

/** Monday of the week `now` is in — the day's number. */
export function weekStart(now: Date): number {
  const today = dayIndex(now);
  return today - ((weekdayOf(today) + 6) % 7);
}

/** The same Monday as `YYYY-MM-DD` — for `tv_calendar(p_from)`. */
export function weekFrom(now: Date): string {
  const { year, month, day } = partsOf(weekStart(now));
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function rangeOf(start: number): string {
  const first = partsOf(start);
  const last = partsOf(start + 6);
  const end = dayMonthFmt.format(noonOf(start + 6));
  return first.month === last.month ? `${first.day}–${end}` : `${dayMonthFmt.format(noonOf(start))} – ${end}`;
}

/** A title for a column `width` vh wide: only a word wider than the column is broken, at its syllables. */
function weekTitle(title: string, width: number, bold: boolean): Pick<WeekRow, "shown" | "lines"> {
  const face = bold ? "point" : "leaf";
  const shown = title
    .split(" ")
    .map((word) => (lineWidth(word, WEEK_SIZE, face) > width ? softHyphens(word) : word))
    .join(" ");
  return { shown, lines: textLines(title, width, WEEK_SIZE, WEEK_TITLE_LINES, face).lines };
}

/** The height of a column's meetings, vh: the hour and the title's lines each, the gaps, the «now» plate, «ещё N». */
function weekHeight(rows: readonly WeekRow[], more: number): number {
  const lines = rows.reduce((sum, row) => sum + 1 + row.lines, 0) + (more > 0 ? 1 : 0);
  const gaps = Math.max(0, rows.length - 1) + (more > 0 ? 1 : 0);
  return lines * WEEK_LH + gaps * WEEK_GAP + (rows.some((row) => row.state === "now") ? WEEK_NOW_PAD : 0);
}

/**
 * The week as a calendar: seven columns from Monday, each a day with its date and its meetings in the order of
 * the clock. Today leads with what is still ahead (the morning's meeting gives way into «ещё N»), the days gone
 * stand dimmed. A meeting is on the wall whole — its hour and its whole title — or in «ещё N»: a column takes as
 * many as fit under its date, three at most. On a weekend with nothing left the wall turns the page: the week
 * ahead, when it has anything.
 */
export function weekGrid(calendar: TvCalendar | null | undefined, now: Date): WeekGrid {
  const events = sorted(calendar);
  const states = statesOf(events, now);
  const today = dayIndex(now);
  const monday = weekStart(now);
  const inWeek = (start: number) => events.filter((e) => {
    const index = dayIndex(new Date(e.starts_at));
    return index >= start && index < start + 7;
  });
  const left = inWeek(monday).some((e) => states.get(e.id) !== "past");
  const next = today >= monday + 5 && !left && inWeek(monday + 7).length > 0;
  const start = next ? monday + 7 : monday;

  const columns = Array.from({ length: 7 }, (_, d) => {
    const index = start + d;
    const day = events.filter((e) => dayIndex(new Date(e.starts_at)) === index);
    const order = index === today ? [...day.filter((e) => states.get(e.id) !== "past"), ...day.filter((e) => states.get(e.id) === "past")] : day;
    const weight = index === today ? (order.length > 0 ? 1.5 : 1) : order.length > 0 ? (index < today ? 0.85 : 1) : 0.5;
    return { d, index, order, weight };
  });
  const unit = WEEK_WIDTH / columns.reduce((sum, column) => sum + column.weight, 0);

  const days = columns.map(({ d, index, order, weight }): WeekDay => {
    const width = unit * weight - WEEK_COLUMN_PAD;
    const rowOfEvent = (event: TvCalendarEvent): WeekRow => {
      const state = states.get(event.id) ?? "later";
      const row = rowOf(event, state);
      return { ...row, until: state === "now" ? tvTime(new Date(endOf(event))) : null, ...weekTitle(row.title, width, state === "now" || row.birthday) };
    };
    // as many as fit whole under the date: the last one gives way into «ещё N» until they do
    let rows: WeekRow[] = [];
    for (let count = Math.min(order.length, WEEK_CARDS); count >= 1; count -= 1) {
      rows = order.slice(0, count).sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map(rowOfEvent);
      if (weekHeight(rows, order.length - count) <= WEEK_BODY) break;
    }
    return {
      key: String(index),
      weekday: WEEKDAYS[d],
      day: partsOf(index).day,
      today: index === today,
      past: index < today,
      weekend: d >= 5,
      rows,
      more: order.length - rows.length,
      weight,
    };
  });

  const shownWeek = inWeek(start);
  const ahead = shownWeek.some((e) => states.get(e.id) !== "past");
  return { range: rangeOf(start), next, days, note: ahead ? null : shownWeek.length > 0 ? "дальше встреч нет" : "встреч нет" };
}

/** The week on the wall has nothing ahead — in the round its turn gives way to «Сегодня», as an empty month does. */
export function weekEmptyAhead(calendar: TvCalendar | null | undefined, now: Date): boolean {
  return weekGrid(calendar, now).note !== null;
}

/* -------------------------------------------------------------------------- */
/* The month as a grid (D-98, D-185)                                          */
/* -------------------------------------------------------------------------- */

export type MonthCell = {
  key: string;
  day: number;
  /**
   * Another month's day in the edge weeks: its number stands dimmed and its meetings show, so an edge week is
   * a whole row — not a lone «1» above the grid or a lone «30» under it.
   */
  inMonth: boolean;
  /** The short month by the next month's first day («дек.»): the row reads on past the month's end. */
  mark: string | null;
  today: boolean;
  past: boolean;
  weekend: boolean;
  rows: CalendarRow[];
  more: number;
};

export type MonthWeek = {
  key: string;
  /** All of the month's days in this week are past: the row folds down to the dates. */
  past: boolean;
  days: MonthCell[];
};

export type MonthGrid = {
  /** «Ноябрь». */
  month: string;
  year: number;
  weekdays: string[];
  weeks: MonthWeek[];
  /**
   * Nothing ahead on the grid: «встреч нет» — or «дальше встреч нет» when past ones still stand dimmed on it
   * (an empty month says so in words, not as a blank grid). Null when something is ahead.
   */
  note: string | null;
};

export const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"] as const;
/** Сетка месяца всегда запрашивается на шесть недель: больше их не бывает. */
export const MONTH_DAYS = 42;

function partsOf(index: number): { year: number; month: number; day: number } {
  const date = new Date(index * DAY_MS); // midnight-aligned in Aqtobe: read in UTC
  return { year: date.getUTCFullYear(), month: date.getUTCMonth(), day: date.getUTCDate() };
}

function indexOfDate(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month, day) / DAY_MS);
}

/** Понедельник недели, в которую попало первое число текущего месяца, — номер суток. */
export function monthGridStart(now: Date): number {
  const { year, month } = partsOf(dayIndex(now));
  const first = indexOfDate(year, month, 1);
  return first - ((weekdayOf(first) + 6) % 7);
}

/** Тот же понедельник строкой `YYYY-MM-DD` — для `tv_calendar(p_from)`. */
export function monthGridFrom(now: Date): string {
  const { year, month, day } = partsOf(monthGridStart(now));
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** A month cell's text width on a 16:9 wall, vh: a seventh of the grid minus the cell's padding, less a hyphen's slack. */
const CELL_TEXT = 19.4;

/**
 * How many lines of `tv-small` the busiest cell of a week wants: the date and the time, the first event's title,
 * «+N» for the rest (at least two: a week with nothing still keeps a line under its dates). The weeks ahead share
 * the month's height in these proportions; the next month's days in the last week count as well — they show.
 */
export function weekLines(week: MonthWeek): number {
  let most = 2;
  for (const cell of week.days) {
    const first = cell.rows[0];
    if (!first) continue;
    const title = cellTitle(first);
    const lines = title ? Math.min(3, titleLines(title)) : 0;
    most = Math.max(most, 1 + lines + (cell.rows.length + cell.more > 1 ? 1 : 0));
  }
  return most;
}

/** Lines of `tv-small` a month cell's title takes, broken at its syllables (`softHyphens`). */
export function titleLines(title: string): number {
  return Math.ceil(lineWidth(title, 4.4, "leaf") / CELL_TEXT);
}

/**
 * The month grid's rows, vh, on the wall's scene box (100 vh less the band, the margins and the head — D-185): the
 * weekdays' line, a folded line per past week, the weeks ahead sharing the rest. Each week ahead gets the lines its
 * busiest cell wants when they all fit, and the rest of the room in the same proportions; when they do not, the
 * proportions alone.
 */
const MONTH_HEIGHT = 72.7;
const SMALL_LH = 5.28;
const MONTH_GAP = 0.4;
/** The cell's padding (0.4 vh top and bottom) and a hair for rounding: a title's lines are counted whole. */
const CELL_PAD = 1;
/**
 * A past week folds to one line of its dates — a whole line of `tv-small` and air above and below it, so the folded
 * rows read as a quiet strip of dates, never as digits pressed against each other.
 */
export const FOLDED_WEEK = 6;

export type MonthLayout = {
  /** `grid-template-rows` of the month: the weekdays' line, then a track per week. */
  rows: string;
  /** Whole lines of `tv-small` a cell of each week holds, its date line included (a folded week — one). */
  lines: number[];
};

/**
 * The month's rows and how many lines each week's cells get. The heights follow the browser's sharing of `fr`
 * tracks with minimums: a week that wants less than its share keeps its minimum, the rest share what is left.
 */
export function monthLayout(grid: Pick<MonthGrid, "weeks">): MonthLayout {
  const past = grid.weeks.filter((week) => week.past).length;
  const room = MONTH_HEIGHT - SMALL_LH - past * FOLDED_WEEK - grid.weeks.length * MONTH_GAP;
  const want = grid.weeks.map((week) => (week.past ? 0 : weekLines(week)));
  const need = want.map((lines) => Math.round((lines * SMALL_LH + CELL_PAD) * 10) / 10);
  const fits = need.reduce((sum, value) => sum + value, 0) <= room;
  const tracks = grid.weeks.map((week, i) => (week.past ? `${FOLDED_WEEK}vh` : `minmax(${fits ? `${need[i]}vh` : "0"}, ${want[i]}fr)`));

  // the heights: flexible tracks share the room by `fr`; one whose share is under its minimum is frozen at it
  const heights = grid.weeks.map((week): number => (week.past ? FOLDED_WEEK : 0));
  let open = grid.weeks.map((week, i) => i).filter((i) => !grid.weeks[i].past);
  let left = room;
  for (let changed = true; changed && open.length > 0; ) {
    changed = false;
    const unit = left / open.reduce((sum, i) => sum + want[i], 0);
    for (const i of open) {
      const min = fits ? need[i] : 0;
      if (want[i] * unit < min) {
        heights[i] = min;
        left -= min;
        open = open.filter((j) => j !== i);
        changed = true;
        break;
      }
    }
    if (!changed) for (const i of open) heights[i] = want[i] * unit;
  }
  const lines = heights.map((height, i) => (grid.weeks[i].past ? 1 : Math.max(1, Math.floor((height - CELL_PAD + 0.2) / SMALL_LH))));
  return { rows: ["auto", ...tracks].join(" "), lines };
}

export function monthRows(grid: Pick<MonthGrid, "weeks">): string {
  return monthLayout(grid).rows;
}

/**
 * The title a month cell shows: whole, or not at all — a title cut at the cell's bottom («Совет директо-») reads as
 * a fault from across the room; the time on the date line and «+N» still say the day is busy (D-185: what does not
 * fit goes whole). `lines` — the cell's whole lines, the date line included.
 */
export function cellShownTitle(cell: MonthCell, lines: number): string {
  const first = cell.rows[0];
  if (!first) return "";
  const title = cellTitle(first);
  if (!title) return "";
  const room = lines - 1 - (cell.rows.length + cell.more > 1 ? 1 : 0);
  return titleLines(title) <= room ? title : "";
}

const shortMonthFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Aqtobe", month: "short" });

/** This month's weeks from Monday; the neighbouring months' days in the edge weeks are dimmed, with their meetings. */
export function monthGrid(calendar: TvCalendar | null | undefined, now: Date): MonthGrid {
  const events = sorted(calendar);
  const states = statesOf(events, now);
  const today = dayIndex(now);
  const { year, month } = partsOf(today);
  const start = monthGridStart(now);
  const lastIndex = indexOfDate(year, month + 1, 0);
  const weeksCount = Math.ceil((lastIndex - start + 1) / 7);

  const weeks: MonthWeek[] = [];
  for (let w = 0; w < weeksCount; w += 1) {
    const days: MonthCell[] = [];
    for (let d = 0; d < 7; d += 1) {
      const index = start + w * 7 + d;
      const parts = partsOf(index);
      const inMonth = parts.month === month;
      const day = events.filter((e) => dayIndex(new Date(e.starts_at)) === index);
      // today's cell leads with what is still ahead: the morning's meeting gives way, into «+N»
      const all = index === today ? [...day.filter((e) => states.get(e.id) !== "past"), ...day.filter((e) => states.get(e.id) === "past")] : day;
      const rows = all.slice(0, PER_CELL).map((event) => rowOf(event, states.get(event.id) ?? "later"));
      days.push({
        key: String(index),
        day: parts.day,
        inMonth,
        mark: !inMonth && parts.day === 1 ? shortMonthFmt.format(noonOf(index)).replace(/\.$/, "") : null,
        today: index === today,
        past: index < today,
        weekend: d >= 5,
        rows,
        more: all.length - rows.length,
      });
    }
    weeks.push({ key: String(start + w * 7), past: days.every((cell) => !cell.inMonth || cell.past), days });
  }

  const last = start + weeksCount * 7;
  const onGrid = events.filter((e) => {
    const index = dayIndex(new Date(e.starts_at));
    return index >= start && index < last;
  });
  const ahead = onGrid.some((e) => states.get(e.id) !== "past");
  const note = ahead ? null : onGrid.length > 0 ? "дальше встреч нет" : "встреч нет";
  return { month: capital(monthFmt.format(noonOf(today))), year, weekdays: [...WEEKDAYS], weeks, note };
}

/** The month on the wall has nothing ahead — in the round its turn gives way to «Сегодня», as an empty week does. */
export function monthEmptyAhead(calendar: TvCalendar | null | undefined, now: Date): boolean {
  return monthGrid(calendar, now).note !== null;
}
