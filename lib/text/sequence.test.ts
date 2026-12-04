import { describe, expect, it } from "vitest";

import { containsSequence } from "./sequence";

describe("containsSequence — words in a row, for the echo guard and the vocabulary count", () => {
  it("finds the words only side by side and in order", () => {
    const phrase = ["марат", "отправь", "кп", "казазот"];
    expect(containsSequence(phrase, ["кп", "казазот"])).toBe(true);
    expect(containsSequence(phrase, ["марат"])).toBe(true);
    expect(containsSequence(phrase, ["марат", "кп"])).toBe(false);
    expect(containsSequence(phrase, ["казазот", "кп"])).toBe(false);
    expect(containsSequence(["кп"], ["кп", "казазот"])).toBe(false);
    expect(containsSequence(phrase, [])).toBe(true);
  });
});
