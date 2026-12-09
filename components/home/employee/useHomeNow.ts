"use client";

import { useEffect, useMemo, useState } from "react";

import { nextEdgeMs } from "@/lib/home/countdown";
import { useNow } from "@/lib/useNow";

/** The longest sleep a browser's timer takes; an edge further off is caught by the minute clock long before. */
const MAX_TIMER_MS = 2_147_483_647;

/**
 * The clock of a home dashboard (D-264): the app's minute clock, and besides it a wake-up at every
 * moment the clock alone changes a card — a deadline passing, a deadline coming within a day,
 * within three hours, within each hour under that and every minute of the last one (`nextEdgeMs`).
 * The figures of a deadline count on their own clock;
 * on the minute clock alone the card under them would stay amber and say «до срока» for up to a
 * minute while they already count up. With this the stage, the colour, the words and the figures
 * turn together, with no reload.
 */
export function useHomeNow(tasks: readonly { deadline: string | null }[]): Date {
  const minute = useNow();
  const [woken, setWoken] = useState<Date | null>(null);
  const now = woken && woken.getTime() > minute.getTime() ? woken : minute;
  const edge = useMemo(() => nextEdgeMs(tasks.map((task) => task.deadline), now.getTime()), [tasks, now]);
  useEffect(() => {
    if (edge === null) return;
    const wait = edge - Date.now() + 1;
    if (wait > MAX_TIMER_MS) return;
    // a timer that fires a hair early still lands past the edge: the look has to turn, or nothing asks again
    const timer = setTimeout(() => setWoken(new Date(Math.max(Date.now(), edge + 1))), Math.max(0, wait));
    return () => clearTimeout(timer);
  }, [edge]);
  return now;
}
