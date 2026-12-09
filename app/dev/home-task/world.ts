import type { QueryClient } from "@tanstack/react-query";

import { homeWorldClient } from "../home/HomeSandbox";
import { headWorldClient } from "../home-head/HomeHeadSandbox";

/** Whose home the sandbox showed last: the task's screen opens in that day's cache. */
let who: "employee" | "head" = "employee";

export function pickWorld(next: "employee" | "head"): void {
  who = next;
}

/** The cache of the day the task was opened from; null after a reload on the task's own address. */
export function worldClient(): QueryClient | null {
  return who === "head" ? headWorldClient() : homeWorldClient();
}

/** Where a task of the made-up day opens: the app's own address needs a sign-in. */
export const SANDBOX_HOME = "/dev/home-task";
/** How long the task's layout holds its answer (the cookie's value, ms) — the session read of the real one. */
export const LAG_COOKIE = "home_task_lag";
