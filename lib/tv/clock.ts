/**
 * Часы киоска. Asia/Aqtobe — фиксированный +05:00 без перехода на летнее время
 * (та же посылка, что в lib/ai/time.ts), поэтому арифметика тут своя и без библиотек.
 */

import { AQTOBE_OFFSET_MS } from "@/lib/ai/time";

const DAY_MS = 86_400_000;
/** Ночной перезапуск экрана — 04:00 по Актобе (docs/FRONTEND.md «Appliance-чеклист»). */
const RELOAD_HOUR_MS = 4 * 3_600_000;

/** Миллисекунды до ближайших 04:00 по Актобе. */
export function msUntilNightReload(now: Date = new Date()): number {
  const sinceMidnight = (now.getTime() + AQTOBE_OFFSET_MS) % DAY_MS;
  return sinceMidnight < RELOAD_HOUR_MS
    ? RELOAD_HOUR_MS - sinceMidnight
    : DAY_MS - sinceMidnight + RELOAD_HOUR_MS;
}

const weekdayFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Aqtobe", weekday: "short" });

/** «пн», «вт» — подпись столбца недельного графика. */
export function tvWeekday(date: Date): string {
  return weekdayFmt.format(date);
}

/** Часы, минуты и секунды по Актобе — для стрелок, без Intl на каждый кадр. */
export function aqtobeClock(date: Date): { h: number; m: number; s: number; ms: number } {
  const since = (date.getTime() + AQTOBE_OFFSET_MS) % DAY_MS;
  const h = Math.floor(since / 3_600_000);
  const m = Math.floor((since % 3_600_000) / 60_000);
  const s = Math.floor((since % 60_000) / 1000);
  return { h, m, s, ms: since % 1000 };
}
