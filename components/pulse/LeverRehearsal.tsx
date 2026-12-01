"use client";

import { animate, motion, type MotionValue } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { LESSONS, markShown, nextLesson, readLessons, type Lesson } from "@/lib/pulse/lessons";

/**
 * The mark rehearses its own pulls (D-246). Nothing is written about the gestures anywhere on Пульс:
 * a mark at rest is pulled by a pale trace of a finger — down, up, to the right — and answers it the
 * way it answers a real one: it gives, its pupil looks that way, and past the threshold it shows what
 * letting go would do. So the director has seen the very picture a pull of their own will make.
 *
 * One pull at a time, each way once per visit — the screen opened, or the app brought back to the
 * front: the first a moment after the screen comes to rest, the next ones a long pause apart, however
 * often the screen leaves its rest and returns to it in between; which ways are still shown at all — lib/pulse/lessons.ts. A finger
 * anywhere on the screen takes the mark back at once, and a pull cut short is not counted as shown. Nothing runs per frame here: timers between
 * the steps, the give is a motion value, the trace is one keyframe animation.
 */

/** The first rehearsal after the screen has come to rest. */
const FIRST_MS = 2_500;
/** Between two rehearsals of one visit: the rest must still read as rest. */
const GAP_MS = 16_000;
/** A hidden tab has nobody to show it to: look again this much later. */
const HIDDEN_RETRY_MS = 3_000;

/** The trace lands on the mark... */
const TOUCH_MS = 260;
/** ...pulls it this far, in this time... */
export const TRACE_TRAVEL_PX = 70;
const TRAVEL_MS = 620;
/** ...the way arms at this share of the travel (the real threshold is 44 px of a finger's way)... */
const ARM_AT = 0.72;
/** ...holds while the mark shows what letting go would do... */
const HOLD_MS = 1_250;
/** ...and lifts: the mark springs back. */
const LIFT_MS = 320;
const TOTAL_MS = TOUCH_MS + TRAVEL_MS + HOLD_MS + LIFT_MS;
const TRAVEL_EASE: [number, number, number, number] = [0.4, 0, 0.2, 1];

const TRACE_PX = 46;
const AXIS: Record<Lesson, { x: number; y: number }> = {
  down: { x: 0, y: 1 },
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
};

/**
 * What the rehearsal asks the mark to draw: `pull` — the trace has started to pull, the pupil looks
 * that way; `armed` — past the threshold, the mark shows the outcome; `lift` — let go, the mark is
 * itself again while the trace fades.
 */
export type Rehearsal = { dir: Lesson; phase: "touch" | "pull" | "armed" | "lift"; run: number };

