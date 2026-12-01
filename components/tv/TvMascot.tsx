"use client";

import { memo, type CSSProperties } from "react";

import { Mascot, type MascotAct, type MascotState } from "@/components/brand/Mascot";
import { useMascotActs } from "@/components/pulse/useMascotActs";
import { useMascotSeason } from "@/lib/mascot/useSeason";
import type { TvMood } from "@/lib/tv/voice";

import { useVhPx } from "./useKiosk";

/**
 * The mascot on the wall is the director's own face (owner, 2026-12-01), only large and silent: nobody taps a kiosk.
 * It shows the state the director's Пульс would show awake, told from the wall's data by `speechOf` (lib/tv/voice.ts):
 * reading and saying the news, glad of accepted work (gold), the megaphone of an announcement, a star for praise,
 * watchful when something cannot wait, calm, asleep in a quiet night. The words beside it are the scene's; the
 * face never names who or what is late (D-45) — it only watches.
 *
 * `tone` repaints the mark for a full-colour plane of a moment: on gold its gold goes ink, on the accent its accent
 * goes ink — a mark of the plane's own colour would vanish into it.
 *
 * The size is a fraction of the screen height: `Mascot` draws in pixels, and a wall may be 720p or 4K. The box
 * holds its size from the first frame, the mark comes after the measurement — the layout does not jump.
 */

/**
 * The mark on the wall does the small things a mark at rest does (D-82, D-119) — never the look after the
 * balls: the wall has none.
 */
const TV_SKIP: readonly MascotAct[] = ["orbit"];

/** The wall's moods (lib/tv/voice.ts); each is the mark's state of the same name. */
export type TvFace = TvMood;

const STATE: Record<TvFace, MascotState> = {
  calm: "calm",
  speaking: "speaking",
  happy: "happy",
  sleeping: "sleeping",
  alert: "alert",
  processing: "processing",
  announcing: "announcing",
  celebrating: "celebrating",
};

/** The plane the mark stands on: the wall's own, or a moment's full gold or full accent. */
export type TvMascotTone = "wall" | "gold" | "live";

/** Custom properties the mascot's drawing reads, set for its subtree only. */
const TONE: Record<TvMascotTone, CSSProperties | undefined> = {
  wall: undefined,
  // on a gold plane the mark is ink — its gold and its accent both, and what it cuts out in --bg takes the plane's colour
  gold: { "--gold": "var(--tv-ink)", "--accent": "var(--tv-ink)", "--bg": "var(--tv-points)" } as CSSProperties,
  // the mark is the accent: on an accent plane it is ink, and what it cuts out in --bg takes the plane's colour
  live: { "--accent": "var(--tv-ink)", "--bg": "var(--tv-live)" } as CSSProperties,
};

/** Memoised on its primitives: the scenes around it re-render every second with the clock. */
export const TvMascot = memo(function TvMascot({ mood, sizeVh, tone = "wall" }: { mood: TvFace; sizeVh: number; tone?: TvMascotTone }) {
  const size = useVhPx(sizeVh);
  const state = STATE[mood];
  const acts = useMascotActs(state, true, TV_SKIP);
  const season = useMascotSeason();

  return (
    <span
      className="relative block shrink-0"
      style={{ width: `${sizeVh}vh`, height: `${sizeVh}vh`, ...TONE[tone] }}
      data-testid="tv-mascot"
    >
      {size > 0 ? <Mascot state={state} size={size} act={acts.act} season={season} /> : null}
    </span>
  );
});
