"use client";

import { chunkOf, lazyPart } from "@/lib/lazy-part";
import { useSessionMe } from "@/lib/people/me";
import { useHydrated } from "@/lib/useHydrated";

/**
 * The replay itself, with the errands' modules (the kept requests, their toasts, the secretary's
 * catalogue): a chunk of its own, loaded on the director's phone only (D-255). Every other phone —
 * and every page, since this sits in the root layout — carries none of it. A chunk that does not come
 * (a lift, a new deploy) never takes the app down: nothing is drawn, the chunk is asked for again
 * (lib/lazy-part.ts), and the kept requests go once it is here.
 */
const Replay = lazyPart(
  chunkOf(() => import("@/lib/errands/pending")),
  ({ useErrandReplay }) =>
    function DirectorErrandReplay({ userId }: { userId: string }) {
      useErrandReplay(userId);
      return null;
    },
);

/**
 * Sends the requests to the secretary that the phone kept without network (D-106), from any
 * screen of the director: «Кофе» held in a lift lands the moment the phone finds a signal.
 * Only the director asks the secretary, so only the director's phone keeps such requests.
 */
export function ErrandReplay() {
  const me = useSessionMe().data;
  // after hydration only: nothing of it is in the server's page
  const hydrated = useHydrated();
  if (!hydrated || me?.role !== "director") return null;
  return <Replay userId={me.userId} />;
}
