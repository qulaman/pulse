import { afterEach, describe, expect, it, vi } from "vitest";

import { cryptoInt } from "./random";

afterEach(() => vi.restoreAllMocks());

describe("cryptoInt", () => {
  it("stays in [0, n)", () => {
    for (let i = 0; i < 500; i++) {
      const value = cryptoInt(13);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(13);
    }
  });

  it("draws again past the last whole lap of n — no value leans (the password's letters too)", () => {
    // 2³² = 330 382 099 · 13 + 9: the nine highest draws would fall on 0…8 once more
    const draws = [0xffff_ffff, 0xffff_fff7, 27];
    vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation((buf) => {
      (buf as Uint32Array)[0] = draws.shift()!;
      return buf;
    });
    expect(cryptoInt(13)).toBe(27 % 13);
    expect(draws).toEqual([]);
  });
});
