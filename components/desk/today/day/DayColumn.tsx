"use client";

import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import type { CSSProperties, ReactNode } from "react";

import { DEEP_REST_MS, useDeepRest } from "@/lib/useDeepRest";

import { useHotLinks } from "./hot";
import { useFirstArrival } from "./kit";
import { CARD_FROM, CARD_IN, CARD_OUT, MOVE } from "./motion";

/** One card of a column: `key` is its place's name — the same key keeps the same place whatever it shows. */
export type DaySlot = { key: string; node: ReactNode };

/**
 * «Сегодня» as a grid of zones (D-250), by the room the page has (app/desk/today.css):
 * - wide: «Линия дня» across, the band of three cells of one height — «Момент», «Заявки», «Дальше» —
 *   and under each its column: the work, the people, the day; «Лента дня» stands under the people,
 *   so the columns end near each other on a busy day (D-251);
 * - a laptop: the line, «Момент» beside «Дальше», «Заявки» across, then the work with «Лента дня»
 *   under it beside the people and the day;
 * - narrow (the task's panel took the room): one column in that order.
 * A card has one place: data never moves it to another zone. A block with nothing to say stays
 * where it is as one line (`Folded`), so a card that comes pushes only what is under it in its own
 * column — the band and the first rows of the columns never move. A card comes and goes by fading;
 * its neighbours slide to their places (no height is animated). The first showing in a tab plays one
 * wave over the zones; three minutes without a hand put what rings for ever to sleep.
 */
export function DayColumn({
  line,
  moment,
  pult,
  next,
  work,
  feed,
  people,
  day,
}: {
  /** «Линия дня»: the page's first row */
  line: ReactNode;
  /** the moment (or the launch, or the queue's failure): the band's first cell */
  moment: ReactNode;
  /** «Заявки»; null — the screen has no keypad (a head's day): the people start from the band's line */
  pult: ReactNode | null;
  /** «Дальше»: the door, the meeting of the moment, the nearest hour */
  next: ReactNode;
  /** the director's own lists and the words to him */
  work: readonly DaySlot[];
  /** «Лента дня»: the company's day — under the people on a wide page, under the work on a laptop; null — no feed */
  feed: ReactNode | null;
  /** the people and what was said to them all */
  people: readonly DaySlot[];
  /** the day by the clock and its figures: meetings and deadlines, the reports, the week */
  day: readonly DaySlot[];
}) {
  const arrive = useFirstArrival();
  const asleep = useDeepRest(DEEP_REST_MS, "hand");
  const hot = useHotLinks();
  return (
    <div ref={hot} className="day-side" data-pult={pult === null ? "none" : undefined} data-arrive={arrive ? "" : undefined} data-asleep={asleep ? "" : undefined} data-testid="today-day">
      <Cell area="line" wave={0}>
        {line}
      </Cell>
      <Cell area="moment" wave={1}>
        {moment}
      </Cell>
      {pult === null ? null : (
        <Cell area="pult" wave={2}>
          {pult}
        </Cell>
      )}
      <Cell area="next" wave={3}>
        {next}
      </Cell>
      {/* the work and the feed: one column on a laptop, two places of the grid on a wide page (today.css) */}
      <div className="day-left">
        <Stack area="work" wave={4} slots={work} />
        {feed === null ? null : (
          <Cell area="feed" wave={7}>
            {feed}
          </Cell>
        )}
      </div>
      <Stack area="people" wave={pult === null ? 2 : 5} slots={people} />
      <Stack area="day" wave={6} slots={day} />
    </div>
  );
}

/** A cell of the grid that holds one card: the card takes the cell's whole height. */
function Cell({ area, wave, children }: { area: string; wave: number; children: ReactNode }) {
  return (
    <div className="day-cell" data-area={area} style={{ "--wave": wave } as CSSProperties}>
      {children}
    </div>
  );
}

/**
 * A column of cards. The set of keys is what the layout depends on: a card that came or went moves
 * the ones under it; a minute's tick or a change of the page's width measures nothing.
 */
function Stack({ area, wave, slots }: { area: string; wave: number; slots: readonly DaySlot[] }) {
  const keys = slots.map((slot) => slot.key).join(" ");
  return (
    <div className="day-stack" data-area={area} style={{ "--wave": wave } as CSSProperties}>
      <LayoutGroup id={`today-${area}`}>
        <AnimatePresence initial={false} mode="popLayout">
          {slots.map((slot, index) => (
            <motion.div
              key={slot.key}
              layout="position"
              layoutDependency={keys}
              transition={MOVE}
              initial={CARD_FROM}
              animate={CARD_IN}
              exit={CARD_OUT}
              className="day-slot"
              data-slot={slot.key}
              style={{ "--slot": index } as CSSProperties}
            >
              {slot.node}
            </motion.div>
          ))}
        </AnimatePresence>
      </LayoutGroup>
    </div>
  );
}
