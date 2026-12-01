"use client";

import { AnimatePresence, usePresence } from "motion/react";
import { useEffect, type AnimationEvent, type CSSProperties, type ReactNode } from "react";

/**
 * One thing in one place on the wall, changed in two moves: what stands there leaves whole, and only then the
 * next is mounted and comes in. The frame changes its scenes with it (`scene`), and the scenes — a page of people,
 * the holder of a place, a photo, the mark's words, a notice.
 *
 * `AnimatePresence` only keeps the order (the old one out, then the new one in) and never animates anything
 * itself: both moves are CSS animations of `transform` and `opacity` (tv-type.css), which the compositor runs
 * alone — mounting the next thing on the main thread cannot stutter them, and a re-render never replays them.
 *  - leaving: `.tv-swap-out` — a fade in 0.2 s; a scene (`.tv-scene`) lifts a little as it fades, 0.24 s;
 *  - coming: the content's own parts (`.tv-in` with `--tv-i`), or one fade of the whole when none is marked.
 *
 * `id` is what stands there: a new id plays the change, the same id only re-renders. `id === null` — nothing
 * stands there, and what did leaves the same way.
 */

/** The longest exit (`tv-scene-out`); a shell that never hears its animation end is let go a little after it. */
const OUT_MS = 240;

/**
 * What is mounted with no part marked `.tv-in` fades in whole. Decided once, as the shell lands in the page — parts
 * that come or go later never start the fade again.
 */
function markWhole(shell: HTMLDivElement | null): void {
  if (shell && !shell.querySelector(".tv-in")) shell.classList.add("tv-swap-whole");
}

export function TvSwap({
  id,
  scene = false,
  className = "",
  style,
  children,
  ...data
}: {
  id: string | number | null;
  /** A whole scene of the wall: its exit lifts as it fades. */
  scene?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  [data: `data-${string}`]: string | number | boolean | undefined;
}) {
  return (
    <AnimatePresence mode="wait">
      {id === null ? null : (
        <Shell key={id} scene={scene} className={className} style={style} data={data}>
          {children}
        </Shell>
      )}
    </AnimatePresence>
  );
}

function Shell({
  scene,
  className,
  style,
  data,
  children,
}: {
  scene: boolean;
  className: string;
  style?: CSSProperties;
  data: Record<string, string | number | boolean | undefined>;
  children: ReactNode;
}) {
  const [present, safeToRemove] = usePresence();
  useEffect(() => {
    if (present) return;
    // a hidden tab or a dropped event must not pin what is leaving on the wall
    const timer = setTimeout(() => safeToRemove?.(), OUT_MS + 120);
    return () => clearTimeout(timer);
  }, [present, safeToRemove]);
  const onEnd = (event: AnimationEvent<HTMLDivElement>) => {
    // the parts' own animations bubble up here: only the shell's exit lets it go
    if (!present && event.target === event.currentTarget) safeToRemove?.();
  };
  return (
    // transform + opacity and nothing else — the wall's perf contract (D-45)
    <div {...data} ref={markWhole} className={`tv-swap ${scene ? "tv-scene" : ""} ${present ? "" : "tv-swap-out"} ${className}`} style={style} onAnimationEnd={onEnd}>
      {children}
    </div>
  );
}
