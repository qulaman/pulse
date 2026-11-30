import { describe, expect, it } from "vitest";

import { announcementOfLine, etherToday, reachOf, splitEther } from "./ether";

describe("reachOf", () => {
  const team = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("counts who has read and names who has not", () => {
    expect(reachOf([{ user_id: "b" }], team)).toEqual({ seen: 1, of: 3, missing: [{ id: "a" }, { id: "c" }] });
  });

  it("counts a person once", () => {
    expect(reachOf([{ user_id: "a" }, { user_id: "a" }], team).seen).toBe(1);
  });

  it("does not count somebody who left: never «4 из 3»", () => {
    expect(reachOf([{ user_id: "a" }, { user_id: "b" }, { user_id: "c" }, { user_id: "gone" }], team)).toEqual({ seen: 3, of: 3, missing: [] });
  });

  it("has nothing to count without a team", () => {
    expect(reachOf([{ user_id: "a" }], [])).toEqual({ seen: 0, of: 0, missing: [] });
  });
});

describe("splitEther", () => {
  const now = new Date("2026-11-04T18:00:00Z");
  const items = [
    { id: "old", created_at: "2026-11-01T10:00:00Z" },
    { id: "night", created_at: "2026-11-04T17:00:00Z" },
    { id: "new", created_at: "2026-11-03T10:00:00Z" },
    { id: "later", created_at: "2026-11-04T17:30:00Z" },
  ];

  it("keeps the waiting apart, the soonest first, the rest newest first", () => {
    const parts = splitEther(items, { later: "2026-11-05T05:00:00Z", night: "2026-11-05T03:00:00Z" }, now);
    expect(parts.held).toEqual([
      { item: items[1], until: "2026-11-05T03:00:00Z" },
      { item: items[3], until: "2026-11-05T05:00:00Z" },
    ]);
    expect(parts.sent.map((item) => item.id)).toEqual(["new", "old"]);
  });

  it("does not hold what has already gone", () => {
    const parts = splitEther(items, { night: "2026-11-04T17:59:00Z" }, now);
    expect(parts.held).toEqual([]);
    expect(parts.sent).toHaveLength(4);
  });

  it("takes everything as sent while the outbox is not known", () => {
    expect(splitEther(items, undefined, now).held).toEqual([]);
  });
});

describe("etherToday", () => {
  // 23:00 Aqtobe, 2026-11-04
  const now = new Date("2026-11-04T18:00:00Z");
  const items = [
    { id: "yesterday", created_at: "2026-11-03T10:00:00Z" },
    { id: "morning", created_at: "2026-11-04T05:00:00Z" },
    { id: "noon", created_at: "2026-11-04T08:00:00Z" },
    { id: "night", created_at: "2026-11-04T17:30:00Z" },
  ];

  it("shows today's last, and counts the day's others", () => {
    expect(etherToday(items, {}, now)).toEqual({ pin: { item: items[3], until: null }, more: 2 });
  });

  it("puts the one waiting for the window first", () => {
    expect(etherToday(items, { night: "2026-11-05T03:00:00Z" }, now)).toEqual({ pin: { item: items[3], until: "2026-11-05T03:00:00Z" }, more: 2 });
  });

  it("has nothing to show on a day with no announcement: yesterday's is not today's news", () => {
    expect(etherToday([items[0]!], {}, now)).toEqual({ pin: null, more: 0 });
  });
});

describe("announcementOfLine", () => {
  const items = [
    { id: "a", created_at: "2026-11-04T05:00:00.400Z", transcript: "Завтра  планёрка\nв девять" },
    { id: "b", created_at: "2026-11-04T05:00:01.000Z", transcript: "Склад закрыт" },
    { id: "long", created_at: "2026-11-04T07:00:00Z", transcript: "я".repeat(200) },
  ];

  it("finds the announcement born with the line: the same moment, the same words squashed", () => {
    expect(announcementOfLine({ at: new Date("2026-11-04T05:00:00Z"), detail: "Завтра планёрка в девять" }, items)?.id).toBe("a");
    expect(announcementOfLine({ at: new Date("2026-11-04T05:00:00Z"), detail: "Склад закрыт" }, items)?.id).toBe("b");
  });

  it("takes words the wall has cut by their beginning", () => {
    expect(announcementOfLine({ at: new Date("2026-11-04T07:00:00Z"), detail: `${"я".repeat(119)}…` }, items)?.id).toBe("long");
  });

  it("finds none for another moment", () => {
    expect(announcementOfLine({ at: new Date("2026-11-04T09:00:00Z"), detail: "Склад закрыт" }, items)).toBeUndefined();
  });
});
