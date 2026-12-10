"use client";

import { PresenceContext, usePresence } from "motion/react";
import { useContext, useEffect, useState, type CSSProperties, type ReactNode, type Ref } from "react";

import { LocalPresence } from "@/components/pulse/LocalPresence";
import type { OrbitId } from "@/components/pulse/OrbitBalls";

// the balls as they stand in the row, left to right — the side another ball is on. Пульс and Лента
// both keep this order; a screen with one of its own gives it (`order`)
const ROW_ORDER: readonly OrbitId[] = ["tasks", "messages", "ether", "calendar", "secretary", "rating"];
// how far the new content comes from — the card's own side padding, so nothing of it ever reaches
// past the card's scroller
const SWAP_SHIFT_PX = 16;
// the old content is gone in this long (panel-swap-out, orbit-balls.css); the new one shows right
// after it — they never stand one over the other
const SWAP_OUT_MS = 70;

/** +1 — the new ball is to the right of the old one in the row, −1 — to the left, 0 — nothing to go by. */
function sideOf(order: readonly OrbitId[], from: OrbitId | null, to: OrbitId | null): number {
  if (from === null || to === null) return 0;
  const a = order.indexOf(from);
  const b = order.indexOf(to);
  return a < 0 || b < 0 ? 0 : Math.sign(b - a);
}

/**
 * What an open ball shows inside its card, on Пульс and on Лента alike: another ball changes what is
 * in the card, not the card — the old content is gone in a blink (popLayout: the new one does not
 * wait for it, and nothing of it is left over the service lines), the new one shows once the old is
 * gone, so two «нет» lines never stand one over the other. Position only: a layout animation of its
 * size squashed the cards inside (D-178).
 *
 * The content turns the way the finger went. A ball to the right of the open one brings its content
 * in from the right while the old steps out to the left, and the other way round — the card reads as
 * one strip under the row of balls. Both ways are CSS keyframes of `translate` and `opacity`
 * (orbit-balls.css) on the compositor; AnimatePresence only keeps the old content for its way out.
 */
export function PanelSwap({ panel, order = ROW_ORDER, children }: { panel: OrbitId | null; /** the row's own order of balls, if it is not the usual one */ order?: readonly OrbitId[]; children: ReactNode }) {
  // which side the ball just opened is on. Adjusted during the render: the commit that swaps the
  // content already knows the side, for the new content (`side`) and for the old (`custom`)
  const [seen, setSeen] = useState<{ panel: OrbitId | null; side: number }>({ panel, side: 0 });
  if (seen.panel !== panel) setSeen({ panel, side: sideOf(order, seen.panel, panel) });
  return (
    <LocalPresence mode="popLayout" initial={false} custom={seen.side}>
      <SwapPane key={panel} panel={panel} side={seen.side}>
        {children}
      </SwapPane>
    </LocalPresence>
  );
}

/**
 * One ball's content in the card. A plain element — nothing of it is moved by script: it
 * comes in by a class, and leaves by another while AnimatePresence holds it (`usePresence`).
 */
function SwapPane({
  ref,
  panel,
  side,
  children,
}: {
  /** AnimatePresence `popLayout` measures the leaving content through it */
  ref?: Ref<HTMLDivElement>;
  panel: OrbitId | null;
  /** the side this content came in from */
  side: number;
  children: ReactNode;
}) {
  const presence = useContext(PresenceContext);
  const [present, safeToRemove] = usePresence();
  // what the card opened with simply stands in it (the card's own rise brought it); latched at mount —
  // on the way out AnimatePresence no longer says `initial`
  const [enters] = useState(() => presence !== null && presence.initial !== false);
  useEffect(() => {
    if (present) return;
    const timer = setTimeout(() => safeToRemove?.(), SWAP_OUT_MS);
    return () => clearTimeout(timer);
  }, [present, safeToRemove]);
  // leaving, it steps away from the side the new content comes from — said by the swap that sends it away
  const from = present ? side : typeof presence?.custom === "number" ? presence.custom : side;
  return (
    <div
      ref={ref}
      className={present ? (enters ? "panel-swap-in" : undefined) : "panel-swap-out"}
      style={{ "--swap-x": `${from * SWAP_SHIFT_PX}px` } as CSSProperties}
      data-testid="panel"
      data-panel={panel}
    >
      {children}
    </div>
  );
}

/** An open ball with nothing in it: one line in the middle of the card, saying what would bring something. */
export function EmptyPanel({ children }: { children: ReactNode }) {
  return <p className="py-4 text-center text-[16px] leading-[22px] text-muted">{children}</p>;
}
