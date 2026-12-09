"use client";

import { useEffect, useState, type ReactNode } from "react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { notePausedCalls } from "@/lib/api/deadline";
import { keepQueries, restoreQueries } from "@/lib/offline/persist";
import { noteTurnedDown } from "@/lib/outbox";
import { registerServiceWorker } from "@/lib/offline/worker";
import { mutationRetryDelay, retryMutation, retryQuery } from "@/lib/query-retry";

/** A day: data brought back from the phone stays for the screens opened later (D-127). */
const KEEP_IN_MEMORY_MS = 86_400_000;

/** TanStack Query owns all server state (docs/FRONTEND.md "State management"). */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const created = new QueryClient({
      defaultOptions: {
        // a read is asked again once — never after 401/403: who asks does not change on a retry
        queries: { staleTime: 30_000, gcTime: KEEP_IN_MEMORY_MS, retry: retryQuery, refetchOnWindowFocus: false },
        // DoD «Оффлайн»: a tap without network waits, then lands once the phone is back —
        // only a dead network or a silent server is retried (the latter with growing pauses),
        // every other failure surfaces at once
        mutations: {
          networkMode: "offlineFirst",
          retry: retryMutation,
          retryDelay: mutationRetryDelay,
        },
      },
    });
    created.getMutationCache().subscribe((event) => {
      // a tap that paused without network is on its way again once it goes on — the card and the
      // queue's line say so from the same state (D-266, `callStateOf`)
      notePausedCalls(event);
      // a tap that failed was not taken: the queue's line does not say «Отправил» for it
      if (event.type === "updated" && event.action.type === "error") noteTurnedDown();
    });
    return created;
  });

  // The phone keeps the last data it saw and the app itself (D-127): the kept data comes back
  // once the page has hydrated (restoreQueries), and every change is kept again.
  useEffect(() => {
    let stopKeeping: (() => void) | null = null;
    let gone = false;
    // TanStack takes the network as up until an «offline» event — and a start without network
    // has none: the queue and the offline line would think they were online
    if (typeof navigator !== "undefined" && navigator.onLine === false) onlineManager.setOnline(false);
    void registerServiceWorker();
    // the wall (/tv, principle 10) polls all day and night and never starts from the phone's copy:
    // it keeps nothing — a snapshot write a few times a minute would only wear the stick's flash
    const path = window.location.pathname;
    if (path === "/tv" || path.startsWith("/tv/")) return;
    // kept only after the kept data is back — a save before it would drop other screens' data
    void restoreQueries(client).then((restored) => {
      if (!gone) stopKeeping = keepQueries(client, restored);
    });
    return () => {
      gone = true;
      stopKeeping?.();
    };
  }, [client]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
