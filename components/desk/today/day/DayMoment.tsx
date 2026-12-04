"use client";

import Link from "next/link";
import type { CSSProperties } from "react";

import type { MomentAct, MomentCounter } from "@/components/desk/tasks/MomentBar";
import { useDeskPanel } from "@/components/desk/ui/DeskPanel";
import { TONE_VAR } from "@/components/desk/ui/tone";
import { RollingNumber } from "@/components/ui/RollingNumber";
import type { StatusScreen } from "@/lib/tasks/overview";

/*
 * «Момент» of «Сегодня» (D-250): the band's first cell, a plate in the ink of the moment — green
 * while all goes, amber when it is the director's move, red while something is late. On top what
 * the moment is about and the screen's main button; in the middle the figure and its sentence; at
 * the foot the second numbers as cells of one width, each the way to its filter. Laid out by its
 * own width (app/desk/today-band.css). «Задачи» keep the shared `MomentBar`.
 */

/** A counter's cell: the counter itself, or a quiet place kept for one that has nothing today. */
type Place = { counter: MomentCounter; kept: boolean };

/**
 * The cells in the counters' order. «Не приняты» comes only while it is more than nothing; its
 * place after «В работе» is kept by a quiet zero, so the cells never jump when it comes or goes.
 */
function placesOf(counters: readonly MomentCounter[]): Place[] {
  const places = counters.map((counter) => ({ counter, kept: false }));
  const working = counters.findIndex((counter) => counter.key === "working");
  if (working >= 0 && !counters.some((counter) => counter.key === "untaken")) {
    places.splice(working + 1, 0, { counter: { key: "untaken", label: "Не приняты", value: 0 }, kept: true });
  }
  return places;
}

/** How a cell reads: a zero is quiet, a late one is a block of red, an untaken one is amber. */
function lookOf(counter: MomentCounter): "zero" | "late" | "untaken" | "plain" {
  if (counter.value === 0) return "zero";
  if (counter.key === "overdue") return "late";
  if (counter.key === "untaken") return "untaken";
  return "plain";
}

export function DayMoment({
  screen,
  detail,
  counters,
  queue,
  act = null,
  inboxHref = "/desk/inbox",
  enterKey = true,
}: {
  screen: StatusScreen;
  /** replaces the quiet line — the desk's own words for what the phone says */
  detail?: string;
  /** the second numbers: working, untaken (only while > 0), today, overdue, held */
  counters: readonly MomentCounter[];
  /** what waits in «Ждут вас»: «Разобрать по одной» stands while it is more than nothing */
  queue: number;
  /** with nothing in «Ждут вас», the verdict's own move (`momentAct`) */
  act?: MomentAct | null;
  /** where «Разобрать по одной» leads; null — the screen has no inbox (a head's day): no such button */
  inboxHref?: string | null;
  /** Enter on this screen goes to «Ждут вас»: the button says so */
  enterKey?: boolean;
}) {
  const panel = useDeskPanel();
  const open = screen.segments.some((segment) => segment.count > 0);
  // nothing open: the line tells what got done instead of standing empty
  const line = detail ?? (screen.detail || (open ? "" : `закрыто сегодня ${screen.closedToday} · за 7 дней ${screen.closedWeek}`));
  const places = placesOf(counters);
  // the screen has one filled button: with a column beside the screen it is the column's, and this one
  // steps back; a window over the page leaves the page as it is (D-252)
  const quiet = panel.beside;

  return (
    <section className="day-card day-moment" data-testid="desk-moment" data-tone={screen.tone} style={{ "--tone": TONE_VAR[screen.tone] } as CSSProperties}>
      <div className="day-moment-top">
        <span className="day-moment-eyebrow">{screen.eyebrow}</span>
        {queue > 0 && inboxHref !== null ? (
          <Link href={inboxHref} prefetch data-testid="desk-inbox-entry" className={`${quiet ? "desk-move" : "btn-primary"} day-moment-go desk-focus`}>
            <span>
              Разобрать<span className="day-moment-go-more"> по одной</span>
            </span>
            <span aria-hidden>{enterKey ? "⏎" : "→"}</span>
          </Link>
        ) : act ? (
          <button
            type="button"
            onClick={act.onPress}
            disabled={act.held}
            title={act.title}
            data-testid="desk-moment-act"
            className={`${quiet || act.held ? "desk-move" : "btn-primary"} day-moment-go desk-focus`}
          >
            {act.label}
          </button>
        ) : null}
      </div>

      <div className="day-moment-main">
        {screen.value !== null ? (
          <span className="day-moment-figure" data-testid="desk-moment-value">
            <RollingNumber value={screen.value} />
          </span>
        ) : (
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" className="day-moment-calm">
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        )}
        <div className="day-moment-words">
          <p className="day-moment-label" data-testid="desk-moment-label">
            {screen.label}
          </p>
          {line ? (
            <p className="day-moment-detail" title={line}>
              {line}
            </p>
          ) : null}
        </div>
      </div>

      {places.length > 0 ? (
        <div className="day-moment-cells" data-testid="desk-moment-counters" style={{ "--cells": places.length } as CSSProperties}>
          {places.map((place) => (
            <Cell key={place.counter.key} place={place} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** One second number: its word over the figure that rolls, the way to its filter. */
function Cell({ place: { counter, kept } }: { place: Place }) {
  const look = lookOf(counter);
  const body = (
    <>
      <span className="day-moment-cell-word">{counter.label}</span>
      <RollingNumber value={counter.value} className="day-moment-cell-figure" />
    </>
  );
  const shared = {
    className: kept ? "day-moment-cell" : "day-moment-cell desk-focus",
    "data-look": look,
    "data-active": counter.active ? "" : undefined,
    title: `${counter.label}: ${counter.value}`,
  };
  // a kept place says its zero and leads nowhere
  if (kept) {
    return (
      <span {...shared} data-kept="">
        {body}
      </span>
    );
  }
  if (counter.href) {
    return (
      <Link href={counter.href} prefetch {...shared} data-testid={`moment-${counter.key}`}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" onClick={counter.onClick} aria-pressed={counter.active} {...shared} data-testid={`moment-${counter.key}`}>
      {body}
    </button>
  );
}
