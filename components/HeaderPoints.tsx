"use client";

import { useState, useSyncExternalStore } from "react";

import { RollingNumber } from "@/components/ui/RollingNumber";
import { useBalance } from "@/lib/shop/queries";
import { pluralRu, POINTS_FORMS } from "@/lib/text/plural";

/**
 * The person's points under their name in the brand bar of Лента: the sum of the
 * transactions (принцип 4), live — an award or a shop hold changes it without a reload.
 * The line is there from the first paint, so the name above it never jumps.
 */
export function HeaderPoints({ userId }: { userId: string }) {
  const balance = useBalance(userId);
  return <PointsLine points={balance.data} />;
}

let holding = false;
let release: ReturnType<typeof setTimeout> | undefined;
const waiting = new Set<() => void>();
const subscribe = (listener: () => void) => {
  waiting.add(listener);
  return () => waiting.delete(listener);
};
const isHolding = () => holding;
const notHolding = () => false;

/**
 * «+N» is on its way into the counter: a rise of the number waits `ms` for it, so the counter rolls
 * as the copy lands and not before it (the balance itself is written and read as ever — only the
 * line's figure waits). Optional: a screen that does not call it has the counter change with the balance.
 */
export function holdPoints(ms: number): void {
  clearTimeout(release);
  release = setTimeout(() => {
    holding = false;
    waiting.forEach((listener) => listener());
  }, ms);
  if (holding) return;
  holding = true;
  waiting.forEach((listener) => listener());
}

/**
 * The line itself. A rise rolls up like a scoreboard, a fall just changes (D-165); «+N» from under
 * the face flies into it (`data-points-target`, `PointsFlight`). `/dev/points` draws it without a
 * balance to read.
 */
export function PointsLine({ points: balance }: { points: number | undefined }) {
  // the figure on the line: the balance — but a rise that comes while «+N» is still flying waits for its landing (`holdPoints`)
  const held = useSyncExternalStore(subscribe, isHolding, notHolding);
  const [stood, setStood] = useState(balance);
  const waits = held && stood !== undefined && balance !== undefined && balance > stood;
  if (!waits && stood !== balance) setStood(balance);
  const points = waits ? stood : balance;
  return (
    <span
      className="nums block text-right text-[12px] font-semibold leading-4"
      style={{ color: "var(--gold)" }}
      data-testid="header-points"
      data-points-target
    >
      {points === undefined ? (
        " "
      ) : (
        <>
          <RollingNumber value={points} /> {pluralRu(points, POINTS_FORMS)}
        </>
      )}
    </span>
  );
}
