import { describe, expect, it } from "vitest";

import { sessionGoneOf, sessionGoneWords } from "./session-gone";

const NOW = Date.parse("2026-12-09T08:00:00Z");

describe("«Вход закончился» на экране входа (D-266)", () => {
  it("свежая пометка читается, с текстом и без", () => {
    expect(sessionGoneOf(JSON.stringify({ state: "kept", at: NOW - 5_000 }), NOW)).toBe("kept");
    expect(sessionGoneOf(JSON.stringify({ state: "gone", at: NOW - 5_000 }), NOW)).toBe("gone");
  });

  it("через полчаса пометка уже не говорится, мусор не читается", () => {
    expect(sessionGoneOf(JSON.stringify({ state: "kept", at: NOW - 31 * 60_000 }), NOW)).toBeNull();
    expect(sessionGoneOf("kept", NOW)).toBeNull();
    expect(sessionGoneOf(JSON.stringify({ state: "other", at: NOW }), NOW)).toBeNull();
    expect(sessionGoneOf(null, NOW)).toBeNull();
  });

  it("слова — по тому, сохранён ли текст", () => {
    expect(sessionGoneWords("kept")).toBe("Вход закончился — войдите снова. Текст сохранён");
    expect(sessionGoneWords("gone")).toBe("Вход закончился — войдите снова");
  });
});
