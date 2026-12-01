"use client";

import type { CSSProperties } from "react";

import type { TvMoment as TvMomentData } from "@/lib/tv/moment";

import { TvMascot } from "./TvMascot";

/**
 * A moment (D-185): praise, an award or an announcement over the whole wall for 25 seconds — the most festive
 * thing the wall shows, so it inverts the wall: the scene becomes one large card (`.tv-card`) of full colour, gold for
 * points and an award, the accent for an announcement, with the words in ink on it. On the main column of the grid, what happened: a
 * caption in plain case («Похвала», «Награда», «Объявление»), the points as one huge number, the name, what for;
 * an award — the name and what was received; an announcement — in its own words, signed. In the middle of the side
 * column the mark with the megaphone of «Эфир» announces it, its light clear of the band.
 *
 * The scene comes in by its parts (tv-type.css): the plane fades in whole, then the caption, the number — it swells
 * into place, the one flourish of the wall — the name, the words and the mark.
 */

/** An announcement up to this long reads as a headline; a longer one goes a step down and wraps. */
const SHORT_ANNOUNCEMENT = 44;

/** The part of a scene that comes in at step `i` (tv-type.css). */
const step = (i: number) => ({ "--tv-i": i }) as CSSProperties;

/** The quieter ink: captions and the words under the name. */
const INK_SOFT = "color-mix(in srgb, var(--tv-ink) 72%, transparent)";

export function TvMoment({ moment }: { moment: TvMomentData }) {
  const announcement = moment.kind === "announcement";

  return (
    <div className="relative h-full w-full" data-testid="tv-moment" data-kind={moment.kind}>
      {/* the card of the moment's colour: as wide as the band, down to it */}
      <span
        aria-hidden
        className="tv-card tv-in tv-in-fade"
        style={{ ...step(0), background: announcement ? "var(--tv-live)" : "var(--tv-points)" }}
      />
      <div className="tv-box relative" style={{ color: "var(--tv-ink)" }}>
        <div className="tv-split min-h-0 flex-1">
          <div className="flex min-w-0 flex-col justify-center">
            {announcement ? <Announcement moment={moment} /> : moment.kind === "merch" ? <Award moment={moment} /> : <Praise moment={moment} />}
          </div>
          <div className="tv-in tv-in-fade flex min-w-0 flex-col items-center justify-center" style={step(4)}>
            {/* the megaphone of «Эфир» for an announcement, the star of a celebration for praise and an award */}
            <TvMascot mood={announcement ? "announcing" : "celebrating"} sizeVh={28} tone={announcement ? "live" : "gold"} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Caption({ children }: { children: string }) {
  return (
    <p className="tv-small tv-in font-semibold" style={{ ...step(1), color: INK_SOFT }}>
      {children}
    </p>
  );
}

function Praise({ moment }: { moment: TvMomentData }) {
  const points = moment.amount && moment.amount > 0 ? moment.amount : null;
  return (
    <>
      <Caption>Похвала</Caption>
      {points ? (
        <p
          className="tv-num tv-in tv-in-pop font-bold"
          // the one size off the scale (D-185): the celebration's number, a step over the scenes' tv-hero
          style={{ ...step(2), fontSize: "30vh", lineHeight: 0.86, letterSpacing: "-0.04em", marginLeft: "-0.03em" }}
          data-testid="tv-moment-points"
        >
          +{points}
        </p>
      ) : null}
      <p className={`tv-title tv-in tv-two-lines [text-wrap:balance] ${points ? "mt-[3vh]" : "mt-[1.6vh]"}`} style={step(3)}>
        {moment.name}
      </p>
      {moment.detail ? (
        <p className="tv-small tv-in mt-[1.6vh] max-h-[3lh] overflow-hidden [overflow-wrap:anywhere] [text-wrap:pretty]" style={{ ...step(4), color: INK_SOFT }}>
          {moment.detail}
        </p>
      ) : null}
    </>
  );
}

function Award({ moment }: { moment: TvMomentData }) {
  return (
    <>
      <Caption>Награда</Caption>
      <p className="tv-title tv-in tv-two-lines mt-[1.6vh] [text-wrap:balance]" style={step(2)}>
        {moment.name}
      </p>
      {moment.detail ? (
        // what was received: the same size as the name, its weight lighter — the two read as one sentence
        <p className="tv-title tv-in tv-two-lines mt-[2.4vh] [overflow-wrap:anywhere] [text-wrap:balance]" style={{ ...step(3), fontWeight: 400, color: INK_SOFT }}>
          {moment.detail}
        </p>
      ) : null}
    </>
  );
}

function Announcement({ moment }: { moment: TvMomentData }) {
  const text = moment.detail ?? "";
  const short = text.length <= SHORT_ANNOUNCEMENT;
  return (
    <>
      <Caption>Объявление</Caption>
      {text ? (
        <p className={`tv-in mt-[2vh] [overflow-wrap:anywhere] [text-wrap:pretty] ${short ? "tv-title" : "tv-lead"}`} style={{ ...step(2), fontWeight: short ? undefined : 600 }}>
          {text}
        </p>
      ) : null}
      <p className="tv-small tv-in mt-[3vh]" style={{ ...step(3), color: INK_SOFT }}>
        — {moment.name}
      </p>
    </>
  );
}