export function useRehearsal({
  enabled,
  right,
  give,
  pullX,
  pullY,
  onPeek,
}: {
  /** the screen is at rest and nothing is said or asked on it */
  enabled: boolean;
  /** the pull to the right leads somewhere: the company has a secretary */
  right: boolean;
  /** how far the mark goes with the trace, px */
  give: number;
  /** the lever's own give — the same values a real finger moves */
  pullX: MotionValue<number>;
  pullY: MotionValue<number>;
  /** the secretary looks out while the mark is pulled to the right, as with a real finger */
  onPeek?: (peeking: boolean) => void;
}): Rehearsal | null {
  const [demo, setDemo] = useState<Rehearsal | null>(null);
  const demoRef = useRef<Rehearsal | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const travel = useRef<{ stop: () => void } | null>(null);
  // the ways already shown on this visit
  const seen = useRef(new Set<Lesson>());
  const runs = useRef(0);
  // when the last pull left the mark: the long pause is counted from it, whatever the screen did since
  const lastAt = useRef(0);

  // the app brought back to the front is a new visit
  useEffect(() => {
    const back = () => {
      if (!document.hidden) seen.current = new Set();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  // read when a timer fires, not when it was set
  const latest = useRef({ right, give, onPeek });
  useLayoutEffect(() => {
    latest.current = { right, give, onPeek };
  });

  const put = useCallback((next: Rehearsal | null) => {
    if (demoRef.current && !next) lastAt.current = Date.now();
    demoRef.current = next;
    setDemo(next);
  }, []);

  const forget = useCallback(() => {
    for (const timer of timers.current) clearTimeout(timer);
    timers.current = [];
    travel.current?.stop();
    travel.current = null;
  }, []);

  /** The trace is off the mark: the give goes back on the lever's spring, the secretary steps back. */
  const release = useCallback(() => {
    const was = demoRef.current;
    if (!was || was.phase === "lift") return;
    travel.current?.stop();
    travel.current = null;
    pullX.set(0);
    pullY.set(0);
    if (was.dir === "right") latest.current.onPeek?.(false);
  }, [pullX, pullY]);

  useEffect(() => {
    if (!enabled) return;
    const after = (ms: number, step: () => void) => {
      timers.current.push(setTimeout(step, ms));
    };
    // one pull, start to end; then the long pause and the next way
    const play = (way: Lesson) => {
      seen.current.add(way);
      runs.current += 1;
      const run = runs.current;
      put({ dir: way, phase: "touch", run });
      after(TOUCH_MS, () => {
        put({ dir: way, phase: "pull", run });
        const far = (way === "up" ? -1 : 1) * latest.current.give;
        travel.current = animate(way === "right" ? pullX : pullY, far, { duration: TRAVEL_MS / 1000, ease: TRAVEL_EASE });
        if (way === "right") latest.current.onPeek?.(true);
      });
      after(TOUCH_MS + TRAVEL_MS * ARM_AT, () => put({ dir: way, phase: "armed", run }));
      after(TOUCH_MS + TRAVEL_MS + HOLD_MS, () => {
        release();
        put({ dir: way, phase: "lift", run });
        // a pull nobody could see is not a pull shown
        if (!document.hidden) markShown(way);
      });
      after(TOTAL_MS, () => {
        put(null);
        timers.current = [];
        wait(GAP_MS);
      });
    };
    function wait(delay: number) {
      after(delay, () => {
        timers.current = [];
        if (document.hidden) {
          wait(HIDDEN_RETRY_MS);
          return;
        }
        const ways = latest.current.right ? LESSONS : LESSONS.filter((way) => way !== "right");
        const way = nextLesson(ways, readLessons(), seen.current);
        // null — every way has been shown on this visit, is known, or was shown often enough
        if (way) play(way);
      });
    }
    // the first pull of a visit comes soon; after one, the next keeps its distance from it
    const pause = () => (seen.current.size === 0 ? FIRST_MS : Math.max(FIRST_MS, GAP_MS - (Date.now() - lastAt.current)));
    wait(pause());
    // A finger anywhere is the boss: a rehearsal under way leaves the mark at once, and nothing is
    // rehearsed while the finger is down — a slow real pull must never meet a rehearsed one. The
    // pause starts again when the finger is gone. In the capture phase — before the lever's own
    // press reads the give
    const touched = () => {
      const cut = demoRef.current !== null;
      forget();
      release();
      if (cut) put(null);
    };
    const lifted = () => {
      forget();
      wait(pause());
    };
    window.addEventListener("pointerdown", touched, { passive: true, capture: true });
    window.addEventListener("pointerup", lifted, { passive: true, capture: true });
    window.addEventListener("pointercancel", lifted, { passive: true, capture: true });
    return () => {
      window.removeEventListener("pointerdown", touched, { capture: true });
      window.removeEventListener("pointerup", lifted, { capture: true });
      window.removeEventListener("pointercancel", lifted, { capture: true });
      forget();
      release();
      if (demoRef.current) put(null);
    };
  }, [enabled, pullX, pullY, forget, release, put]);

  return demo;
}

/**
 * The trace of a finger that pulls the mark: a pale thin circle, in the weight of the mark's own
 * line. It lands on the middle of the mark, goes the way of the pull, holds, lifts. Drawn in the
 * lever's box and not in the mark's: the mark gives a part of the way, the finger goes all of it.
 */
export function PullTrace({ dir }: { dir: Lesson }) {
  const x = AXIS[dir].x * TRACE_TRAVEL_PX;
  const y = AXIS[dir].y * TRACE_TRAVEL_PX;
  const landed = TOUCH_MS / TOTAL_MS;
  const pulled = (TOUCH_MS + TRAVEL_MS) / TOTAL_MS;
  const held = (TOUCH_MS + TRAVEL_MS + HOLD_MS) / TOTAL_MS;
  return (
    <motion.span
      aria-hidden
      data-testid="pull-trace"
      className="pointer-events-none absolute left-1/2 top-1/2 z-[2] rounded-full"
      style={{
        width: TRACE_PX,
        height: TRACE_PX,
        marginLeft: -TRACE_PX / 2,
        marginTop: -TRACE_PX / 2,
        border: "1.5px solid color-mix(in srgb, var(--text) 62%, transparent)",
        background: "color-mix(in srgb, var(--text) 13%, transparent)",
      }}
      initial={{ opacity: 0, scale: 1.45, x: 0, y: 0 }}
      animate={{ opacity: [0, 1, 1, 1, 0], scale: [1.45, 1, 1, 1, 1.35], x: [0, 0, x, x, x], y: [0, 0, y, y, y] }}
      transition={{ duration: TOTAL_MS / 1000, times: [0, landed, pulled, held, 1], ease: ["easeOut", TRAVEL_EASE, "linear", "easeOut"] }}
    />
  );
}
