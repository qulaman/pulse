"use client";

import type { CSSProperties } from "react";

import { aqtobeClock } from "@/lib/tv/clock";
import { meetingOf, type MeetingLine } from "@/lib/tv/overlay";
import type { TvSummary } from "@/lib/tv/queries";
import { greetingOf, type TvSpeech } from "@/lib/tv/voice";
import { weekBars } from "@/lib/tv/week";

import { DayPulse } from "./DayPulse";
import { TvField } from "./TvField";
import { TvMascot } from "./TvMascot";
import { TvSwap } from "./TvSwap";
import { WeekStrip } from "./WeekStrip";

/**
 * «Сегодня» is the wall's home (D-185): it stands between all the scenes of the round, on screen half the time.
 *
 * Two columns of the wall's grid (`.tv-split`). The main one carries the day: one number, large — what is done today;
 * behind a thin rule, beside it in a column, the tasks in work and the week as seven bars (`WeekStrip`: accepted per
 * day, today on the «today» plane — the week said once, so neither a «за неделю» figure here nor the band repeats it);
 * from noon on, the day's rhythm by the hour (DayPulse); the next meeting at the bottom, on a plate. The number always
 * means the same — done today: a day with nothing done yet has the greeting by the hour in its place, never «в
 * работе» standing in for it.
 *
 * The side column is the mark's: it stands in the optical middle of the column, a little above the scene's centre,
 * with its field round it (`TvField`) — far enough from the band that neither its light nor an orbit reaches it,
 * whatever state it is in (the mark's own light, sparks and waves reach about 0.93 of its box from its middle; the
 * field's outer orbit is at 0.99). What it says — the news of the last minute and a half, or a greeting — stands
 * under the field on the mark's axis as caption lines, the way the phone shows the same words: who or what kind
 * of news in a quiet line, the words under it in white. No bubble, no plate, nothing round the mark but its field.
 * The mark keeps its place whether it speaks or not.
 *
 * Type: the number (tv-hero), the figures beside it (tv-lead), every word (tv-body), the week's marks and the
 * caption's first line (tv-small); a day without a number has its greeting at tv-title instead of the number.
 *
 * Only good news (D-45): no overdue, no declines, no «дел нет».
 */

type Figure = { value: number; label: string };

/** The day's one number — done today — and the figure beside it; zeros are never shown. The week is the strip. */
function figuresOf(summary: TvSummary | null): { done: number | null; more: Figure[] } {
  const today = summary?.today ?? { sent: 0, done: 0, in_work: 0 };
  const done = today.done > 0 ? today.done : null;
  const more: Figure[] = [];
  if (today.in_work > 0) more.push({ value: today.in_work, label: "всего в работе" });
  return { done, more };
}

/** The day's rhythm shows from noon: in the morning it is two bars and an empty scale — a placeholder, not a picture. */
const PULSE_FROM_HOUR = 12;

/**
 * The mark's box and where its middle stands, in shares of the wall's height. The field round it reaches 1.03 of
 * the box: with these two the field's top clears the channel mark (ends at 11vh) and the caption under it — three
 * lines at most — ends above the scene's bottom edge.
 */
const MARK_VH = 26;
const MARK_MIDDLE_VH = 39;
/** From the mark's box down to the caption: past the field's outer orbit. */
const CAPTION_GAP_VH = 15.4;

/** The part of a scene that comes in at step `i` (tv-type.css). */
const step = (i: number) => ({ "--tv-i": i }) as CSSProperties;

