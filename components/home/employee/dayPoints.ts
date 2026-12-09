"use client";

import { useState, useSyncExternalStore } from "react";

/**
 * Points and the closed day (D-268). «+N» that has just come in is shown by the block that hears
 * the points (`MyDay` — the one `usePointsArrival` of a home) and flies into the header's counter by
 * the app's one flight (`PointsFlight`, D-165). On a day whose ring is closed the reward belongs to
 * the ring: the block of work gives the ring's corner as the pill's place (`setRingSlot`), and the
 * same pill is drawn there instead of by the points tile — so its copy leaves for the counter from
 * the closed ring. One pill, one flight, one listener; this file only carries the place across the
 * two blocks, which are memoised apart.
 *
 * The closing of the day itself is celebrated once the handed-in card has folded and the page
 * stands: by the ring when it is on view, and by the line of the state on top either way — the
 * block of work says the moment (`cheerDay`), the screen hands it to its words (`useDayCheer`).
 */

/** A value two blocks share without a common parent's render. */
function shared<T>(first: T) {
  let value = first;
  const listeners = new Set<() => void>();
  return {
    read: () => value,
    write: (next: T) => {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const slot = shared<HTMLElement | null>(null);
const noSlot = () => null;

/** The ring's corner for «+N» — a ref for the node there; it is on the page only while the day's ring is closed. */
export function setRingSlot(node: HTMLElement | null): void {
  slot.write(node);
}

/** Where «+N» is drawn on a closed day; null — by the points tile, as on any other day. */
export function useRingSlot(): HTMLElement | null {
  return useSyncExternalStore(slot.subscribe, slot.read, noSlot);
}

const cheers = shared(0);
const noCheer = () => 0;

/** The day has just closed and the page has settled: whoever says the state celebrates it once. */
export function cheerDay(): void {
  cheers.write(cheers.read() + 1);
}

/** The key of the day's celebrations — for `Verdict cheer`: each change of it plays one. */
export function useDayCheer(): number {
  return useSyncExternalStore(cheers.subscribe, cheers.read, noCheer);
}

type Arrival = { amount: number; key: number };

const madeUp = shared<Arrival>({ amount: 0, key: 0 });
const noArrival = () => madeUp.read();

/**
 * Points land as the socket would land them — for the sandbox and the checks, where no socket is
 * (`/dev/home`, «очки +5»). Nothing in the product calls it.
 */
export function landPoints(amount: number): void {
  madeUp.write({ amount, key: madeUp.read().key + 1 });
}

/** The live arrival (`usePointsArrival`) and the made-up one as one: whichever came last, under one key. */
export function useArrival(live: Arrival): Arrival {
  const made = useSyncExternalStore(madeUp.subscribe, madeUp.read, noArrival);
  const [last, setLast] = useState({ live: live.key, made: made.key, amount: 0 });
  // read in this very render: whoever plays on the key must find the amount that came with it
  const amount = last.live !== live.key ? live.amount : last.made !== made.key ? made.amount : last.amount;
  if (last.live !== live.key || last.made !== made.key) setLast({ live: live.key, made: made.key, amount });
  // the key seen at mount is the baseline for whoever plays on it
  return { amount, key: live.key + made.key };
}
