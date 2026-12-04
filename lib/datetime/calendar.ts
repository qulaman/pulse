/**
 * The calendar and the clock this app draws itself. The browser's own date and time
 * pickers are the last piece of system furniture in a field: they bring their own
 * layout, their own language and their own sense of what a week starts with, none of
 * which is ours. Everything here is the Aqtobe wall clock — the only clock the product
 * shows (CLAUDE.md §6) — and needs no date library, because +05:00 holds all year.
 */
import { AQTOBE_OFFSET, aqtobeWall } from "@/lib/ai/time";

const DAY_MS = 86_400_000;

const pad = (n: number) => String(n).padStart(2, "0");

/** A day on the Aqtobe wall clock: "2026-09-17". */
export type Ymd = string;
/** A time on the Aqtobe wall clock: "18:00". */
export type Hm = string;

/** Nominative for the month header, genitive for a date read out loud. */
export const MONTHS_RU = [
  "январь", "февраль", "март", "апрель", "май", "июнь",
  "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь",
] as const;

export const MONTHS_RU_OF = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
] as const;

/** Three letters of a date read out short — «12 мая», «3 ноя»: a compact cell, no dots. */
export const MONTHS_SHORT_RU = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"] as const;

/** The dictionary abbreviations of a date, as `Intl` writes `month: "short"`: «22 окт.», «1 мая». */
export const MONTHS_ABBR_RU = ["янв.", "февр.", "мар.", "апр.", "мая", "июн.", "июл.", "авг.", "сент.", "окт.", "нояб.", "дек."] as const;

/** The week starts on Monday here — a Sunday-first grid reads as somebody else's calendar. */
export const WEEKDAYS_SHORT_RU = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"] as const;

/** The same names by ISO weekday, 1 — «пн» … 7 — «вс»; index 0 is "". */
export const ISO_WEEKDAYS_SHORT_RU = ["", ...WEEKDAYS_SHORT_RU] as const;

export type YmdParts = { year: number; month: number; day: number };
export type Month = { year: number; month: number };

