"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useIngestStore } from "@/lib/store/ingest";

import { CHEER_MS } from "./stage";

/** One full swing of `mascot-throw`: the face keeps throwing even if the server was faster. */
const THROW_MS = 1200;

/**
 * The face throwing the phrase in hand and its joy once the batch has landed (D-60 sixth, D-82).
 * The send answers in ~0.5 s, the throw takes 1.2 s: without holding the swing to its end the face
 * froze mid wind-up and the card never left the hand. The batch has landed (the store went from
 * «sending» to done): the face celebrates — after the swing, never over it. A failed send goes to
 * «error» and gets no confetti. `startThrow` keeps its identity for the screen's life.
 *
 * The swing's own end starts the joy, in one render: two timers set for the same moment could let a
 * frame fall between them, with the face back at rest (asleep, its eye shut) before it jumped.
 */
export function usePhraseThrow(): { throwing: boolean; cheering: boolean; startThrow: () => void } {
  const [throwing, setThrowing] = useState(false);
  const throwTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // the swing is in the air, and whether the batch has landed under it
  const inFlight = useRef(false);
  const landed = useRef(false);
  const [cheering, setCheering] = useState(false);
  const cheerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // the joy lasts `CHEER_MS`: the confetti are a single throw that lands inside it
  const cheer = useCallback(() => {
    setCheering(true);
    if (cheerTimer.current) clearTimeout(cheerTimer.current);
    cheerTimer.current = setTimeout(() => setCheering(false), CHEER_MS);
  }, []);
  useEffect(() => {
    const unsubscribe = useIngestStore.subscribe((current, previous) => {
      if (previous.stage !== "sending" || (current.stage !== "done" && current.stage !== "idle")) return;
      // landed under the swing — the swing's end celebrates; landed after it — at once
      if (inFlight.current) landed.current = true;
      else cheer();
    });
    return () => {
      unsubscribe();
      if (throwTimer.current) clearTimeout(throwTimer.current);
      if (cheerTimer.current) clearTimeout(cheerTimer.current);
    };
  }, [cheer]);
  const startThrow = useCallback(() => {
    setThrowing(true);
    inFlight.current = true;
    landed.current = false;
    if (throwTimer.current) clearTimeout(throwTimer.current);
    throwTimer.current = setTimeout(() => {
      // the end of the swing and the start of the joy are one render
      inFlight.current = false;
      setThrowing(false);
      if (landed.current) {
        landed.current = false;
        cheer();
      }
    }, THROW_MS);
  }, [cheer]);
  return { throwing, cheering, startThrow };
}
