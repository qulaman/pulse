"use client";

import { useCallback, useState } from "react";

import { firstLookOf, lookChosen, lookOnFreshRead, type FirstLook } from "@/lib/tasks/overview";

/**
 * The tab of a list's first look (D-173): `pick` — the tab the list as it stands now opens on;
 * `fresh` — the list has been read from the server since the screen opened (not only the phone's copy,
 * D-127). The first fresh read decides the tab again while the person has not picked one; `choose` —
 * the person's own pick, never overridden.
 */
export function useFirstLook<T>(pick: T, fresh: boolean): readonly [T, (tab: T) => void] {
  const [look, setLook] = useState<FirstLook<T>>(() => firstLookOf(pick, fresh));
  const next = lookOnFreshRead(look, fresh, pick);
  // derived state: the render that sees the fresh read settles it
  if (next !== look) setLook(next);
  const choose = useCallback((tab: T) => setLook((was) => lookChosen(was, tab)), []);
  return [next.tab, choose] as const;
}

/**
 * The list has been read from the server since the screen opened: its data is newer than the screen.
 * The phone’s copy (D-127) comes back with the time it was read, and a list cached earlier in the
 * session with its own — neither counts; the screen’s own read, a refetch or a live change does.
 */
export function useReadSinceOpen(dataUpdatedAt: number): boolean {
  const [opened] = useState(() => Date.now());
  return dataUpdatedAt >= opened;
}
