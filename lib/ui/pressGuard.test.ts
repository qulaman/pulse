import { describe, expect, it } from "vitest";

import {
  afterEcho,
  ECHO_MS,
  FINGER_PX,
  glassUntil,
  isEcho,
  nearBox,
  onGlass,
  placeAt,
  pressAt,
  QUIET_LIMIT_MS,
  quietEnd,
  SETTLE_MS,
  SHIELD_MS,
  SLOP_PX,
  SURFACE_MS,
  type Press,
} from "./pressGuard";

// «Принять» of an open card on a 393 px phone: 160 × 44 at (32, 360)
const BOX = { left: 32, top: 360, right: 192, bottom: 404 };
const press = (at: number): Press => pressAt(at, BOX);
const MIDDLE = { x: 112, y: 382 };
/** A block that stood on the screen long before the press. */
const OLD = -10_000;

/**
 * A finger on one place, as the guard meets it: each tap either swallowed (and carrying the quiet on)
 * or a press of its own. Returns the taps that went through.
 */
function drum(times: readonly number[], appearedAt = OLD): number[] {
  let last: Press | null = null;
  const went: number[] = [];
  for (const at of times) {
    if (last && isEcho({ at, ...MIDDLE, appearedAt }, last)) last = afterEcho(last, at);
    else {
      went.push(at);
      last = press(at);
    }
  }
  return went;
}

describe("isEcho", () => {
  it("never without a press before it", () => {
    expect(isEcho({ at: 5, ...MIDDLE, appearedAt: OLD }, null)).toBe(false);
  });

  it("swallows the second and third tap of a quick double or triple tap on the same place", () => {
    const last = press(1_000);
    expect(isEcho({ at: 1_070, ...MIDDLE, appearedAt: OLD }, last)).toBe(true);
    expect(isEcho({ at: 1_140, ...MIDDLE, appearedAt: OLD }, last)).toBe(true);
    expect(isEcho({ at: 1_220, ...MIDDLE, appearedAt: OLD }, last)).toBe(true);
    expect(isEcho({ at: 1_440, ...MIDDLE, appearedAt: OLD }, last)).toBe(true);
  });

  it("lets a deliberate second tap through a breath later", () => {
    const last = press(1_000);
    expect(isEcho({ at: 1_000 + SETTLE_MS, ...MIDDLE, appearedAt: OLD }, last)).toBe(false);
    expect(isEcho({ at: 2_200, ...MIDDLE, appearedAt: OLD }, last)).toBe(false);
  });

  it("lets a quick tap elsewhere through: only the pressed place settles", () => {
    const last = press(1_000);
    // «Доработать» beside it, the toast's «Отменить» far below
    expect(isEcho({ at: 1_200, x: 280, y: 382, appearedAt: OLD }, last)).toBe(false);
    expect(isEcho({ at: 1_200, x: 112, y: 760, appearedAt: OLD }, last)).toBe(false);
  });

  it("counts a finger's wobble as the same place", () => {
    const last = press(1_000);
    expect(isEcho({ at: 1_200, x: BOX.right + SLOP_PX, y: BOX.top - SLOP_PX, appearedAt: OLD }, last)).toBe(true);
    expect(isEcho({ at: 1_200, x: BOX.right + SLOP_PX + 1, y: 382, appearedAt: OLD }, last)).toBe(false);
  });

  it("a button that came up at once in the pressed one's place: quiet for the press's own window", () => {
    const last = press(1_000);
    // «Выдать снова» in «Принять»'s place 40 ms after the press
    expect(isEcho({ at: 1_100, ...MIDDLE, appearedAt: 1_040 }, last)).toBe(true);
    expect(isEcho({ at: 1_000 + SETTLE_MS - 1, ...MIDDLE, appearedAt: 1_040 }, last)).toBe(true);
    expect(isEcho({ at: 1_000 + SETTLE_MS, ...MIDDLE, appearedAt: 1_040 }, last)).toBe(false);
  });

  it("a block that came up 900 ms after the press: quiet its own first moments, then free", () => {
    const last = press(1_000);
    // the desk's next window came late, right under the pointer
    expect(isEcho({ at: 1_950, ...MIDDLE, appearedAt: 1_900 }, last)).toBe(true);
    expect(isEcho({ at: 1_900 + SURFACE_MS - 1, ...MIDDLE, appearedAt: 1_900 }, last)).toBe(true);
    expect(isEcho({ at: 1_900 + SURFACE_MS, ...MIDDLE, appearedAt: 1_900 }, last)).toBe(false);
  });

  it("lets a deliberate click through about a second later, even after a late window", () => {
    const last = press(1_000);
    // the next window came 650 ms after the press: a click at 1.1 s is a decision, not the echo
    expect(isEcho({ at: 2_100, ...MIDDLE, appearedAt: 1_650 }, last)).toBe(false);
    // and when it came 800 ms after: its own quiet is over by then too
    expect(isEcho({ at: 2_100, ...MIDDLE, appearedAt: 1_800 }, last)).toBe(false);
  });

  it("a block that stood there before the press keeps only the press's window", () => {
    const last = press(1_000);
    expect(isEcho({ at: 1_650, ...MIDDLE, appearedAt: 900 }, last)).toBe(true);
    expect(isEcho({ at: 1_700, ...MIDDLE, appearedAt: 900 }, last)).toBe(false);
  });
});

