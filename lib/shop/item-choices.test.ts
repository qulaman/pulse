import { describe, expect, it } from "vitest";

import { ITEM_ICONS, ITEM_PRICES } from "./format";

describe("ITEM_ICONS, ITEM_PRICES — one set of choices for the phone's editor and the desk's", () => {
  it("offers the desk's twelve icons on both, so an icon given on the desk is chosen on the phone too", () => {
    expect(ITEM_ICONS).toHaveLength(12);
    expect(ITEM_ICONS).toContain("📱");
    expect(ITEM_ICONS).toContain("🎫");
    expect(new Set(ITEM_ICONS).size).toBe(ITEM_ICONS.length);
    expect(ITEM_PRICES).toEqual([100, 200, 500, 1000, 2000]);
  });
});
