import { describe, expect, it } from "vitest";

import { pyramidLayout } from "./pyramid";

const RULE = { minCol: 240, gap: 16 };

describe("pyramidLayout", () => {
  it("puts four columns on a 1440 screen's tree and three on 1280's", () => {
    const wide = pyramidLayout(1136, 9, RULE);
    const narrow = pyramidLayout(976, 9, RULE);
    expect(wide.mode === "rows" && wide.columns).toBe(4);
    expect(narrow.mode === "rows" && narrow.columns).toBe(3);
  });

  it("never draws wider than the box", () => {
    for (const width of [500, 976, 1136, 1333]) {
      const layout = pyramidLayout(width, 9, RULE);
      if (layout.mode !== "rows") continue;
      expect(layout.columns * layout.colWidth + (layout.columns - 1) * RULE.gap).toBeLessThanOrEqual(width);
      for (const row of layout.rows) expect(row.bar.left + row.bar.width).toBeLessThanOrEqual(width);
    }
  });

  it("rows of the full width, the short last one in the middle, joined by the trunk", () => {
    const layout = pyramidLayout(1136, 9, RULE);
    if (layout.mode !== "rows") throw new Error("rows expected");
    expect(layout.rows.map((row) => row.items.length)).toEqual([4, 4, 1]);
    expect(layout.rows.map((row) => row.trunk)).toEqual([true, true, false]);
    // even columns: the trunk runs down the middle gap and lands right on the lone last item
    expect(layout.trunkX).toBe(568);
    expect(layout.rows[2].centers[0]).toBe(568);
    expect(layout.rows[2].bar.width).toBe(0);
    // the first bar spans from the first column's middle to the last's
    expect(layout.rows[0].bar.left).toBe(layout.rows[0].centers[0]);
    expect(layout.rows[0].bar.left + layout.rows[0].bar.width).toBe(layout.rows[0].centers[3]);
  });

  it("with odd columns the trunk takes the gap left of the middle one, and the last bar reaches it", () => {
    const layout = pyramidLayout(976, 7, RULE);
    if (layout.mode !== "rows") throw new Error("rows expected");
    expect(layout.columns).toBe(3);
    const [first, , last] = layout.rows;
    // between the first and the middle column
    expect(layout.trunkX).toBeGreaterThan(first.centers[0]);
    expect(layout.trunkX).toBeLessThan(first.centers[1]);
    expect(last.items).toEqual([6]);
    expect(last.bar.left).toBeLessThanOrEqual(layout.trunkX);
    expect(last.bar.left + last.bar.width).toBeGreaterThanOrEqual(last.centers[0]);
  });

  it("one item hangs straight under the node, two share the width", () => {
    const one = pyramidLayout(1136, 1, RULE);
    expect(one.mode === "rows" && one.rows[0].centers[0]).toBe(568);
    const two = pyramidLayout(1136, 2, RULE);
    expect(two.mode === "rows" && two.colWidth).toBe(560);
  });

  it("a column too narrow for two stacks its children", () => {
    expect(pyramidLayout(272, 3, RULE).mode).toBe("stack");
    expect(pyramidLayout(272, 1, RULE).mode).toBe("rows");
    expect(pyramidLayout(0, 2, RULE).mode).toBe("stack");
  });
});
