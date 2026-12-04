"use client";

import { useEffect, useRef } from "react";

/**
 * A box that folds while `on` when the pointer goes down outside it (a list that folds on blur, a
 * panel on a tap away) keeps its room until that press is over: what was under the pointer stays
 * under it and the one click lands (live pass 2026-12-01). On the window, in capture: before the
 * fold. The returned ref goes on the box.
 */
export function useHoldRoom(on: boolean) {
  const room = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!on) return;
    const hold = (event: PointerEvent) => {
      const box = room.current;
      if (!box || box.contains(event.target as Node)) return;
      box.style.minHeight = `${box.offsetHeight}px`;
      const free = () => {
        window.removeEventListener("click", free, true);
        window.removeEventListener("pointercancel", free, true);
        requestAnimationFrame(() => {
          box.style.minHeight = "";
        });
      };
      window.addEventListener("click", free, true);
      window.addEventListener("pointercancel", free, true);
    };
    window.addEventListener("pointerdown", hold, true);
    return () => window.removeEventListener("pointerdown", hold, true);
  }, [on]);
  return room;
}
