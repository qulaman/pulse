"use client";

import { useEffect } from "react";

import { unlockAudio } from "@/lib/sound";

/**
 * The browser lets a page sound only after a click or a key: the first one wakes the audio — when
 * `may()` says this browser is to sound at all (the desk's rings of reminders and meetings).
 */
export function useAudioWake(may: () => boolean, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const wake = () => {
      if (may()) unlockAudio(true);
    };
    window.addEventListener("pointerdown", wake, true);
    window.addEventListener("keydown", wake, true);
    return () => {
      window.removeEventListener("pointerdown", wake, true);
      window.removeEventListener("keydown", wake, true);
    };
  }, [may, enabled]);
}
