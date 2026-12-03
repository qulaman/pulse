import { describe, expect, it } from "vitest";

import type { CalendarEvent } from "@/lib/calendar/queries";
import type { TaskWithPeople } from "@/lib/tasks/queries";

import { minutesTo, nextUp, whenOf } from "./next-up";

// Thursday 3 Dec 2026, 14:12 in Aqtobe (UTC+5)
const NOW = new Date("2026-12-03T09:12:00Z");

const event = (id: string, starts_at: string, ends_at: string | null = null, more: Partial<CalendarEvent> = {}): CalendarEvent =>
  ({ id, title: `Встреча ${id}`, starts_at, ends_at, cancelled_at: null, participants: [], ...more }) as unknown as CalendarEvent;

const task = (id: string, deadline: string | null, status: TaskWithPeople["status"] = "accepted"): TaskWithPeople =>
  ({ id, title: `Задача ${id}`, deadline, status, assignee: { full_name: "Бекзат Муратов" }, author: null }) as unknown as TaskWithPeople;

const ids = (items: ReturnType<typeof nextUp>) => items.map((item) => (item.kind === "event" ? `e:${item.event.id}` : `t:${item.task.id}`));

describe("«Дальше» of the desk's «Сегодня» (D-250)", () => {
  it("meetings and deadlines in one row, the soonest first", () => {
    const items = nextUp(
      [event("late", "2026-12-04T05:00:00Z"), event("soon", "2026-12-03T09:30:00Z", "2026-12-03T10:30:00Z")],
      [task("due16", "2026-12-03T11:00:00Z"), task("due-tomorrow", "2026-12-04T13:00:00Z")],
      NOW,
    );
    expect(ids(items)).toEqual(["e:soon", "t:due16", "e:late", "t:due-tomorrow"]);
    expect(items[0].at.toISOString()).toBe("2026-12-03T09:30:00.000Z");
  });

  it("a meeting over, begun, cancelled or shown by the band itself is not ahead", () => {
    const over = event("over", "2026-12-03T06:00:00Z", "2026-12-03T07:00:00Z");
    // begun at 13:30 and still on beside the band's own: its hour is behind, it is not «дальше»
    const running = event("running", "2026-12-03T08:30:00Z");
    const cancelled = event("cancelled", "2026-12-03T10:00:00Z", null, { cancelled_at: "2026-12-03T05:00:00Z" });
    const band = event("band", "2026-12-03T09:20:00Z");
    expect(ids(nextUp([over, running, cancelled, band], [], NOW, band))).toEqual([]);
    expect(ids(nextUp([band], [], NOW, null))).toEqual(["e:band"]);
  });

  it("only deadlines still ahead of tasks in work: none, passed, handed in, closed or held are not", () => {
    const tasks = [
      task("none", null),
      task("passed", "2026-12-03T09:00:00Z"),
      task("review", "2026-12-03T12:00:00Z", "pending_review"),
      task("done", "2026-12-03T12:00:00Z", "done"),
      task("declined", "2026-12-03T12:00:00Z", "declined"),
      task("held", "2026-12-03T12:00:00Z", "scheduled"),
      task("sent", "2026-12-03T12:00:00Z", "sent"),
      task("rework", "2026-12-03T12:30:00Z", "rework"),
    ];
    expect(ids(nextUp([], tasks, NOW))).toEqual(["t:sent", "t:rework"]);
  });

  it("at the same minute the meeting comes first; a task met twice counts once", () => {
    const at = "2026-12-03T11:00:00Z";
    const twice = task("twice", at);
    expect(ids(nextUp([event("m", at)], [twice, twice], NOW))).toEqual(["e:m", "t:twice"]);
  });

  it("the hour on the Aqtobe clock, the day in words", () => {
    expect(whenOf(new Date("2026-12-03T11:00:00Z"), NOW)).toEqual({ day: "сегодня", hour: "16:00" });
    expect(whenOf(new Date("2026-12-04T04:30:00Z"), NOW)).toEqual({ day: "завтра", hour: "09:30" });
    // 19:30 UTC on Friday is half past midnight on Saturday in Aqtobe
    expect(whenOf(new Date("2026-12-04T19:30:00Z"), NOW)).toEqual({ day: "сб, 5 декабря", hour: "00:30" });
  });

  it("minutes to a thing ahead are whole and never zero", () => {
    expect(minutesTo("2026-12-03T09:30:00Z", NOW)).toBe(18);
    expect(minutesTo("2026-12-03T09:12:20Z", NOW)).toBe(1);
    expect(minutesTo(new Date("2026-12-03T09:00:00Z"), NOW)).toBe(1);
  });
});
