"use client";

import type { CSSProperties } from "react";

import { dateLineRu } from "@/lib/ai/time";
import { hmAt } from "@/lib/datetime/calendar";
import { meetingOf } from "@/lib/tv/overlay";
import type { TvEventRow } from "@/lib/tv/queries";
import type { ClockStyle } from "@/lib/tv/state";

import { TvAnalogClock } from "./TvAnalogClock";
import { TvMeetingLine } from "./TvToday";

/**
 * The «часы» scene: a quiet screen for meetings (D-76 §8, D-185). A conversation is going on in the room — the wall
 * does not pull the eye with the face and news, but does not go black either: a TV switched off reads as broken.
 *
 * Digits nearly the full height, on the left of the grid, the date and the next meeting under them; with hands, a large
 * dial on the left, the date and the meeting on the right. No clock in the bottom band on this scene (TvFrame), no
 * company name — it is in the channel mark.
 *
 * The digits are the one size outside the wall's scale (tv-type.css): this scene is the clock.
 */

/** The part of a scene that comes in at step `i` (tv-type.css). */
const step = (i: number) => ({ "--tv-i": i }) as CSSProperties;

/** The digits' size: a share of the wall's height, the same picture on 720p and 4K. */
const DIGITS_VH = 54;

export function TvClock({
  now,
  next,
  clock,
}: {
  company: string;
  logoUrl: string | null;
  now: Date;
  /** Ближайшее мероприятие компании; у гостя без названия (D-33). */
  next: TvEventRow | null;
  clock: ClockStyle;
}) {
  const meeting = next ? meetingOf(next, now) : null;

  if (clock === "analog") {
    const [weekday, date] = splitDate(dateLineRu(now));
    return (
      <div className="tv-box" data-testid="tv-clock" data-clock="analog">
        {/* the wall's two columns: the dial in the main one, the day and the meeting from the side column's line */}
        <div className="tv-split min-h-0 flex-1 items-center">
          <TvAnalogClock now={now} size="74vh" className="tv-in tv-in-fade shrink-0" />
          <div className="tv-in flex min-w-0 flex-col" style={step(2)}>
            {/* the longest weekday («Понедельник», «Воскресенье») just fits the column at tv-title — never wrapped */}
            <p className="tv-title whitespace-nowrap first-letter:uppercase" style={{ color: "var(--tv-text)" }}>
              {weekday}
            </p>
            {date ? <p className="tv-lead mt-[1.6vh] text-muted">{date}</p> : null}
            {meeting ? <TvMeetingLine meeting={meeting} single className="mt-[7vh]" /> : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="tv-box justify-center" data-testid="tv-clock" data-clock="digital">
      <p
        className="tv-num tv-in font-bold"
        style={{ ...step(0), fontSize: `${DIGITS_VH}vh`, lineHeight: 0.82, letterSpacing: "-0.035em", color: "var(--tv-text)", marginLeft: "-0.04em" }}
      >
        {hmAt(now)}
      </p>
      <p className="tv-lead tv-in mt-[5vh] first-letter:uppercase" style={{ ...step(2), color: "var(--tv-text)" }}>
        {dateLineRu(now)}
      </p>
      {meeting ? <TvMeetingLine meeting={meeting} single className="tv-in mt-[3vh]" style={step(3)} /> : null}
    </div>
  );
}

/** «пятница, 25 сентября» → «пятница» и «25 сентября». */
function splitDate(text: string): [string, string | null] {
  const comma = text.indexOf(",");
  if (comma < 0) return [text, null];
  return [text.slice(0, comma), text.slice(comma + 1).trim()];
}
