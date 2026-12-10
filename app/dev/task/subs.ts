/** The states of the subtask of a task passed down, for `/dev/task?sub=` (D-223) — the five steps of «Делегирована» and the work accepted (D-269). */
export const SUBS = ["sent", "accepted", "rework", "review", "declined", "done"] as const;
export type Sub = (typeof SUBS)[number];

/**
 * The subtask read by its doer, for `/dev/task?doer=` (D-269, table 1.2 of the wave): handed in; accepted by
 * the head while the director checks the order; the order sent back above; the chain settled.
 */
export const DOERS = ["handed", "review", "returned", "settled"] as const;
export type Doer = (typeof DOERS)[number];
