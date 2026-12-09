"use client";

import Link from "next/link";
import { useState } from "react";

import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { dayCaption, isWeekend, type DayProgress, type WeekDay } from "@/lib/home/day";

import { HomeIcon } from "./icons";
import styles from "./kit.module.css";
import { Ring, RollNumber } from "./parts";

/**
 * The ring of the day (D-264): «3 из 5» — it closes as the day's orders are handed in. Green from
 * the first one handed in (handed in is done, D-194); with nothing asked of the day it stands grey
 * and empty. Under it — what the figures count (`dayCaption`: «сдано на сегодня»; «всё сдано» only
 * with nothing left in hand); `caption` says it in the caller's own words instead. `i` — its place
 * in the entrance cascade.
 *
 * A day whose every order is handed in is a closed ring with a tick where the figure stood, the
 * count under it («3 из 3»). `party` — the key of the closing itself, the moment the last order of
 * today was handed in: each change of it plays the celebration once (`Ring party`) — the arc comes
 * round, a light and sparks leave the ring, the figure gives way to the tick. A day found closed
 * when the screen opens only stands closed: the key it is first drawn with plays nothing.
 */
export function DayRing({ progress, size = 96, caption, i = 0, party = 0 }: { progress: DayProgress; size?: number; caption?: string; i?: number; party?: number }) {
  const { done, total, share, closed } = progress;
  const words = caption ?? dayCaption(progress);
  const full = total > 0 && share >= 1;
  // the closing seen last: while a new one plays, the figure leaves and the tick comes in step with the ring
  const [partied, setPartied] = useState(party);
  const partying = full && party !== partied;
  return (
    <span className="flex flex-col items-center gap-1.5" data-testid="home-day-ring" data-done={done} data-total={total} data-closed={closed ? "" : undefined} data-full={full ? "" : undefined}>
      <Ring share={share} tone={done > 0 ? "ok" : "muted"} size={size} stroke={Math.round(size * 0.1)} label={`Сдано сегодня: ${done} из ${total}`} i={i} party={party}>
        {/* the figure stays mounted under the tick: it rolls to the last one before it steps back */}
        <span className={`text-[34px] font-bold leading-[34px] tracking-[-0.03em] ${full ? (partying ? styles.dayFigureOut : styles.dayFigureGone) : ""}`} style={{ color: total > 0 ? "var(--text)" : "var(--text-muted)" }}>
          <RollNumber value={done} />
        </span>
        {full ? (
          <span
            className={`absolute inset-x-0 top-0 flex h-[34px] items-center justify-center ${partying ? styles.dayTickIn : ""}`}
            style={{ color: "var(--tone)" }}
            onAnimationEnd={() => setPartied(party)}
            data-testid="home-day-tick"
          >
            <HomeIcon name="check" size={34} weight={3} />
          </span>
        ) : null}
        {/* nothing was asked of the day: «0 из 0» is not a count */}
        {total > 0 ? (
          <span className="nums relative mt-0.5 text-[12px] font-medium leading-4 text-muted">
            {/* the wider writing holds the room; at the closing the old one leaves with the figure */}
            <span className={partying ? styles.dayCountIn : undefined}>{full ? `${done} из ${total}` : `из ${total}`}</span>
            {partying ? <span className={`${styles.dayFigureOut} absolute inset-0 text-center`}>из {total}</span> : null}
          </span>
        ) : null}
      </Ring>
      {/* two lines of room whatever the words: the tile does not change its height with them */}
      <span className="flex min-h-8 items-center text-balance text-center text-[13px] font-medium leading-4 text-muted" data-testid="home-day-caption">
        {words}
      </span>
    </span>
  );
}

/**
 * The week from Monday (D-264): seven days with the deadlines on them as dots in the deadline's own
 * colour (red past it, amber inside a day, a grey ring further out, green for handed-in work);
 * today is ringed. A day with a deadline is a way to it: `hrefOf` says where its tap leads
 * (null — the day is not pressed).
 */
export function WeekStrip({ days, hrefOf }: { days: readonly WeekDay[]; hrefOf?: (day: WeekDay) => string | null }) {
  return (
    <div className="grid grid-cols-7" data-testid="home-week">
      {days.map((day) => {
        const href = day.dots.length > 0 ? (hrefOf?.(day) ?? null) : null;
        const dim = day.past || (isWeekend(day.ymd) && !day.today && day.dots.length === 0);
        const cell = (
          <>
            <span className={`text-[13px] font-semibold uppercase leading-4 tracking-[0.04em] ${day.today ? "text-text" : "text-muted"}`}>{day.label}</span>
            <span className="relative mt-1 flex h-9 w-9 items-center justify-center">
              {day.today ? <span aria-hidden className={`${styles.todayRing} absolute inset-0 rounded-full`} style={{ boxShadow: "inset 0 0 0 2px var(--text)" }} /> : null}
              <span className={`nums text-[16px] leading-5 ${day.today ? "font-bold text-text" : dim ? "font-medium text-muted/60" : "font-semibold text-text/85"}`}>{day.day}</span>
            </span>
            {/* the dots keep their row whether the day has any: nothing jumps when one comes */}
            <span className="mt-1 flex h-[7px] items-center justify-center gap-[3px]">
              {day.dots.slice(0, 3).map((dot) => (
                <span key={dot.id} className={`${styles.tone} ${styles.dot}`} data-tone={dot.tone} />
              ))}
            </span>
            {href ? <HapticSwitch /> : null}
          </>
        );
        const label = `${day.label} ${day.day}${day.today ? ", сегодня" : ""}${day.dots.length > 0 ? `, сроков: ${day.dots.length}` : ""}`;
        const className = `${styles.dayCell} relative flex min-h-[66px] flex-col items-center justify-center rounded-[16px]`;
        return href ? (
          <Link key={day.ymd} href={href} prefetch={false} className={className} aria-label={label} data-day={day.ymd} data-dots={day.dots.length}>
            {cell}
          </Link>
        ) : (
          <div key={day.ymd} className={className} aria-label={label} data-day={day.ymd} data-dots={day.dots.length} data-today={day.today ? "" : undefined}>
            {cell}
          </div>
        );
      })}
    </div>
  );
}
