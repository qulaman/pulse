"use client";

import type { CSSProperties } from "react";

import { MiniMark } from "@/components/brand/MiniMark";
import { hmAt } from "@/lib/datetime/calendar";
import type { ClockStyle } from "@/lib/tv/state";
import type { TickerItem } from "@/lib/tv/ticker";

import { TvAnalogClock } from "./TvAnalogClock";
import { TvTicker } from "./TvTicker";
import s from "./tv.module.css";

/**
 * The wall's bottom band (D-185), a broadcast's lower third: two plates of one height lying on the wall — a long
 * one with the product's mark and the news line, and the clock's own at its right end, a step lighter. The mark is
 * the product's dot in a ring (`MiniMark`), beating while the wall is on air and still when it has lost the
 * network. The clock's plate carries the day as a numeral with the month and the weekday beside it, a rule, and the
 * time — digits with a breathing colon, or a small dial with hands.
 *
 * The frame draws the band twice, one over the other. `layer="planes"` is the plates alone and stands still;
 * `layer="words"` is everything on them and moves with the wall's burn-in shift — the words wander a few pixels,
 * a plate's edge never does. The planes copy lays out the same clock (unseen) so the two plates are of one width.
 *
 * A guest reads the time, not the team's news (D-33): no news plate, the mark and the clock stand on the wall.
 */

const DAY = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Aqtobe", day: "numeric" });
const MONTH = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Aqtobe", day: "numeric", month: "long" });
const WEEKDAY = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Aqtobe", weekday: "long" });

/** «1 декабря» → «декабря»: the month in the case a date takes. */
const monthWord = (now: Date) => MONTH.format(now).replace(/^\d+\s*/, "");

/** The plates' height and their inset from the safe frame (the same as a scene's large card): the words on them start at the frame's own x. */
const PLATE = "8.6vh";
const INSET = "var(--tv-card-x)";

export type TvBandProps = {
  layer: "planes" | "words";
  now: Date;
  clock: ClockStyle;
  guest: boolean;
  offline: boolean;
  items: TickerItem[];
  /** The band is faded out (night, the welcome): the tape and the mark stand still. */
  off: boolean;
  /** The clock scene is the clock: the band does not repeat it. */
  showClock: boolean;
  style?: CSSProperties;
};

export function TvBand({ layer, now, clock, guest, offline, items, off, showClock, style }: TvBandProps) {
  const planes = layer === "planes";
  return (
    <div
      className={`flex h-[var(--tv-band)] items-start gap-[1.2vh] pt-[0.4vh] ${planes ? "pointer-events-none absolute inset-x-0 bottom-0" : "relative z-10 shrink-0"}`}
      style={{ paddingInline: `calc(var(--tv-x) - ${INSET})`, ...style }}
      aria-hidden={planes || off || undefined}
      data-testid={planes ? undefined : "tv-band"}
    >
      <div
        className="flex min-w-0 flex-1 items-center gap-[2.4vh]"
        style={{ height: PLATE, paddingInline: INSET, borderRadius: "var(--tv-radius)", background: planes && !guest ? "var(--tv-band-bg)" : undefined }}
      >
        {planes ? null : (
          <>
            {/* the product's mark as a sign only: the words of the band are the company's news */}
            <MiniMark
              state={off || offline ? "still" : "idle"}
              tone="var(--tv-live)"
              className="[&>svg]:h-full [&>svg]:w-full"
              style={{ width: "4.2vh", height: "4.2vh" }}
            />
            <div className="min-w-0 flex-1">{guest ? null : <TvTicker items={items} paused={off} />}</div>
            {offline ? (
              <span className="tv-fine shrink-0 font-semibold" style={{ color: "var(--warn)" }}>
                нет связи
              </span>
            ) : null}
          </>
        )}
      </div>

      {showClock ? (
        <div
          className="flex shrink-0 items-center gap-[2.2vh]"
          style={{
            height: PLATE,
            paddingInline: INSET,
            borderRadius: "var(--tv-radius)",
            background: planes ? "var(--tv-plane-raised)" : undefined,
          }}
          data-testid={planes ? undefined : "tv-band-clock"}
        >
          {/* the planes copy keeps the plate's width and draws nothing of it */}
          <div className="flex items-center gap-[2.2vh]" style={planes ? { visibility: "hidden" } : undefined}>
            <div className="flex items-center gap-[1.4vh]">
              <span className="tv-num text-[6.4vh] font-bold leading-none" style={{ color: "var(--tv-text)" }}>
                {DAY.format(now)}
              </span>
              <span className="tv-fine flex flex-col" style={{ lineHeight: 1.16 }}>
                <span className="font-semibold" style={{ color: "var(--tv-text)" }}>
                  {monthWord(now)}
                </span>
                <span className="text-muted">{WEEKDAY.format(now)}</span>
              </span>
            </div>
            <span aria-hidden className="h-[4.6vh] w-[0.3vh] shrink-0 rounded-full" style={{ background: "color-mix(in srgb, var(--tv-muted) 34%, transparent)" }} />
            {clock === "analog" ? (
              planes ? (
                <span className="block h-[7.2vh] w-[7.2vh]" />
              ) : (
                <TvAnalogClock now={now} size="7.2vh" seconds={false} detailed={false} face="var(--bg)" />
              )
            ) : (
              <BandTime now={now} still={planes || off} sizer={planes} />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The time in digits; the colon breathes — the one sign that the clock is running. `sizer` — the unseen copy in
 * the planes layer, there for its width alone: it carries no test id, so the band's time is found once.
 */
function BandTime({ now, still, sizer }: { now: Date; still: boolean; sizer: boolean }) {
  const [hours, minutes] = hmAt(now).split(":");
  return (
    <span className="tv-num flex items-center text-[6.4vh] font-bold leading-none" style={{ color: "var(--tv-text)" }} data-testid={sizer ? undefined : "tv-band-time"}>
      {hours}
      <span className={`-mx-[0.03em] -mt-[0.1em] ${still ? "" : s.colon}`}>:</span>
      {minutes}
    </span>
  );
}
