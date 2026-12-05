import { describe, expect, it } from "vitest";

import { hmAt } from "@/lib/datetime/calendar";

import { aqtobeClock, msUntilNightReload } from "./clock";

describe("msUntilNightReload", () => {
  it("в 03:00 по Актобе ждёт час", () => {
    // 22:00 UTC = 03:00 Asia/Aqtobe следующего дня
    expect(msUntilNightReload(new Date("2026-09-16T22:00:00Z"))).toBe(3_600_000);
  });

  it("в 05:00 по Актобе ждёт до завтрашних 04:00", () => {
    expect(msUntilNightReload(new Date("2026-09-17T00:00:00Z"))).toBe(23 * 3_600_000);
  });
});

describe("hmAt on the wall", () => {
  it("показывает стенные часы Актобе, а не UTC, как Intl с hour: 2-digit", () => {
    expect(hmAt(new Date("2026-09-17T09:32:00Z"))).toBe("14:32");
    const intl = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Aqtobe", hour: "2-digit", minute: "2-digit" });
    for (const iso of ["2026-09-17T19:00:00Z", "2026-09-17T04:05:00Z", "2026-09-17T18:59:59Z"]) {
      expect(hmAt(new Date(iso))).toBe(intl.format(new Date(iso)));
    }
  });
});

describe("aqtobeClock", () => {
  it("часы Актобе, а не UTC", () => {
    expect(aqtobeClock(new Date("2026-09-17T20:15:07Z"))).toMatchObject({ h: 1, m: 15, s: 7 });
  });
});
