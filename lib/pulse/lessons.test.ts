import { describe, expect, it } from "vitest";

import { LEARNED_USES, SHOWS_CAP, nextLesson, teachable, type Lesson, type LessonCounts } from "./lessons";

const ALL: readonly Lesson[] = ["down", "up", "right"];
const fresh = (): LessonCounts => ({ down: { uses: 0, shown: 0 }, up: { uses: 0, shown: 0 }, right: { uses: 0, shown: 0 } });
const none = new Set<Lesson>();

describe("nextLesson — какой жест маскот показывает следующим (D-246)", () => {
  it("ничего не показано — начинает с «вниз»", () => {
    expect(nextLesson(ALL, fresh(), none)).toBe("down");
  });

  it("за один приход каждый жест один раз, по очереди: вниз, вверх, вправо, затем тишина", () => {
    const seen = new Set<Lesson>();
    const order: (Lesson | null)[] = [];
    for (let i = 0; i < 4; i++) {
      const way = nextLesson(ALL, fresh(), seen);
      order.push(way);
      if (way) seen.add(way);
    }
    expect(order).toEqual(["down", "up", "right", null]);
  });

  it("показанный реже идёт первым", () => {
    const counts = fresh();
    counts.down.shown = 3;
    counts.up.shown = 1;
    counts.right.shown = 2;
    expect(nextLesson(ALL, counts, none)).toBe("up");
  });

  it("сделанный дважды жест больше не показывается", () => {
    const counts = fresh();
    counts.down.uses = LEARNED_USES;
    expect(nextLesson(ALL, counts, none)).toBe("up");
    counts.down.uses = LEARNED_USES - 1;
    expect(nextLesson(ALL, counts, none)).toBe("down");
  });

  it("показанный до потолка жест оставлен в покое", () => {
    const counts = fresh();
    counts.down.shown = SHOWS_CAP;
    counts.up.shown = SHOWS_CAP;
    expect(nextLesson(ALL, counts, none)).toBe("right");
    expect(teachable(counts.down)).toBe(false);
  });

  it("без секретаря «вправо» не показывается", () => {
    const counts = fresh();
    counts.down.uses = LEARNED_USES;
    counts.up.uses = LEARNED_USES;
    expect(nextLesson(["down", "up"], counts, none)).toBeNull();
    expect(nextLesson(ALL, counts, none)).toBe("right");
  });

  it("всё освоено — показывать нечего", () => {
    const counts = fresh();
    for (const way of ALL) counts[way].uses = LEARNED_USES;
    expect(nextLesson(ALL, counts, none)).toBeNull();
  });
});