describe("the sliding quiet", () => {
  it("four taps on «Принять» at 0 / 250 / 500 / 800 ms: only the first — the fourth never reaches the 🔥 row", () => {
    expect(drum([0, 250, 500, 800])).toEqual([0]);
  });

  it("a drumming finger — six taps a quarter second apart — is one press", () => {
    expect(drum([0, 250, 500, 750, 1_000, 1_250])).toEqual([0]);
  });

  it("five taps on «Выдать снова» in 1.3 s (0 / 300 / 600 / 950 / 1300): one", () => {
    expect(drum([0, 300, 600, 950, 1_300])).toEqual([0]);
  });

  it("each swallowed tap carries the quiet on ECHO_MS from itself, no more", () => {
    // the last swallowed tap at 500: quiet till 900
    expect(drum([0, 500, 500 + ECHO_MS - 1])).toEqual([0]);
    expect(drum([0, 500, 500 + ECHO_MS])).toEqual([0, 500 + ECHO_MS]);
  });

  it("a deliberate tap after a pause still goes at once, with no tap to spare", () => {
    expect(drum([0, SETTLE_MS])).toEqual([0, SETTLE_MS]);
    expect(drum([0, 200, 1_200])).toEqual([0, 1_200]);
  });

  it("never deaf: a finger that never stops gets one press through every QUIET_LIMIT_MS", () => {
    const times = Array.from({ length: 15 }, (_, i) => i * 300);
    expect(drum(times)).toEqual([0, 2_100, 4_200]);
    expect(QUIET_LIMIT_MS).toBe(2_000);
  });

  it("an impatient «Принял» at 0 / 240 / 640 / 1010 / 1470 ms: one", () => {
    expect(drum([0, 240, 640, 1_010, 1_470])).toEqual([0]);
  });

  it("a quick deliberate series down a stack: a tap every 0.45 s goes once in 2 s, every 0.8 s — each", () => {
    expect(drum(Array.from({ length: 11 }, (_, i) => i * 450))).toEqual([0, 2_250, 4_500]);
    const slow = Array.from({ length: 6 }, (_, i) => i * 800);
    expect(drum(slow)).toEqual(slow);
  });

  it("a tap elsewhere is not the drumming finger, however close in time", () => {
    const last = afterEcho(press(0), 300);
    expect(isEcho({ at: 400, x: 300, y: 382, appearedAt: OLD }, last)).toBe(false);
  });
});

