import { describe, expect, it } from "vitest";

import { stepSpatial, type Box } from "./spatial";

const box = (key: string, left: number, top: number, width = 40, height = 40): Box => ({ key, left, top, width, height });

// the director on top; two columns: a head and two circles in each, a nested head under the first
const picture: Box[] = [
  box("boss", 300, 0, 120, 40),
  box("headA", 0, 100, 160, 30),
  box("a1", 0, 150),
  box("a2", 60, 150),
  box("nestedHead", 20, 260, 140, 30),
  box("headB", 300, 100, 160, 30),
  box("b1", 300, 150),
  box("b2", 360, 150),
];

describe("stepSpatial", () => {
  it("starts at the first box going forward and at the last going back", () => {
    expect(stepSpatial(picture, null, "right")).toBe("boss");
    expect(stepSpatial(picture, null, "down")).toBe("boss");
    expect(stepSpatial(picture, null, "up")).toBe("b2");
    expect(stepSpatial([], null, "down")).toBeNull();
  });

  it("→ walks the circles of a line, then crosses to the next column at the same height", () => {
    expect(stepSpatial(picture, "a1", "right")).toBe("a2");
    expect(stepSpatial(picture, "a2", "right")).toBe("b1");
    expect(stepSpatial(picture, "b1", "left")).toBe("a2");
    expect(stepSpatial(picture, "headA", "right")).toBe("headB");
  });

  it("↓ goes a level down in the same column, ↑ back up to the director", () => {
    expect(stepSpatial(picture, "boss", "down")).toBe("headB");
    // the circle right under the head's middle, then the nested department under the circles
    expect(stepSpatial(picture, "headA", "down")).toBe("a2");
    expect(stepSpatial(picture, "a1", "down")).toBe("nestedHead");
    expect(stepSpatial(picture, "nestedHead", "up")).toBe("a2");
    expect(stepSpatial(picture, "headB", "up")).toBe("boss");
  });

  it("stays put at the edge", () => {
    expect(stepSpatial(picture, "b2", "right")).toBe("b2");
    expect(stepSpatial(picture, "boss", "up")).toBe("boss");
  });
});
