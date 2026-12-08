/**
 * The counters of sound and touch for a smoke (D-204, D-147): what the page asked the phone to play
 * and to buzz, written down instead of played. `spyFeel` goes into a context before its first page:
 * `navigator.vibrate` becomes a list of patterns, and the audio context becomes one that plays
 * nothing and keeps the notes it was handed — so the switches of the person, the rule «the tap's
 * tick is silent after a pattern of its own» and the one audio of the app (`lib/sound`) run as they
 * are, and only the hardware is missing. A cue is named by the voice it was played with.
 *
 * `lib/sound` drops the same cue asked twice within 80 ms (`SAME_CUE_MS`), so two calls of one cue
 * from one tap are one entry here — as they are one sound to the ear.
 */
import type { BrowserContext, Page } from "playwright";

import { CUE_NAMES, CUES, VOICES, type VoiceName } from "../../lib/sound";

/** What the page played since the last `forget`: the patterns of vibration, the cues by name. */
export type Felt = { touches: number[][]; sounds: string[] };

/**
 * Plain JavaScript on purpose: the runner's wrappers for named functions do not exist in the page.
 * One play is one read of the context's clock (`schedule(ctx, notes, ctx.currentTime + …)`); the
 * notes written after it are that play's.
 */
const SPY = `(() => {
  if (window.__feel) return;
  const feel = { touches: [], plays: [] };
  window.__feel = feel;
  const vibrate = function (pattern) {
    feel.touches.push([].concat(pattern));
    return true;
  };
  try {
    Object.defineProperty(Navigator.prototype, "vibrate", { configurable: true, writable: true, value: vibrate });
  } catch {
    navigator.vibrate = vibrate;
  }
  const param = (first) => ({
    value: 0,
    setValueAtTime(value) {
      if (first) first(value);
      first = null;
      return this;
    },
    exponentialRampToValueAtTime() { return this; },
    linearRampToValueAtTime() { return this; },
    setTargetAtTime() { return this; },
    cancelScheduledValues() { return this; },
  });
  const node = (more) => Object.assign({ connect(next) { return next; }, disconnect() {}, start() {}, stop() {}, addEventListener() {}, removeEventListener() {} }, more);
  const note = (hz) => {
    const play = feel.plays[feel.plays.length - 1];
    if (play) play.push(Math.round(hz));
  };
  class SilentAudio {
    constructor() {
      this.state = "running";
      this.sampleRate = 48000;
      this.destination = node({});
    }
    get currentTime() {
      feel.plays.push([]);
      return performance.now() / 1000;
    }
    resume() { this.state = "running"; return Promise.resolve(); }
    suspend() { this.state = "suspended"; return Promise.resolve(); }
    close() { this.state = "closed"; return Promise.resolve(); }
    addEventListener() {}
    removeEventListener() {}
    createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
    createBufferSource() { return node({ buffer: null, loop: false }); }
    createBiquadFilter() { return node({ type: "lowpass", frequency: param(note), Q: param(null) }); }
    createOscillator() { return node({ type: "sine", frequency: param(note) }); }
    createGain() { return node({ gain: param(null) }); }
  }
  window.AudioContext = SilentAudio;
  window.webkitAudioContext = SilentAudio;
})();`;

/** The notes a voice writes, as the spy keeps them: its pitches in order. */
const signature = (hz: readonly number[]) => hz.join(",");
const BY_NOTES = new Map<string, VoiceName>((Object.keys(VOICES) as VoiceName[]).map((voice) => [signature(VOICES[voice].map((one) => Math.round(one.hz))), voice]));

/** The moment whose own voice this is («accept»), else the voice («nod»), else the pitches. */
function nameOf(hz: readonly number[]): string {
  const voice = BY_NOTES.get(signature(hz));
  if (!voice) return `?${signature(hz)}`;
  return CUE_NAMES.find((cue) => CUES[cue].voices[0] === voice) ?? voice;
}

/** Before the context's first page: every page of it counts instead of playing. */
export async function spyFeel(context: BrowserContext): Promise<void> {
  await context.addInitScript({ content: SPY });
}

export async function felt(page: Page): Promise<Felt> {
  const raw = await page.evaluate(() => {
    const feel = (window as unknown as { __feel?: { touches: number[][]; plays: number[][] } }).__feel;
    return feel ? { touches: feel.touches, plays: feel.plays } : null;
  });
  if (!raw) return { touches: [], sounds: [] };
  // a read of the clock with no note after it was somebody else's, not a play
  return { touches: raw.touches, sounds: raw.plays.filter((play) => play.length > 0).map(nameOf) };
}

export async function forget(page: Page): Promise<void> {
  await page.evaluate(() => {
    const feel = (window as unknown as { __feel?: { touches: number[][]; plays: number[][] } }).__feel;
    if (!feel) return;
    feel.touches.length = 0;
    feel.plays.length = 0;
  });
}

/** What `act` made the phone play: the counters are cleared, the act runs, the page is given `ms` to answer. */
export async function feltDuring(page: Page, act: () => Promise<unknown>, ms = 900): Promise<Felt> {
  await forget(page);
  await act();
  await page.waitForTimeout(ms);
  return felt(page);
}

/** «1 × [15] · accept» — for a check's detail. */
export function sayFelt(now: Felt): string {
  const touches = now.touches.length > 0 ? now.touches.map((pattern) => `[${pattern.join(",")}]`).join(" ") : "—";
  return `вибрация ${touches} · звук ${now.sounds.length > 0 ? now.sounds.join(" ") : "—"}`;
}
