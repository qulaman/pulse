"use client";

import { useSyncExternalStore } from "react";

import { parseSound, SOUND_KEY } from "@/lib/desk/signals";
import { audioUnlocked, keepAudioAwake, subscribeAudio, unlockAudio, withAudio } from "@/lib/sound";
import { storedChoice } from "@/lib/store/storedChoice";

/**
 * The desk's calls (D-175): a soft chime for a new request and the ring of «Охрана» until it is
 * taken — two WebAudio voices, no file, on the app's one audio context (`lib/sound`, D-204). A
 * browser plays nothing before the person has touched the page: the desk listens for the first
 * click or key and wakes the audio there (DeskShell), and until then a call is skipped, not
 * queued. «Без звука» is kept per browser; it is about other people's news — the sounds of the
 * person's own actions have their own switch (`soundOn`).
 */

export { keepAudioAwake, unlockAudio };

/** Whether the browser lets this page make sound yet. */
export function useAudioUnlocked(): boolean {
  return useSyncExternalStore(subscribeAudio, audioUnlocked, () => false);
}

/** A call may come out this late when the audio had to wake; later it would be about nothing. */
const CALL_LATE_MS = 1_500;

function tone(ctx: AudioContext, frequency: number, at: number, length: number, peak: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length + 0.05);
}

/** A new request: two soft notes going up, quieter than the wall's door chime. */
export function playChime(): void {
  try {
    withAudio((ctx) => {
      const at = ctx.currentTime + 0.03;
      tone(ctx, 880, at, 0.55, 0.11);
      tone(ctx, 1318.5, at + 0.15, 0.85, 0.09);
    }, CALL_LATE_MS);
  } catch {
    // no sound is no reason to disturb the desk
  }
}

/** One ring of «Охрана»: two short trills like an old telephone; DeskShell repeats it until taken. */
export function playRing(): void {
  try {
    withAudio((ctx) => {
      const at = ctx.currentTime + 0.03;
      for (const burst of [0, 0.62]) {
        for (let i = 0; i < 9; i += 1) tone(ctx, i % 2 ? 1046.5 : 1318.5, at + burst + i * 0.052, 0.07, 0.15);
      }
    }, CALL_LATE_MS);
  } catch {
    // the alarm still covers the screen and fills the tab
  }
}

/** How often the ring comes back while «Охрана» waits. */
export const RING_EVERY_MS = 3_000;

// ---- «Без звука», per browser ----------------------------------------------------------------

/** «on» / «off» as this browser was told; null — nothing chosen (`parseSound` gives the role's default). */
const deskSound = storedChoice<string | null>(SOUND_KEY, { parse: (value) => value, format: (value) => value });

export function writeDeskSound(on: boolean): void {
  deskSound.write(on ? "on" : "off");
}

/**
 * Whether a reminder the person set himself may chime (D-177): unless this browser was told «Без
 * звука» — the director's default silence is about other people's news, not his own «напомни».
 */
export function reminderSoundOn(): boolean {
  if (typeof window === "undefined") return false;
  return deskSound.read() !== "off";
}

/**
 * Whether this browser chimes and rings: on for the secretary, off for the director until chosen. A
 * head's desk (D-229) has one sound only — his meeting a quarter of an hour ahead (`MeetingRing`),
 * which rings unless this browser was told «Без звука» (`reminderSoundOn`): his switch says the same,
 * on until chosen (E-7), in the profile and in the shell alike.
 */
export function useDeskSound(role: "director" | "secretary" | "manager"): boolean {
  const kind = role === "director" ? "director" : "secretary";
  return useSyncExternalStore(
    deskSound.subscribe,
    () => parseSound(deskSound.read(), kind),
    () => false,
  );
}
