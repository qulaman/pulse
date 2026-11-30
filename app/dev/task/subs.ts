/** The states of the subtask of a task passed down, for `/dev/task?sub=` (D-223). */
export const SUBS = ["sent", "accepted", "review", "done", "declined"] as const;
export type Sub = (typeof SUBS)[number];
