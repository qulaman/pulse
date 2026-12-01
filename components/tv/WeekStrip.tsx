"use client";

import { memo, type CSSProperties } from "react";

import type { WeekBar } from "@/lib/tv/week";

/**
 * The week on «Сегодня» (owner's answer 2026-11-25): seven columns — the tasks the director accepted each day, the
 * number over its bar, the day's short name under it; today stands on the wall's «today» plane (`.tv-today`). A
 * day with none is its base line alone: no «0», no grey stub (D-45 — good news only). Bars in the wall's quiet tone,
 * today's in white: the accent is «now» on the wall and gold is points (D-185). Today's bar grows from the base
 * line when the scene comes in — the one move of the strip; a new count simply redraws.
 */

/** The tallest bar, a share of the wall's height. */
const BAR_VH = 8;

export const WeekStrip = memo(function WeekStrip({ bars }: { bars: readonly WeekBar[] }) {
  if (bars.length === 0) return null;
  return (
    <div className="grid w-full max-w-[68vh] grid-cols-7 gap-x-[1vh]" data-testid="tv-week" aria-label="Неделя: задачи, принятые по дням">
      {bars.map((bar) => (
        <div
          key={bar.key}
          // today marked inside its column: nothing moves when the day turns
          className={`flex min-w-0 flex-col items-center px-[0.6vh] pb-[1.1vh] pt-[0.9vh] ${bar.today ? "tv-today" : ""}`}
          data-today={bar.today || undefined}
        >
          {/* the count over its bar; a day with none keeps the line's height, unseen */}
          <span className="tv-small tv-num" style={{ color: "var(--tv-text)", lineHeight: 1, visibility: bar.done > 0 ? undefined : "hidden" }}>
            {bar.done > 0 ? bar.done : "0"}
          </span>
          <div className="relative mt-[1vh] flex w-full items-end justify-center" style={{ height: `${BAR_VH}vh` }}>
            {/* the base line every day stands on */}
            <span aria-hidden className="absolute inset-x-[0.6vh] bottom-0 h-[0.4vh] rounded-full" style={{ background: "var(--tv-line)" }} />
            {bar.share > 0 ? (
              <span
                className={`relative w-[3.6vh] ${bar.today ? "tv-grow-y" : ""}`}
                style={
                  {
                    "--tv-i": 4,
                    height: `${Math.max(1.4, bar.share * BAR_VH)}vh`,
                    borderRadius: "var(--tv-radius-small) var(--tv-radius-small) 0.2vh 0.2vh",
                    background: bar.today ? "var(--tv-text)" : "var(--tv-dim)",
                  } as CSSProperties
                }
              />
            ) : null}
          </div>
          <span
            className={`tv-small mt-[0.9vh] whitespace-nowrap ${bar.today ? "font-semibold" : "text-muted"}`}
            style={{ lineHeight: 1, color: bar.today ? "var(--tv-text)" : undefined }}
          >
            {bar.label}
          </span>
        </div>
      ))}
    </div>
  );
});
