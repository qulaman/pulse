import { describe, expect, it } from "vitest";

import { standsInView } from "./view";

// a phone 852 px high whose bar at the foot starts at 760
const VIEW = { top: 0, bottom: 760 };

describe("standsInView — whether a move may be played to a box", () => {
  it("a tile on the screen receives the flight", () => {
    expect(standsInView({ top: 400, bottom: 480 }, VIEW)).toBe(true);
    expect(standsInView({ top: 0, bottom: 80 }, VIEW)).toBe(true);
  });
  it("a tile scrolled above the screen does not", () => {
    expect(standsInView({ top: -300, bottom: -220 }, VIEW)).toBe(false);
    // mostly gone: its middle is off the screen
    expect(standsInView({ top: -60, bottom: 20 }, VIEW)).toBe(false);
  });
  it("a tile under the bar at the foot, or below the screen, does not", () => {
    expect(standsInView({ top: 770, bottom: 850 }, VIEW)).toBe(false);
    expect(standsInView({ top: 730, bottom: 810 }, VIEW)).toBe(false);
    expect(standsInView({ top: 1200, bottom: 1280 }, VIEW)).toBe(false);
  });
  it("half over the edge still counts by its middle", () => {
    expect(standsInView({ top: 690, bottom: 770 }, VIEW)).toBe(true);
  });
  it("a box that is not laid out is nowhere", () => {
    expect(standsInView({ top: 0, bottom: 0 }, VIEW)).toBe(false);
  });
});
