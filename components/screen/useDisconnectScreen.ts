"use client";

import { useState } from "react";

import { toast } from "@/components/ui/Toast";
import { useRevokeSessions, type Person } from "@/lib/people/queries";
import { DISCONNECT_OFFLINE, disconnectedWords } from "@/lib/tv/remote";

/**
 * «Отключить экран» of both remotes (D-265): every sign-in of the kiosk user goes — the same
 * `revoke_sessions` as «Выйти со всех устройств» on a person's card, and the base decides who may.
 * The wall notices by its own receipt and leaves for the sign-in screen (components/tv/useKiosk.ts).
 * No queue, as every command of the remote: without the network it says so (D-76 §3).
 */
export function useDisconnectScreen() {
  const revoke = useRevokeSessions();
  const [error, setError] = useState<string | null>(null);

  return {
    pending: revoke.isPending,
    error,
    clear: () => setError(null),
    run: (screen: Person, done: () => void) => {
      if (!navigator.onLine) {
        setError(DISCONNECT_OFFLINE);
        return;
      }
      setError(null);
      revoke.mutate(
        { id: screen.id },
        {
          onSuccess: ({ sessions }) => {
            toast(disconnectedWords(sessions));
            done();
          },
          // a request that never reached the server throws a TypeError with the browser's own words
          onError: (e) => setError(e instanceof TypeError ? DISCONNECT_OFFLINE : e.message),
        },
      );
    },
  };
}
