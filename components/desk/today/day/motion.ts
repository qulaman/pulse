/**
 * How «Сегодня» moves (D-250): one set of lengths and curves for everything Motion animates on the
 * screen, the same values as the desk's ruler in CSS (graphite.css: `--ease-snap`, `--ease-spring`;
 * scripts/desk-scale.ts: 80 / 140 / 200 / 320 / 480 ms). A part of the screen takes its transition
 * from here and never writes a raw duration or curve of its own.
 *
 * Only transform and opacity move: a thing that comes or goes is placed by layout once and the rest
 * slide to their new places (`layout="position"`), nothing animates its height frame by frame.
 */

/** `--ease-snap`: quick out of the start, soft into the place. */
export const EASE_SNAP = [0.2, 0.8, 0.2, 1] as const;
/** The way out: gathers speed and is gone. */
export const EASE_OUT_FAST = [0.4, 0, 1, 1] as const;

/** Seconds, for Motion's `duration`. */
export const T = { press: 0.08, tint: 0.14, layer: 0.2, sheet: 0.32, screen: 0.48 } as const;

/** A thing slides to its new place: a card under one that came, a row under one that left. */
export const MOVE = { type: "tween", duration: T.sheet, ease: EASE_SNAP } as const;

/** A card comes into a column, or leaves it. */
export const CARD_IN = { opacity: 1, y: 0, transition: { duration: T.sheet, ease: EASE_SNAP } } as const;
export const CARD_FROM = { opacity: 0, y: 8 } as const;
export const CARD_OUT = { opacity: 0, transition: { duration: T.tint, ease: EASE_OUT_FAST } } as const;

/** A row comes into a list, or leaves it. */
export const ROW_IN = { opacity: 1, y: 0, transition: { duration: T.layer, ease: EASE_SNAP } } as const;
export const ROW_FROM = { opacity: 0, y: -6 } as const;
export const ROW_OUT = { opacity: 0, transition: { duration: T.tint, ease: EASE_OUT_FAST } } as const;

/** What stands in a cell changes in place: the old goes up and out, the new comes from below. */
export const SWAP_FROM = { opacity: 0, y: 8 } as const;
export const SWAP_IN = { opacity: 1, y: 0, transition: { duration: T.layer, ease: EASE_SNAP } } as const;
export const SWAP_OUT = { opacity: 0, y: -8, transition: { duration: T.tint, ease: EASE_OUT_FAST } } as const;