export function TvToday({ speech, summary, now }: { speech: TvSpeech; summary: TvSummary | null; now: Date }) {
  const { done, more } = figuresOf(summary);
  const bars = weekBars(summary?.week);
  const next = summary?.events[0] ?? null;
  const meeting = next ? meetingOf(next, now) : null;
  // a day without a number has the greeting for its headline: the mark then only says the news
  const greeting = done ? null : greetingOf(now, summary?.today);
  const said = greeting && !speech.news ? null : speech.text;
  const hour = aqtobeClock(now).h;
  // a number of three digits stacks its figures under it: with a meeting below as well, the rhythm has no room left
  const roomy = done === null || done < 100 || meeting === null;
  const pulse = summary && hour >= PULSE_FROM_HOUR && roomy ? summary.pulse : null;

  return (
    <div className="tv-box" data-testid="tv-today">
      <div className="tv-split min-h-0 flex-1">
        <div className="flex min-w-0 flex-col justify-center gap-[5vh]">
          {done ? (
            // a number of three digits leaves no room beside it: the figures go under it, without the rule
            <div className={done < 100 ? "flex items-end gap-[4vh]" : "flex flex-col gap-[4vh]"}>
              {/* as wide as the number: under a narrow one the caption takes two lines */}
              <div className="tv-in w-min shrink-0" style={step(0)} data-testid="tv-today-hero">
                <p className="tv-hero" style={{ color: "var(--tv-text)" }}>
                  {done}
                </p>
                <p className="tv-body mt-[1.6vh] text-muted">готово сегодня</p>
              </div>
              {more.length > 0 || bars.length > 0 ? (
                <>
                  {done < 100 ? <span aria-hidden className="tv-in tv-in-fade w-[0.4vh] shrink-0 self-stretch rounded-full" style={{ ...step(1), background: "var(--tv-line)" }} /> : null}
                  <div className="tv-in flex min-w-0 flex-1 flex-col justify-end gap-[3vh]" style={step(1)}>
                    {more.length > 0 ? <Figures figures={more} /> : null}
                    {/* a three-digit day with a meeting below: the week gives way, the scene keeps its height */}
                    {done < 100 || meeting === null ? <WeekStrip bars={bars} /> : null}
                  </div>
                </>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-[4vh]">
              <p className="tv-title tv-in" style={{ ...step(0), color: "var(--tv-text)" }}>
                {greeting}
              </p>
              <div className="tv-in flex flex-col gap-[4vh]" style={step(1)}>
                {more.length > 0 ? <Figures figures={more} /> : null}
                <WeekStrip bars={bars} />
              </div>
            </div>
          )}

          {pulse ? (
            <div className="tv-in" style={step(2)}>
              <DayPulse pulse={pulse} hour={hour} />
            </div>
          ) : null}

          {meeting ? <TvMeetingLine meeting={meeting} className="tv-in" style={step(3)} /> : null}
        </div>

        {/* the mark's column: the mark at a fixed height, its words under its field, on its axis */}
        <div className="flex min-w-0 flex-col items-center" style={{ paddingTop: `calc(${MARK_MIDDLE_VH - MARK_VH / 2}vh - var(--tv-y))` }}>
          <div className="tv-in tv-in-fade relative shrink-0" style={step(2)}>
            <TvField sizeVh={MARK_VH} />
            <TvMascot mood={speech.mood} sizeVh={MARK_VH} />
          </div>
          <div className="w-full" style={{ marginTop: `${CAPTION_GAP_VH}vh` }}>
            <TvSwap id={said}>{said ? <Caption said={said} /> : null}</TvSwap>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * What the mark says, as caption lines on its axis. A phrase of the wall names who or what first and then a colon
 * (`phraseOf`: «Марат: в работе», «Объявление: …») — the name goes to a quiet line of its own and the words stand
 * under it; a greeting is one line. Three lines at most, the words never cut.
 */
function Caption({ said }: { said: string }) {
  const cut = said.indexOf(": ");
  const who = cut > 0 ? said.slice(0, cut) : null;
  const words = cut > 0 ? said.slice(cut + 2) : said;
  return (
    <div className="flex flex-col items-center gap-[0.6vh] text-center" data-testid="tv-speech">
      {who ? (
        <p className="tv-small tv-in font-semibold text-muted" style={step(0)}>
          {who}
        </p>
      ) : null}
      <p className="tv-body tv-in tv-two-lines font-semibold first-letter:uppercase [text-wrap:balance]" style={{ ...step(who ? 1 : 0), color: "var(--tv-text)" }}>
        {words}
      </p>
    </div>
  );
}

/** The figures beside the number: each its value and what it counts, in a column. */
function Figures({ figures }: { figures: readonly Figure[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-[2.4vh]">
      {figures.map((figure) => (
        <p key={figure.label} className="flex items-baseline gap-[1.8vh] whitespace-nowrap">
          <span className="tv-lead tv-num" style={{ color: "var(--tv-text)" }}>
            {figure.value}
          </span>
          <span className="tv-body text-muted">{figure.label}</span>
        </p>
      ))}
    </div>
  );
}

/**
 * The next meeting (D-185): its hour and its name, then how soon — within the hour, «идёт», «завтра» — and where.
 * On «Сегодня» it lies on a plate of two lines that hugs its words; a meeting under way turns the same plate into
 * the wall's «now» (`.tv-now`). The clock, a quiet scene, gives it one line without the place and without a plate
 * (`single`) — only «now» has one there.
 */
export function TvMeetingLine({
  meeting,
  single = false,
  className = "",
  style,
}: {
  meeting: MeetingLine;
  single?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const live = meeting.when === "идёт";
  const head = (
    <>
      <span className="tv-num mr-[2vh] font-semibold">{meeting.time}</span>
      {meeting.title}
    </>
  );

  if (single) {
    return (
      <p
        // the plate of «now» keeps to the grid: it starts at the column's edge, the words step in from it
        className={`tv-body tv-two-lines min-w-0 ${live ? "tv-now self-start px-[2.8vh] py-[1.4vh]" : ""} ${className}`}
        style={{ color: "var(--tv-text)", ...style }}
        data-testid="tv-meeting"
      >
        {head}
        {meeting.when ? <span className="ml-[2.4vh] whitespace-nowrap text-muted">{meeting.when}</span> : null}
      </p>
    );
  }

  return (
    <div className={`min-w-0 max-w-full self-start px-[2.8vh] py-[1.6vh] ${live ? "tv-now" : "tv-plane"} ${className}`} style={style} data-testid="tv-meeting">
      <p className="tv-body tv-two-lines" style={{ color: "var(--tv-text)" }}>
        {head}
      </p>
      {meeting.when || meeting.place ? (
        <p className="tv-body mt-[0.6vh] flex flex-wrap gap-x-[3vh] text-muted">
          {meeting.when ? <span className={live ? "font-semibold" : undefined} style={live ? { color: "var(--tv-text)" } : undefined}>{meeting.when}</span> : null}
          {meeting.place ? <span>{meeting.place}</span> : null}
        </p>
      ) : null}
    </div>
  );
}