export function ymdOf(year: number, month: number, day: number): Ymd {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** The wall-clock day of an instant: the Aqtobe date it happened on. */
export function ymdAt(at: Date): Ymd {
  const w = aqtobeWall(at);
  return ymdOf(w.getUTCFullYear(), w.getUTCMonth() + 1, w.getUTCDate());
}

/** The wall-clock time of an instant: «14:05» in Aqtobe. */
export function hmAt(at: Date): Hm {
  const w = aqtobeWall(at);
  return `${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}`;
}

export function todayYmd(now: Date = new Date()): Ymd {
  return ymdAt(now);
}

export function nowHm(now: Date = new Date()): Hm {
  return hmAt(now);
}

/** Parses a day, and refuses one that does not exist — "2026-02-31" is not a date. */
export function parseYmd(value: string | null | undefined): YmdParts | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function parseHm(value: string | null | undefined): { hours: number; minutes: number } | null {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return null;
  const [hours, minutes] = value.split(":").map(Number);
  if (hours > 23 || minutes > 59) return null;
  return { hours, minutes };
}

/** Minutes since midnight of an «HH:MM»: "09:05" is 545; 0 when it is not one. */
export function minutesOfHm(hm: Hm): number {
  const parts = parseHm(hm);
  return parts ? parts.hours * 60 + parts.minutes : 0;
}

/** «09:05» of 9 hours and 5 minutes. */
export function hmFrom(hours: number, minutes: number): Hm {
  return `${pad(hours)}:${pad(minutes)}`;
}

/** @deprecated use `hmFrom` — three `hmOf` meant three different things */
export const hmOf = hmFrom;

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function monthOf(ymd: Ymd | null, now: Date = new Date()): Month {
  const parts = parseYmd(ymd);
  if (parts) return { year: parts.year, month: parts.month };
  const today = parseYmd(todayYmd(now))!;
  return { year: today.year, month: today.month };
}

export function addMonths({ year, month }: Month, delta: number): Month {
  const zero = year * 12 + (month - 1) + delta;
  return { year: Math.floor(zero / 12), month: (zero % 12) + 1 };
}

export function monthTitleRu({ year, month }: Month): string {
  return `${MONTHS_RU[month - 1]} ${year}`;
}

/**
 * Six rows of seven, Monday first, with empty cells where the month has not started or
 * has already ended. Six rows always: a grid that changes height makes the sheet jump
 * under the thumb between one month and the next.
 */
export function monthMatrix({ year, month }: Month): (Ymd | null)[][] {
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // 0 = Monday
  const total = daysInMonth(year, month);
  const cells: (Ymd | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let day = 1; day <= total; day++) cells.push(ymdOf(year, month, day));
  while (cells.length < 42) cells.push(null);
  return [0, 1, 2, 3, 4, 5].map((row) => cells.slice(row * 7, row * 7 + 7));
}

/**
 * The weeks a month touches, Monday first: 4 (a February that starts on a Monday), 5 or 6.
 * /calendar's grid draws exactly these, and its skeleton is as tall as they are.
 */
export function weeksInMonth(month: Month): number {
  return monthMatrix(month).filter((row) => row.some(Boolean)).length;
}

/** Days are plain strings in this shape, so string order is date order. */
export function compareYmd(a: Ymd, b: Ymd): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isWithin(ymd: Ymd, min?: Ymd | null, max?: Ymd | null): boolean {
  if (min && compareYmd(ymd, min) < 0) return false;
  if (max && compareYmd(ymd, max) > 0) return false;
  return true;
}

/** Days between two days on the wall clock — b minus a, so tomorrow is +1. */
export function daysBetween(a: Ymd, b: Ymd): number {
  const from = parseYmd(a);
  const to = parseYmd(b);
  if (!from || !to) return 0;
  const ms = Date.UTC(to.year, to.month - 1, to.day) - Date.UTC(from.year, from.month - 1, from.day);
  return Math.round(ms / DAY_MS);
}

/** Days from one to the other with both ends counted: the same day is 1, a Monday–Sunday week is 7. */
export function daysInclusive(from: Ymd, to: Ymd): number {
  return daysBetween(from, to) + 1;
}

/** A day moved by whole days: tomorrow is `addDays(today, 1)`. */
export function addDays(ymd: Ymd, days: number): Ymd {
  const parts = parseYmd(ymd);
  if (!parts) return ymd;
  const moved = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return ymdOf(moved.getUTCFullYear(), moved.getUTCMonth() + 1, moved.getUTCDate());
}

/** Monday 0 … Sunday 6. */
export function weekdayOf(ymd: Ymd): number {
  const parts = parseYmd(ymd);
  if (!parts) return 0;
  return (new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay() + 6) % 7;
}

/** ISO weekday of a day, as `settings.workdays` counts: 1 — Monday … 7 — Sunday; 0 — not a day. */
export function isoWeekday(ymd: Ymd): number {
  return parseYmd(ymd) ? weekdayOf(ymd) + 1 : 0;
}

/** The Monday of a day's week. */
export function mondayOf(ymd: Ymd): Ymd {
  return addDays(ymd, -weekdayOf(ymd));
}

/** What a person would say: «сегодня», «завтра», «чт, 17 сентября», year only when it differs. */
export function humanYmd(ymd: Ymd, now: Date = new Date()): string {
  const parts = parseYmd(ymd);
  if (!parts) return "";
  const today = todayYmd(now);
  const diff = daysBetween(today, ymd);
  if (diff === 0) return "сегодня";
  if (diff === 1) return "завтра";
  if (diff === -1) return "вчера";
  const weekday = WEEKDAYS_SHORT_RU[(new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay() + 6) % 7];
  const date = `${parts.day} ${MONTHS_RU_OF[parts.month - 1]}`;
  const thisYear = parseYmd(today)!.year;
  return parts.year === thisYear ? `${weekday}, ${date}` : `${weekday}, ${date} ${parts.year}`;
}

/** Half the width, same meaning: «сегодня», «завтра», otherwise «21.09» («21.09.27»). */
export function compactYmd(ymd: Ymd, now: Date = new Date()): string {
  const parts = parseYmd(ymd);
  if (!parts) return "";
  const diff = daysBetween(todayYmd(now), ymd);
  if (diff === 0) return "сегодня";
  if (diff === 1) return "завтра";
  const day = `${pad(parts.day)}.${pad(parts.month)}`;
  const thisYear = parseYmd(todayYmd(now))!.year;
  return parts.year === thisYear ? day : `${day}.${String(parts.year).slice(2)}`;
}

const YMD_LINE = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** «вторник, 28 октября» of a day, lower case, no year — null when it is not a day. The instant's is lib/ai/time's `dateLineRu`. */
export function ymdLineRu(ymd: Ymd): string | null {
  const parts = parseYmd(ymd);
  return parts ? YMD_LINE.format(new Date(Date.UTC(parts.year, parts.month - 1, parts.day))) : null;
}

/** The pair the rest of the app speaks in: an instant with the offset written out. */
export function ymdHmToAqtobeIso(ymd: Ymd | null, hm: Hm | null): string | null {
  if (!parseYmd(ymd) || !parseHm(hm)) return null;
  return `${ymd}T${hm}:00${AQTOBE_OFFSET}`;
}

export function aqtobeIsoToYmdHm(iso: string | null): { ymd: Ymd; hm: Hm } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return { ymd: ymdAt(date), hm: hmAt(date) };
}
