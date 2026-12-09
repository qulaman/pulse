"use client";

import { useEffect, useState } from "react";

/**
 * How many times the person has come back to the screen while it stays mounted (D-268): the tab is
 * shown again, the app is brought back from the background. A home reads itself anew on each visit —
 * what stood as «Главное сейчас» is picked again (`steadyFocus`) — and holds still in between.
 */
export function useVisits(): number {
  const [visits, setVisits] = useState(0);
  useEffect(() => {
    const seen = () => {
      if (document.visibilityState === "visible") setVisits((count) => count + 1);
    };
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, []);
  return visits;
}
