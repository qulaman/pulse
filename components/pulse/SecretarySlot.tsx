"use client";

import { animate, motion, useMotionValue, useMotionValueEvent, usePresence, useTransform, type MotionValue } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";

import { DESK_H, DESK_W } from "@/components/pulse/SecretaryDesk";
import { springs } from "@/lib/design/tokens";

// The secretary's place on the waiting screen and the way it comes and goes.

/** The tight spring the secretary follows the pulling finger with: it keeps up with the finger. */
const FOLLOW = { type: "spring", stiffness: 700, damping: 40 } as const;
/** How far the mark leans to the big face half-way out, degrees: the lean is the look round the edge, and the bow of leaving. */
const LEAN_DEG = 10;
/** Looked out with no finger to follow (a lever that gives no `pull`): half-way, leaning. */
const PEEK_STILL = 0.5;

/**
 * How far out the secretary stands while the mark is only being pulled, 0 — hidden … 1 — in its
 * place: it shows at the edge with the first of the pull and comes on with the finger; a pull far
 * enough to call it (`pull` at 1 — the lever's tick in the hand) brings it one step nearer, so
 * letting go is seen coming.
 */
function peekOut(pull: number | null): number {
  if (pull === null) return PEEK_STILL;
  const along = Math.min(1, Math.max(0, pull));
  return 0.32 + 0.3 * along + (along >= 1 ? 0.1 : 0);
}

/**
 * The secretary's place right of the face, and how it gets there (D-212). One number says how far
 * out it is, and the whole pose is read off that number: the slide from the right edge, the lean to
 * the big face — most half-way, none in place — the size and the fade at the edge. So the same
 * picture serves every way in and out:
 *
 *   pulled    while the mark is pulled to the right the secretary leans out from the edge as far as
 *             the finger has gone, on a tight spring (`FOLLOW`);
 *   called    let go far enough, tapped, or busy with a request — it steps out to its place on
 *             `springs.alive` (it is alive: a hair past the place and back) and straightens up;
 *   sent off  nothing of the director's left — it backs out to the right with a bow, in a quarter
 *             of a second at most (the way out is shorter than the way in), sooner from half-way.
 *
 * The child of a `LocalPresence`, with a `key`: it leaves by its own animation and only then lets
 * itself be removed. One motion value on two nodes, `transform` and `opacity` only; nothing runs
 * while it stands.
 */
export function SecretarySlot({
  at,
  slide,
  held,
  pull,
  aside,
  children,
}: {
  /** px from the middle of the face to the top-left corner of the secretary's box */
  at: { x: number; y: number };
  /** how far to the right it starts from and leaves to, px */
  slide: number;
  /** it has a reason to stand in its place: called, or busy; false — it is only looked for (the pull) */
  held: boolean;
  /** how far the pull to the right has gone, 0…1 of the way that calls it — the lever's; absent, it looks out half-way */
  pull?: MotionValue<number>;
  /** what stands under it and only slides with it, never leans («Не беспокоить?») */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const [present, safeToRemove] = usePresence();
  const out = useMotionValue(0);
  // a lever that gives no pull: a value that never changes stands in for it
  const still = useMotionValue(0);
  const x = useTransform(out, (v) => (1 - v) * slide);
  const opacity = useTransform(out, (v) => Math.min(1, Math.max(0, v / 0.3)));
  const rotate = useTransform(out, (v) => -LEAN_DEG * Math.sin(Math.PI * v));
  const scale = useTransform(out, (v) => 0.9 + 0.1 * v);

  // the presence's own word that it may go, kept for the end of the way out
  const done = useRef(safeToRemove);
  useEffect(() => {
    done.current = safeToRemove;
  });

  useEffect(() => {
    if (!present) {
      // the way out: quicker than the way in, and quicker still from half-way
      let live = true;
      const leave = animate(out, 0, { duration: 0.12 + 0.12 * Math.min(1, Math.max(0, out.get())), ease: [0.4, 0, 1, 1] });
      void leave.then(() => {
        if (live) done.current?.();
      });
      return () => {
        live = false;
      };
    }
    if (held) animate(out, 1, springs.alive);
    else animate(out, peekOut(pull ? pull.get() : null), FOLLOW);
  }, [present, held, pull, out]);

  // the finger moves: the secretary comes on or draws back with it, as long as only the pull holds it
  useMotionValueEvent(pull ?? still, "change", (latest) => {
    if (present && !held) animate(out, peekOut(latest), FOLLOW);
  });

  return (
    <motion.div
      className="absolute left-1/2 top-1/2 z-20"
      style={{ marginLeft: at.x, marginTop: at.y, width: DESK_W, height: DESK_H, x, opacity }}
      data-testid="desk-slot"
    >
      {/* the lean and the size turn about the foot of the mark, where the bow tie is */}
      <motion.div style={{ rotate, scale, transformOrigin: "50% 100%" }}>{children}</motion.div>
      {aside}
    </motion.div>
  );
}