describe("the muted key", () => {
  it("is muted exactly while a tap on it would be swallowed: bright the moment the quiet ends", () => {
    const series = [press(0), afterEcho(press(0), 450), afterEcho(afterEcho(afterEcho(afterEcho(press(0), 450), 900), 1_350), 1_800)];
    for (const last of series) {
      const end = quietEnd(last);
      expect(isEcho({ at: end - 1, ...MIDDLE, appearedAt: OLD }, last)).toBe(true);
      expect(isEcho({ at: end, ...MIDDLE, appearedAt: OLD }, last)).toBe(false);
    }
    expect(series.map((last) => quietEnd(last))).toEqual([SETTLE_MS, 950, QUIET_LIMIT_MS]);
  });
});

// The hand-in sheet's «Выполнено» on a 393 × 852 phone, and the tab bar's «Профиль» beside it below
const DONE = { x: 196, y: 788 };
const PROFILE = { x: 353, y: 816 };

/**
 * Taps after a sheet closed at 0 by a press on `DONE`, as its glass meets them: each either on the
 * glass (and, in its place, carrying it on) or through to the page. Returns whether each was on the glass.
 */
function glass(taps: readonly { at: number; x: number; y: number }[]): boolean[] {
  const place = placeAt(DONE.x, DONE.y);
  let tappedAt: number | null = null;
  return taps.map((tap) => {
    const on = onGlass(0, glassUntil(0, tappedAt), place, tap);
    if (on && nearBox(place, tap.x, tap.y, 0)) tappedAt = tap.at;
    return on;
  });
}

describe("the glass after a sheet", () => {
  it("goes SHIELD_MS after it came when nobody taps it", () => {
    expect(glassUntil(1_000, null)).toBe(1_000 + SHIELD_MS);
  });

  it("taps at 272 and 489 ms in the closing press's place both land on it: it stays ECHO_MS past the last", () => {
    // 272 < 400: caught, the glass now goes at 772 — and the tap at 489 is caught too
    expect(glassUntil(0, 272)).toBe(272 + ECHO_MS);
    expect(489 < glassUntil(0, 272)).toBe(true);
    expect(glassUntil(0, 489)).toBe(489 + ECHO_MS);
    expect(glass([{ at: 272, ...DONE }, { at: 489, ...DONE }])).toEqual([true, true]);
  });

  it("never stays past QUIET_LIMIT_MS from its coming up", () => {
    expect(glassUntil(0, 1_900)).toBe(QUIET_LIMIT_MS);
  });

  it("«Выполнено» five times, then «Профиль» 0.45 s later: the echoes never reach the tab bar, «Профиль» opens at once", () => {
    const echoes = [250, 500, 750, 1_000].map((at) => ({ at, ...DONE }));
    // a wobbling finger below the button is still on it
    const wobble = { at: 1_100, x: DONE.x + 10, y: DONE.y + 14 };
    expect(glass([...echoes, wobble, { at: 1_550, ...PROFILE }])).toEqual([true, true, true, true, true, false]);
  });

  it("a tap elsewhere in the glass's first SHIELD_MS is caught but carries nothing on", () => {
    expect(glass([{ at: 200, ...PROFILE }, { at: SHIELD_MS, ...PROFILE }])).toEqual([true, false]);
  });

  it("drummed on its place, it keeps only that place: a tap anywhere else after SHIELD_MS goes through", () => {
    expect(glass([{ at: 300, ...DONE }, { at: 450, ...PROFILE }, { at: 600, ...DONE }, { at: 650, x: DONE.x + FINGER_PX + 1, y: DONE.y }])).toEqual([true, false, true, false]);
  });

  it("a sheet nobody pressed closed has no place: its glass only stands its SHIELD_MS", () => {
    expect(onGlass(0, glassUntil(0, null), null, { at: 300, ...DONE })).toBe(true);
    expect(onGlass(0, glassUntil(0, null), null, { at: SHIELD_MS, ...DONE })).toBe(false);
  });
});
