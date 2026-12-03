"use client";

import { motion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { pluralRu } from "@/lib/tasks/status-text";

import type { PersonRow } from "../PeopleNow";
import { EASE_SNAP, T } from "./motion";

/** The room between the hint and the circle it speaks of, in pixels. */
const GAP = 2;
/** The hint never comes nearer the window's edge than this. */
const EDGE = 8;

/** The lines `personNow` gives a person away for days: the absence is all it says. */
const OFF_WORDS = new Set(["в отпуске", "на больничном"]);

/** One line of the hint: its words in the tone, `rest` after them in the hint's own quiet ink. */
type Fact = { key: string; text: string; rest?: string; tone?: "danger" | "warn" };

/**
 * What the hint says of a person, from their row only: what they are at (the state's words in the
 * colour of its alarm, the task's title after them quiet — as the circle's own line, D-158; away —
 * why and until when), how many open tasks they hold, the day's report when there is a word about
 * it, and the notifications when they do not reach — said in words (D-216).
 */
export function hintFacts(row: PersonRow): Fact[] {
  const facts: Fact[] = [];
  const alarm = row.ring === "danger" || row.ring === "warn" ? row.ring : undefined;
  const cut = row.line.indexOf(" · ");
  // a vacation or a sick leave is the line itself (`personNow`); one stepped out keeps the line of
  // their work, and the hint says the absence over it
  const off = OFF_WORDS.has(row.line);
  if (row.away) facts.push({ key: "away", text: [off ? row.line : "не на месте", row.until].filter(Boolean).join(" ") });
  // «—»: the loads did not come, nothing is known about the work
  if (!off && row.line && row.line !== "—") {
    facts.push(alarm && cut > 0 ? { key: "now", text: row.line.slice(0, cut), rest: row.line.slice(cut), tone: alarm } : { key: "now", text: row.line, tone: alarm });
  }
  if (row.active > 0) facts.push({ key: "tasks", text: `${row.active} ${pluralRu(row.active, ["открытая задача", "открытые задачи", "открытых задач"])}` });
  if (row.report) facts.push({ key: "report", text: row.report, tone: row.report === "нет отчёта" ? "danger" : undefined });
  if (row.push) facts.push({ key: "push", text: `${row.push} — задачи увидит, только открыв Pulse`, tone: "warn" });
  return facts;
}

/**
 * The desk's own hint over a person's circle on «Сегодня» (D-251), in place of the browser's: the
 * full name and the person's facts in one small column. It stands over the tile, under it when the
 * window's top is too near, always inside the window; it comes with a short rise and goes at once.
 * It is not pointed at: the hand passes through to the circles.
 */
export function PersonHint({ anchor, row }: { anchor: HTMLElement; row: PersonRow }) {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number; under: boolean } | null>(null);

  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const tile = anchor.getBoundingClientRect();
    const own = node.getBoundingClientRect();
    const above = tile.top - GAP - own.height;
    const under = above < EDGE;
    const top = under ? Math.min(tile.bottom + GAP, window.innerHeight - own.height - EDGE) : above;
    const left = Math.max(EDGE, Math.min(tile.left + tile.width / 2 - own.width / 2, window.innerWidth - own.width - EDGE));
    setPlace((was) => (was && was.top === top && was.left === left && was.under === under ? was : { top, left, under }));
  }, [anchor, row]);

  const facts = hintFacts(row);
  const body = (
    <>
      <p className="day-hint-name">{row.name}</p>
      {facts.map((fact) => (
        <p key={fact.key} className="day-hint-fact" data-tone={fact.tone}>
          {fact.text}
          {fact.rest ? <span className="day-hint-rest">{fact.rest}</span> : null}
        </p>
      ))}
    </>
  );
  // measured unseen first, then shown in its place: the rise starts where it stays
  return createPortal(
    place ? (
      <motion.div
        ref={box}
        role="tooltip"
        className="day-hint"
        style={{ top: place.top, left: place.left }}
        initial={{ opacity: 0, y: place.under ? -4 : 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: T.tint, ease: EASE_SNAP }}
        data-testid="today-person-hint"
      >
        {body}
      </motion.div>
    ) : (
      <div ref={box} aria-hidden className="day-hint" style={{ top: 0, left: 0, visibility: "hidden" }}>
        {body}
      </div>
    ),
    document.body,
  );
}
