import { isNetworkError } from "@/lib/net";

import type { SubmitDailyReportInput } from "./types";

/** What of a submit's mutation the rule reads (TanStack's `MutationState`, narrowed). */
export type SubmitState = {
  status: "idle" | "pending" | "success" | "error";
  isPaused: boolean;
  failureReason: unknown;
  error: unknown;
  variables: unknown;
};

/**
 * Whether a report is handed in on the phone but not on the server yet — paused offline, retrying a
 * dead network, or given up on for this session while the outbox still keeps it (D-130). The latest
 * submit decides. `date` — the day on screen: a submit made for another day is not this day's
 * (D-266: yesterday's failed hand-in must not show «сдан» today); left out — any day. `kept` — whether
 * the outbox still holds a submit's key: one the outbox has let go (sent on a replay, refused, a day
 * old) is not waiting any more, whatever its old mutation says.
 */
export function submitWaiting(states: readonly SubmitState[], date: string | undefined, kept: (key: string) => boolean): boolean {
  const ofDay = date === undefined ? states : states.filter((state) => (state.variables as Partial<SubmitDailyReportInput> | undefined)?.date === date);
  const last = ofDay.at(-1);
  if (!last) return false;
  if (last.isPaused) return true;
  if (last.status === "pending") return isNetworkError(last.failureReason);
  if (last.status !== "error" || !isNetworkError(last.error)) return false;
  const key = (last.variables as Partial<SubmitDailyReportInput> | undefined)?.client_request_id;
  return typeof key === "string" && kept(key);
}
