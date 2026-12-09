"use client";

import { useQuery } from "@tanstack/react-query";

import { fetchWithin, REQUEST_TIMEOUT_MS, SLOW_SERVER } from "@/lib/api/deadline";
import { refusedByWho } from "@/lib/query-retry";
import type { Me } from "@/lib/tasks/query-core";

/*
 * Who is signed in, as every reader of `["me"]` asks it: the profile the layout seeded (`RoleScope`,
 * `DeskScope`) or `/api/me`. One read and one key for `useMe` (lib/tasks/queries.ts), the people's
 * viewer, the live channels (lib/realtime: the session's company scopes every socket) and the settings'
 * source — this module imports nothing heavier than TanStack, so any of them may take it.
 */

/** `taskKeys.me()`, spelt out: lib/tasks reads lib/realtime, which reads this module. */
export const ME_KEY = ["me"] as const;

/** Five minutes: the profile changes by hand, and a change of one's own row reads it at once (`useOwnProfileLive`). */
export const ME_STALE_MS = 5 * 60_000;

export async function fetchMe(): Promise<Me> {
  // 20 s at most (D-266): a silent server is a failed read, asked again by `retryMe`, not a read on its way for ever
  const res = await fetchWithin("/api/me", { credentials: "include" }, REQUEST_TIMEOUT_MS, SLOW_SERVER);
  // the status rides on the error: a refusal of who asks is not asked again (`retryMe`)
  if (!res.ok) throw Object.assign(new Error(`me failed ${res.status}`), { status: res.status });
  return ((await res.json()) as { profile: Me }).profile;
}

/** The longest wait between two reads of a session that does not answer. */
const ME_RETRY_MAX_MS = 60_000;

/**
 * A failed read of who is signed in is asked again until it answers — 2 s, 4 s, 8 s … then once a
 * minute (D-255): every live socket waits for it (lib/realtime), and a screen nobody touches (the
 * wall at boot while its Wi-Fi comes up, a gateway answering 502 twice) must not stay deaf for hours.
 * Only a refusal of who asks (401, 403) stops it: asked again, it says the same.
 */
export function retryMe(_failureCount: number, error: unknown): boolean {
  return !refusedByWho(error);
}

export function retryMeDelay(failureCount: number): number {
  return Math.min(2_000 * 2 ** failureCount, ME_RETRY_MAX_MS);
}

/**
 * The signed-in profile, from the cache when the layout put it there; `enabled: false` only reads what
 * is cached. `staleTime` — how old this reader lets it be before asking again (the sockets never ask
 * again: a session keeps its company).
 */
export function useSessionMe(enabled = true, staleTime = ME_STALE_MS) {
  return useQuery({ queryKey: ME_KEY, queryFn: fetchMe, staleTime, enabled, retry: retryMe, retryDelay: retryMeDelay });
}
