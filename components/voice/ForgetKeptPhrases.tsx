"use client";

import { useEffect } from "react";

import { dropPhrase, listPhrases } from "@/lib/voice/kept";

/**
 * Voice is the director's alone (D-227): a head's phone may still hold a phrase said before that —
 * kept for the network (D-130), it would go to a server that now answers it «forbidden» and wait on
 * the phone for ever. The team's shell forgets them once, quietly: no replay, no pill, no toast.
 */
export function ForgetKeptPhrases({ userId }: { userId: string }) {
  useEffect(() => {
    let alive = true;
    void listPhrases(userId).then(async (phrases) => {
      for (const phrase of phrases) {
        if (!alive) return;
        await dropPhrase(phrase.id);
      }
    });
    return () => {
      alive = false;
    };
  }, [userId]);
  return null;
}
