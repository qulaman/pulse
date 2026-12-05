import { describe, expect, it } from "vitest";

import { handedIn, KEEP_LINK_MS, keepLinks, type HeldLink, type TvPhoto } from "./photos";
import { stageWord } from "./words";

// Friday, 20 November 2026, 14:00 in Aqtobe
const NOW = new Date("2026-11-20T09:00:00Z");

describe("handedIn — подпись фото", () => {
  it("сегодня — время, вчера — «вчера в», раньше — дата", () => {
    expect(handedIn({ at: "2026-11-20T09:22:00Z", done_at: null }, NOW)).toBe("готово в 14:22");
    expect(handedIn({ at: "2026-11-19T08:45:00Z", done_at: null }, NOW)).toBe("готово вчера в 13:45");
    expect(handedIn({ at: "2026-11-17T06:00:00Z", done_at: null }, NOW)).toBe("готово 17 ноября");
  });

  it("время сдачи отчёта важнее времени снимка", () => {
    expect(handedIn({ at: "2026-11-19T08:45:00Z", done_at: "2026-11-20T04:10:00Z" }, NOW)).toBe("готово в 09:10");
  });

  it("сутки по Актобе, а не по UTC", () => {
    // 20:30 UTC on the 19th = 01:30 on the 20th in Aqtobe: that is today
    expect(handedIn({ at: "2026-11-19T20:30:00Z" }, NOW)).toBe("готово в 01:30");
  });

  it("слово стадии — то же, что на доске и у человека (lib/tv/words.ts); без «сдано»", () => {
    for (const at of ["2026-11-20T09:22:00Z", "2026-11-19T08:45:00Z", "2026-11-17T06:00:00Z"]) {
      const caption = handedIn({ at, done_at: null }, NOW);
      expect(caption.startsWith(`${stageWord("done")} `)).toBe(true);
      expect(caption).not.toMatch(/сдан|принят/);
    }
  });
});

describe("keepLinks — фото, которое стена уже скачала, не скачивается заново", () => {
  const photo = (id: string, url: string): TvPhoto => ({
    id,
    url,
    task_id: "t",
    employee_id: "e",
    name: "Айгуль",
    title: null,
    at: "2026-11-20T09:00:00Z",
  });
  const MIN = 60_000;

  it("известное фото держит свою ссылку, пока ей нет 45 минут; новое берёт свою", () => {
    const held = new Map<string, HeldLink>();
    const first = keepLinks([photo("a", "a-1")], held, 0);
    expect(first.map((p) => p.url)).toEqual(["a-1"]);
    // ten minutes later the server signed the same photo anew, and a new one came
    const second = keepLinks([photo("a", "a-2"), photo("b", "b-2")], held, 10 * MIN);
    expect(second.map((p) => p.url)).toEqual(["a-1", "b-2"]);
    expect(keepLinks([photo("a", "a-5")], held, 40 * MIN)[0].url).toBe("a-1");
  });

  it("ссылка старше 45 минут меняется на свежую до того, как истечёт её час", () => {
    const held = new Map<string, HeldLink>();
    keepLinks([photo("a", "a-1")], held, 0);
    expect(keepLinks([photo("a", "a-6")], held, KEEP_LINK_MS)[0].url).toBe("a-6");
    // and the fresh one is kept from then on
    expect(keepLinks([photo("a", "a-7")], held, KEEP_LINK_MS + 10 * MIN)[0].url).toBe("a-6");
    // with refreshes every ten minutes a link on the wall is at most 45 + 10 minutes old: under its hour
    expect(KEEP_LINK_MS + 10 * MIN).toBeLessThan(60 * MIN);
  });

  it("ушедшие фото забываются, когда их ссылка состарилась", () => {
    const held = new Map<string, HeldLink>();
    keepLinks([photo("a", "a-1"), photo("b", "b-1")], held, 0);
    keepLinks([photo("b", "b-9")], held, KEEP_LINK_MS + MIN);
    expect([...held.keys()]).toEqual(["b"]);
  });
});
