"use client";

import { memo, useState } from "react";

import { Badge, HomeIcon, RollNumber, type HomeIconName } from "@/components/home/kit";
import kit from "@/components/home/kit/kit.module.css";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import type { TeamFigures } from "@/lib/home/team/figures";
import type { Tone } from "@/lib/tasks/tone";
import type { SliceKey } from "./TeamSlices";

/** The grid of the row (`HeadHomeSkeleton` stands in the same columns): they follow their words — «На проверке» is the longest, «В работе» needs the least. */
const TILES_GRID = "grid grid-cols-[minmax(0,1.03fr)_minmax(0,1.02fr)_minmax(0,0.85fr)_minmax(0,1.1fr)] gap-1.5";

/**
 * The department in numbers (D-264) — each a segment of «Отдел»'s own status bar (`teamDesk`), so the
 * home and «Отдел» never argue. One row of four, the states of a task: what is late, what nobody has
 * taken, what is in hand, what is handed in — each with the sign of its state, a large number and its
 * word on one line. What waits for his decision is not a tile: its cards stand right over the row
 * under their own word and number. The row takes the height of one tile — the first screen is for
 * what waits for his tap, not for a sheet of counts. At zero a tile steps back and shows no figure:
 * the sign and the word alone, and «Просрочено» a green tick — a department with nothing late reads
 * as calm, not as dead noughts. The tiles count tasks only — how loaded the people are is said by
 * their own row. A number rolls and its tile gives one beat when it changes. Every tile opens the
 * list of what it counts; a tile with nothing in it is not a key.
 */
export const TeamTiles = memo(function TeamTiles({
  figures,
  onSlice,
}: {
  figures: TeamFigures;
  /** a tile's own list (`TeamSlices`) */
  onSlice: (key: SliceKey) => void;
}) {
  const slice = (key: SliceKey, count: number) => (count > 0 ? () => onSlice(key) : undefined);
  return (
    <section className={TILES_GRID} data-testid="head-tiles">
      <Tile icon="alarm" value={figures.late} label="Просрочено" tone="danger" zero="good" onPress={slice("late", figures.late)} testId="head-tile-late" />
      {/* grey while fresh, amber once somebody has not taken an order for long (the state map, D-194) */}
      <Tile icon="inbox" value={figures.untaken} label="Не приняты" tone={figures.untakenStale > 0 ? "warn" : "muted"} onPress={slice("untaken", figures.untaken)} testId="head-tile-untaken" />
      <Tile icon="work" value={figures.working} label="В работе" tone="ok" onPress={slice("working", figures.working)} testId="head-tile-working" />
      <Tile icon="review" value={figures.review} label="На проверке" tone="warn" onPress={slice("review", figures.review)} testId="head-tile-review" />
    </section>
  );
});

/**
 * One number of the row: the kit's tile in a narrow body — the sign of the state and the number on
 * one line, the word under them, never cut. Above zero it wears the colour of its state; at zero it
 * steps back — a hairline, the sign without its plate, no figure — and `zero="good"` puts a green
 * tick in the figure's place. The number stays mounted, so it rolls up from nought; the beat
 * restarts by its name.
 */
function Tile({ icon, value, label, tone, zero = "blank", onPress, testId }: { icon: HomeIconName; value: number; label: string; tone: Tone; zero?: "good" | "blank"; onPress?: () => void; testId: string }) {
  const live = value > 0;
  const blank = !live && zero === "blank";
  // three figures take the tile's whole width: the sign steps aside, the word under them says what they count
  const crowd = value > 99;
  const [seen, setSeen] = useState(value);
  const [beat, setBeat] = useState(0);
  if (seen !== value) {
    setSeen(value);
    setBeat((key) => key + 1);
  }
  const shared = {
    className: `${kit.tone} ${kit.tile} relative min-h-[80px] !justify-start !rounded-[18px] !px-1 !pb-2.5 !pt-2.5`,
    "data-tone": live ? tone : "muted",
    "data-testid": testId,
    "data-value": value,
    "data-zero": live ? undefined : "",
    "aria-label": `${label}: ${value}`,
  };
  const inner = (
    <>
      {/* the wash is the tile's own child: the beat's wrapper keeps a transform and would become its box */}
      {live ? <span className={kit.tint} aria-hidden /> : null}
      <span className={`flex h-full flex-col justify-between ${kit.bump}`} data-beat={beat === 0 ? undefined : beat % 2 === 1 ? "a" : "b"}>
        {/* with no figure the sign stands in the middle of its tile */}
        <span className={`relative flex h-8 items-center gap-0.5 pl-1 pr-1.5 ${blank || crowd ? "justify-center" : "justify-between"}`}>
          {crowd ? null : <Badge icon={icon} tone={live ? tone : "muted"} size={26} look={live ? "hollow" : "bare"} />}
          {!live && zero === "good" ? (
            <span className="flex items-center text-ok" data-testid="tile-calm">
              <HomeIcon name="check" size={24} weight={2.4} />
            </span>
          ) : (
            // at nought the figure is not shown: it only fades, mounted, and rolls up when the first one comes
            <span className={`text-[30px] font-bold leading-8 tracking-[-0.03em] transition-opacity duration-[400ms] ease-out ${kit.tileNumber} ${blank ? "absolute right-1.5" : ""}`} style={{ opacity: live ? 1 : 0 }} aria-hidden={!live || undefined} data-testid={live ? undefined : "tile-blank"}>
              <RollNumber value={value} />
            </span>
          )}
        </span>
        <span className={`mt-2 block whitespace-nowrap text-center text-[13px] font-medium leading-4 ${live ? "text-text/80" : "text-muted"}`} data-tile-label>
          {label}
        </span>
      </span>
      {onPress ? <HapticSwitch /> : null}
    </>
  );
  return onPress ? (
    <button type="button" onClick={onPress} {...shared}>
      {inner}
    </button>
  ) : (
    <div {...shared}>{inner}</div>
  );
}
