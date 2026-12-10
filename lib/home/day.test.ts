import { describe, expect, it } from "vitest";

import { dayCaption, dayLeft, dayLeftTitle, dayProgress, isWeekend, weekOf } from "./day";

// Monday 7 December 2026, 11:00 in Aqtobe (UTC+5)
const NOW = new Date("2026-12-07T06:00:00Z");
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000).toISOString();
type Status = Parameters<typeof dayProgress>[0][number]["status"];
const task = (id: string, status: Status, deadline: string | null = null, completed: string | null = null) => ({ id, status, deadline, completed_at: completed });

describe("dayProgress — «сделано N из M» (D-264)", () => {
  it("handed in today against what today still asks for", () => {
    const progress = dayProgress(
      [
        task("in", "pending_review", at(3), at(-1)),
        task("done", "done", at(-20), at(-2)),
        task("today", "accepted", at(6)),
        task("late", "accepted", at(-30)),
        task("back", "rework", at(2), at(-3)),
        task("later", "accepted", at(72)),
        task("open", "accepted"),
      ],
      NOW,
    );
    expect(progress).toEqual({ done: 2, total: 5, share: 0.4, closed: false });
  });
  it("yesterday's hand-in accepted today is yesterday's", () => {
    expect(dayProgress([task("old", "done", at(-40), at(-20))], NOW)).toEqual({ done: 0, total: 0, share: 0, closed: false });
  });
  it("the day by the Aqtobe clock: 23:30 yesterday there is not today", () => {
    // 2026-12-06T18:30Z is 23:30 on the 6th in Aqtobe; 19:30Z is 00:30 on the 7th
    expect(dayProgress([task("a", "pending_review", null, "2026-12-06T18:30:00Z")], NOW).done).toBe(0);
    expect(dayProgress([task("a", "pending_review", null, "2026-12-06T19:30:00Z")], NOW).done).toBe(1);
  });
  it("closes when something was handed in and nothing at all is left in hand", () => {
    expect(dayProgress([task("in", "pending_review", at(3), at(-1)), task("gone", "done", at(-3), at(-2))], NOW)).toEqual({ done: 2, total: 2, share: 1, closed: true });
  });
  it("is not closed while any order is in hand, even one due later or with no deadline", () => {
    const handed = task("in", "pending_review", at(3), at(-1));
    expect(dayProgress([handed, task("later", "accepted", at(72))], NOW)).toEqual({ done: 1, total: 1, share: 1, closed: false });
    expect(dayProgress([handed, task("open", "accepted"), task("open2", "in_progress")], NOW).closed).toBe(false);
  });
  it("a new order due today is today's too; refused and recalled ones are not", () => {
    expect(dayProgress([task("new", "sent", at(5)), task("no", "declined", at(5)), task("gone", "revoked", at(5))], NOW)).toEqual({ done: 0, total: 1, share: 0, closed: false });
  });
  it("an order handed in a moment ago counts before the server's stamp comes", () => {
    expect(dayProgress([task("tap", "pending_review", at(72), null)], NOW)).toEqual({ done: 1, total: 1, share: 1, closed: true });
    // a closed one with no hand-in time says nothing about today
    expect(dayProgress([task("old", "done", at(-40), null)], NOW).done).toBe(0);
  });
  it("is not closed while an order waits to be taken or redone, even one due later", () => {
    const handed = task("in", "pending_review", at(3), at(-1));
    expect(dayProgress([handed, task("new", "sent", at(72))], NOW)).toEqual({ done: 1, total: 1, share: 1, closed: false });
    expect(dayProgress([handed, task("back", "rework", at(72))], NOW).closed).toBe(false);
    expect(dayProgress([handed, task("new", "sent")], NOW).closed).toBe(false);
  });
  it("counts an order once, whatever list it came from", () => {
    const row = task("in", "pending_review", at(3), at(-1));
    expect(dayProgress([row, { ...row }], NOW).done).toBe(1);
  });
  it("a return for rework is today's whenever it is due: the ring is not full over a card that says «Доработка»", () => {
    const handed = task("in", "pending_review", at(3), at(-1));
    const progress = dayProgress([handed, task("back", "rework", at(72)), task("later", "accepted", at(72))], NOW);
    expect(progress).toEqual({ done: 1, total: 2, share: 0.5, closed: false });
    expect(dayCaption(progress)).toBe("сдано на сегодня");
    expect(dayProgress([handed, task("back", "rework")], NOW).total).toBe(2);
  });
  it("late work of today keeps the ring open too", () => {
    const progress = dayProgress([task("in", "pending_review", at(3), at(-1)), task("late", "accepted", at(-2))], NOW);
    expect(progress.share).toBeLessThan(1);
    expect(dayCaption(progress)).toBe("сдано на сегодня");
  });
});

