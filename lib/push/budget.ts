/**
 * How long the sweep (`/api/push/sweep`) may give the push queue after its ticks. The function is
 * killed at its `maxDuration`; a kill in the middle of a batch leaves pushed rows unmarked, and
 * they go out again once their claim lapses. So the queue gets at most QUEUE_CAP_MS, and never
 * more than what is left before the kill minus SWEEP_MARGIN_MS — room for the pushes already in
 * flight (each ends within PUSH_TIMEOUT_MS of lib/push/send.ts) and the batch's last writes.
 *
 * Pure: the route passes its own `maxDuration` in, the vitest suite pins the arithmetic.
 */

/** The queue's own ceiling inside one sweep. */
export const QUEUE_CAP_MS = 40_000;

/** Kept free before the platform's kill: one push in flight (10 s) and the writes after it. */
export const SWEEP_MARGIN_MS = 15_000;

/** min(QUEUE_CAP_MS, deadline − elapsed), never below zero: zero means the queue waits for the next sweep or kick. */
export function queueBudgetMs(elapsedMs: number, maxDurationSec: number): number {
  const deadlineMs = maxDurationSec * 1000 - SWEEP_MARGIN_MS;
  return Math.max(0, Math.min(QUEUE_CAP_MS, deadlineMs - Math.max(0, elapsedMs)));
}
