"use client";

import { useState, useSyncExternalStore } from "react";

import { aqtobeClock } from "@/lib/tv/clock";

import s from "./tv.module.css";

/**
 * Часы со стрелками (D-96) — заставка «Часы» и подпись внизу стены, когда на пульте
 * выбраны стрелки. Время — Актобе, как у цифр.
 *
 * Стрелки крутит CSS: у каждой один оборот за свой цикл, фаза — отрицательной задержкой
 * от текущего времени. Ни одного ререндера в секунду, только compositor (перф-контракт
 * D-45). Раз в десять минут фаза пересчитывается заново (`key`), чтобы часы не уплывали за
 * месяцы без перезагрузки.
 *
 * A flat dial (D-185): a plane of the wall's own ladder with no rim, shadow or gradient; the hours as rounded
 * ticks (12, 3, 6 and 9 longer), the minutes as dots and the numerals 12 · 3 · 6 · 9 on the large dial only;
 * the hour and the minute hands are white bars from the centre, and the wall's «сейчас» colour is on the second
 * hand and the centre's dot and nowhere else. The small dial in the band has four ticks, eight dots and
 * thicker hands — it is read as a shape, not by its marks.
 */

const HOUR_TICKS = Array.from({ length: 12 }, (_, i) => i);
const MINUTE_TICKS = Array.from({ length: 60 }, (_, i) => i).filter((i) => i % 5 !== 0);
const RESYNC_MS = 10 * 60_000;

const noop = () => () => undefined;
/** true only in the browser after hydration: the phase of the hands is the browser clock's. */
function useMounted(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}

export function TvAnalogClock({
  now,
  size,
  seconds = true,
  detailed = true,
  face = "var(--tv-plane)",
  className = "",
}: {
  now: Date;
  /** CSS size of the square, e.g. "56vh". */
  size: string;
  seconds?: boolean;
  /** Minute dots, every hour's tick and the numerals: on the big face only — the small one in the band stays calm. */
  detailed?: boolean;
  /** The dial's plane: the wall's own plane, or the wall itself when the dial stands on a plate. */
  face?: string;
  className?: string;
}) {
  // the server and the browser would draw the hands a few hundred milliseconds apart and
  // hydration would trip over it: the hands appear after mount, the dial is there at once
  const mounted = useMounted();
  const { h, m } = aqtobeClock(now);
  const phase = Math.floor(now.getTime() / RESYNC_MS);

  return (
    <svg
      viewBox="0 0 200 200"
      className={className}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`}
    >
      <circle cx="100" cy="100" r="99" fill={face} />

      {detailed
        ? MINUTE_TICKS.map((i) => <circle key={`m${i}`} cx="100" cy="12" r="1.3" fill="var(--tv-dim)" transform={`rotate(${i * 6} 100 100)`} />)
        : null}
      {HOUR_TICKS.map((i) => {
        const main = i % 3 === 0;
        // the small dial: four ticks, the other hours as dots
        if (!detailed && !main) return <circle key={`h${i}`} cx="100" cy="20" r="4" fill="var(--tv-dim)" transform={`rotate(${i * 30} 100 100)`} />;
        return (
          <line
            key={`h${i}`}
            x1="100"
            y1={detailed ? 9 : 13}
            x2="100"
            y2={detailed ? (main ? 26 : 19) : 30}
            stroke={main ? "var(--text)" : "var(--tv-muted)"}
            strokeWidth={detailed ? (main ? 4.5 : 3) : 9}
            strokeLinecap="round"
            transform={`rotate(${i * 30} 100 100)`}
          />
        );
      })}
      {detailed
        ? ([12, 3, 6, 9] as const).map((n) => {
            const rad = ((n * 30 - 90) * Math.PI) / 180;
            return (
              <text
                key={n}
                // inside the long hour ticks with air between: a numeral never touches its tick
                x={100 + Math.cos(rad) * 58}
                y={100 + Math.sin(rad) * 58}
                textAnchor="middle"
                dominantBaseline="central"
                fill="var(--tv-muted)"
                fontSize="16"
                fontWeight="600"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {n}
              </text>
            );
          })
        : null}

      {!mounted ? null : (
        // remounted every ten minutes: the phase is taken afresh, the hands never drift
        <MovingHands key={phase} seconds={seconds} bold={!detailed} />
      )}
      <circle cx="100" cy="100" r={detailed ? 6.5 : 11} fill="var(--text)" />
      {seconds ? <circle cx="100" cy="100" r="3" fill="var(--tv-live, var(--accent))" /> : null}
    </svg>
  );
}

// no tail: the hour and the minute hands start at the centre — only the seconds hand has a counterweight;
// the small dial's hands are thicker
const hourHand = (bold: boolean) => <line x1="100" y1="100" x2="100" y2={bold ? 58 : 52} stroke="var(--text)" strokeWidth={bold ? 17 : 8.5} strokeLinecap="round" />;
const minuteHand = (bold: boolean) => <line x1="100" y1="100" x2="100" y2={bold ? 30 : 24} stroke="var(--text)" strokeWidth={bold ? 12 : 5.5} strokeLinecap="round" />;

/**
 * Стрелки, которые крутит CSS. Фаза снимается один раз при монтировании: задержку
 * работающей анимации менять нельзя — браузер отсчитывает её от старта, и стрелка прыгнула
 * бы на уже прошедшие секунды ещё раз.
 */
function MovingHands({ seconds, bold }: { seconds: boolean; bold: boolean }) {
  const [delay] = useState(() => {
    const { h, m, s: sec, ms } = aqtobeClock(new Date());
    const into = sec + ms / 1000;
    return { hour: -((h % 12) * 3600 + m * 60 + into), minute: -(m * 60 + into), second: -into };
  });
  const turn = (duration: number, start: number) => ({ animationDuration: `${duration}s`, animationDelay: `${start}s` });
  return (
    <>
      <g className={s.hand} style={turn(43_200, delay.hour)}>{hourHand(bold)}</g>
      <g className={s.hand} style={turn(3_600, delay.minute)}>{minuteHand(bold)}</g>
      {seconds ? (
        <g className={s.hand} style={turn(60, delay.second)}>
          <line x1="100" y1="126" x2="100" y2="16" stroke="var(--tv-live, var(--accent))" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="100" cy="126" r="4.5" fill="var(--tv-live, var(--accent))" />
        </g>
      ) : null}
    </>
  );
}
