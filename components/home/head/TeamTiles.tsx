"use client";

import { memo } from "react";

import { StatTile } from "@/components/home/kit";
import type { TeamFigures } from "@/lib/home/team/figures";
import { pluralRu } from "@/lib/text/plural";

import type { SliceKey } from "./TeamSlices";

/**
 * The department in numbers (D-264) — each a segment of «Отдел»'s own status bar (`teamDesk`), so the
 * home and «Отдел» never argue. The first row is what may ask for him — what waits for his decision,
 * what is late, what nobody has taken; at zero each shows a green tick, so a calm department reads as
 * three ticks, not as three dead noughts. The second row is the work itself: in hand, and handed in.
 * The tiles count tasks only — how loaded the people are is said over their circles. A number rolls
 * and its tile gives one beat when it changes. A tile leads to what it counts: «Ждут решения» brings
 * the cards of the decisions under the thumb, every other opens the list of its own tasks; a tile
 * with nothing in it is not a key.
 */
export const TeamTiles = memo(function TeamTiles({
  figures,
  onDecisions,
  onSlice,
}: {
  figures: TeamFigures;
  /** «Ждут решения» brings the queue of decisions under the thumb */
  onDecisions: () => void;
  /** a tile's own list (`TeamSlices`) */
  onSlice: (key: SliceKey) => void;
}) {
  const slice = (key: SliceKey, count: number) => (count > 0 ? () => onSlice(key) : undefined);
  return (
    // the first column is a little wider: «Ждут решения» is the longest of the labels and is never cut
    <section className="grid grid-cols-[minmax(0,1.16fr)_minmax(0,1fr)_minmax(0,1fr)] gap-3" data-testid="head-tiles">
      {/* a label is read after the number over it: «1 ждёт решения», «1 не принята» */}
      <StatTile icon="decision" value={figures.decisions} label={pluralRu(figures.decisions, ["Ждёт решения", "Ждут решения", "Ждут решения"])} tone="warn" calls zero="good" onPress={figures.decisions > 0 ? onDecisions : undefined} testId="head-tile-decisions" />
      <StatTile icon="alarm" value={figures.late} label="Просрочено" tone="danger" zero="good" onPress={slice("late", figures.late)} testId="head-tile-late" />
      <StatTile
        icon="inbox"
        value={figures.untaken}
        label={pluralRu(figures.untaken, ["Не принята", "Не приняты", "Не приняты"])}
        // grey while fresh, amber once somebody has not taken an order for long (the state map, D-194)
        tone={figures.untakenStale > 0 ? "warn" : "muted"}
        zero="good"
        onPress={slice("untaken", figures.untaken)}
        testId="head-tile-untaken"
      />
      <div className="col-span-2 grid">
        <StatTile wide icon="work" value={figures.working} label="В работе" tone="ok" onPress={slice("working", figures.working)} testId="head-tile-working" />
      </div>
      <StatTile icon="review" value={figures.review} label="На проверке" tone="warn" onPress={slice("review", figures.review)} testId="head-tile-review" />
    </section>
  );
});