describe("dayLeft — what the ring's tap shows", () => {
  const tasks = [
    task("in", "pending_review", at(3), at(-1)),
    task("today", "accepted", at(6)),
    task("back", "rework"),
    task("late", "accepted", at(-30)),
    task("new", "sent", at(2)),
    task("later", "accepted", at(72)),
    task("open", "accepted"),
    task("gone", "revoked", at(1)),
  ];
  it("the orders the day asks for that are not handed in, the most pressing first", () => {
    expect(dayLeft(tasks, NOW).map((one) => one.id)).toEqual(["late", "new", "today", "back"]);
  });
  it("is exactly what the ring's «из M» has left", () => {
    const progress = dayProgress(tasks, NOW);
    expect(dayLeft(tasks, NOW)).toHaveLength(progress.total - progress.done);
    expect(dayLeft([...tasks, ...tasks.map((one) => ({ ...one }))], NOW)).toHaveLength(progress.total - progress.done);
  });
  it("nothing left — nothing to show", () => {
    expect(dayLeft([task("in", "pending_review", at(3), at(-1)), task("later", "accepted", at(72))], NOW)).toEqual([]);
  });
  it("the sheet's head counts them", () => {
    expect(dayLeftTitle(2)).toBe("На сегодня · осталось 2");
  });
});

describe("dayCaption — what the ring's «N из M» counts", () => {
  const handed = task("in", "pending_review", at(3), at(-1));
  it("names the count while today still asks for something", () => {
    expect(dayCaption(dayProgress([handed, task("today", "accepted", at(6))], NOW))).toBe("сдано на сегодня");
  });
  it("«всё сдано» only with nothing in hand", () => {
    expect(dayCaption(dayProgress([handed], NOW))).toBe("всё сдано");
    // «1 из 1» over two orders in work is not a closed day
    expect(dayCaption(dayProgress([handed, task("a", "accepted", at(72)), task("b", "accepted")], NOW))).toBe("на сегодня всё сдано");
    expect(dayCaption(dayProgress([handed, task("new", "sent", at(72))], NOW))).toBe("на сегодня всё сдано");
  });
  it("a day nothing is due on says so instead of «0 из 0»", () => {
    expect(dayCaption(dayProgress([task("later", "accepted", at(72))], NOW))).toBe("на сегодня сроков нет");
  });
  it("never says «всё сдано» while any order is open", () => {
    for (const status of ["sent", "rework", "accepted", "in_progress"] as const) {
      for (const deadline of [null, at(-30), at(3), at(72)]) {
        expect(dayCaption(dayProgress([handed, task("open", status, deadline)], NOW))).not.toBe("всё сдано");
      }
    }
  });
});

describe("weekOf — seven days from Monday with the deadlines on them", () => {
  const week = weekOf(
    [
      task("late", "accepted", "2026-12-07T04:00:00Z"), // today 09:00, gone
      task("soon", "accepted", "2026-12-07T12:00:00Z"), // today 17:00
      task("in", "pending_review", "2026-12-08T05:00:00Z"),
      task("far", "sent", "2026-12-11T05:00:00Z"),
      task("edge", "rework", "2026-12-13T18:59:00Z"), // Sunday 23:59
      task("next", "accepted", "2026-12-13T19:00:00Z"), // Monday of the next week
      task("done", "done", "2026-12-09T05:00:00Z"),
      task("none", "accepted"),
    ],
    NOW,
  );
  it("starts on Monday and marks today", () => {
    expect(week.map((day) => day.label)).toEqual(["пн", "вт", "ср", "чт", "пт", "сб", "вс"]);
    expect(week.map((day) => day.day)).toEqual([7, 8, 9, 10, 11, 12, 13]);
    expect(week.filter((day) => day.today).map((day) => day.ymd)).toEqual(["2026-12-07"]);
    expect(week.some((day) => day.past)).toBe(false);
  });
  it("puts each deadline on its Aqtobe day, in the deadline's own colour", () => {
    expect(week[0].dots).toEqual([
      { id: "late", tone: "danger" },
      { id: "soon", tone: "warn" },
    ]);
    expect(week[1].dots).toEqual([{ id: "in", tone: "ok" }]);
    expect(week[2].dots).toEqual([]);
    expect(week[4].dots).toEqual([{ id: "far", tone: "muted" }]);
    expect(week[6].dots).toEqual([{ id: "edge", tone: "muted" }]);
  });
  it("a Thursday's week still starts on its Monday, the days before are past", () => {
    const thursday = weekOf([], new Date("2026-12-10T06:00:00Z"));
    expect(thursday[0].ymd).toBe("2026-12-07");
    expect(thursday.map((day) => day.past)).toEqual([true, true, true, false, false, false, false]);
    expect(thursday[3].today).toBe(true);
  });
  it("knows the weekend", () => {
    expect(week.map((day) => isWeekend(day.ymd))).toEqual([false, false, false, false, false, true, true]);
  });
});

describe("the doer's work accepted by their head, the order above open (D-269)", () => {
  const accepted = (above_status: Status | null) => ({ ...task("a", "done", at(5), at(-2)), above_status, above_lane: "director" });

  it("is a green dot of the week, like work handed in; a closed chain leaves none", () => {
    expect(weekOf([accepted("pending_review")], NOW)[0]!.dots).toEqual([{ id: "a", tone: "ok" }]);
    expect(weekOf([accepted("rework")], NOW)[0]!.dots).toEqual([{ id: "a", tone: "ok" }]);
    expect(weekOf([accepted(null)], NOW)[0]!.dots).toEqual([]);
  });

  it("counts once on the ring, by its hand-in", () => {
    expect(dayProgress([accepted("pending_review"), { ...task("a", "pending_review", at(5), at(-2)) }], NOW)).toEqual({ done: 1, total: 1, share: 1, closed: true });
  });
});
