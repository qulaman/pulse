import { describe, expect, it } from "vitest";

import { branchTodayWords } from "@/lib/daily-report/hand";

import { burningFigure, burningNote, burningWords, nudgeTargets, ratingFigure, reachFigure, reachWords, remindGap, remindGapWords, reportDebtors, reportsFigure } from "./signals";

const day = (totals: Partial<{ submitted: number; pending: number; missed: number; excused: number }>, workday = true) => ({
  workday,
  totals: { submitted: 0, pending: 0, missed: 0, excused: 0, ...totals },
});

describe("reportsFigure", () => {
  it("is the very sum the row of «Отчёты» says", () => {
    const today = day({ submitted: 3, pending: 4, missed: 1 });
    const figure = reportsFigure(today);
    expect(figure).toMatchObject({ submitted: 3, due: 8, done: false, off: false });
    expect(figure?.share).toBeCloseTo(3 / 8);
    expect(branchTodayWords(today)).toBe(`сдали ${figure?.submitted} из ${figure?.due}`);
  });

  it("everybody in — done", () => {
    expect(reportsFigure(day({ submitted: 5 }))).toMatchObject({ done: true, share: 1 });
  });

  it("a day off asks for nothing; a day that did not come, or with nothing due, has no tile", () => {
    expect(reportsFigure(day({ submitted: 1 }, false))).toMatchObject({ off: true, due: 0 });
    expect(reportsFigure(undefined)).toBeNull();
    expect(reportsFigure(day({}))).toBeNull();
    expect(branchTodayWords(day({}))).toBeNull();
  });
});

describe("reachFigure", () => {
  const people = [
    { id: "a", name: "Айгуль Сейтказиева" },
    { id: "b", name: "Стас Ковалев" },
    { id: "c", name: "Мади Каримов" },
  ];

  it("names whom pushes do not reach, in the people's order", () => {
    const figure = reachFigure(people, new Set(["c", "a"]));
    expect(figure?.missing.map((person) => person.id)).toEqual(["a", "c"]);
    expect(figure?.ok).toBe(false);
    expect(reachWords(figure!)).toBe("2 без уведомлений");
    expect(reachWords(reachFigure(people, new Set(["b"]))!)).toBe("1 без уведомлений");
  });

  it("everybody reached", () => {
    const figure = reachFigure(people, new Set());
    expect(figure).toMatchObject({ ok: true, total: 3 });
    expect(reachWords(figure!)).toBe("доходят всем");
  });

  it("a read that is not there, or nobody to count — no tile", () => {
    expect(reachFigure(people, undefined)).toBeNull();
    expect(reachFigure([], new Set())).toBeNull();
  });
});

describe("ratingFigure", () => {
  const row = (user_id: string, points: number, rank: number, is_me = false) => ({ user_id, display_name: user_id, points, rank, is_me });

  it("the leaders with points, the best first, and the head's own place", () => {
    const figure = ratingFigure([row("d", 0, 4), row("b", 120, 2), row("me", 60, 3, true), row("a", 180, 1), row("e", 40, 5)]);
    expect(figure?.top.map((one) => one.id)).toEqual(["a", "b", "me"]);
    expect(figure?.mine).toEqual({ place: 3, points: 60 });
    expect(figure?.total).toBe(400);
  });

  it("a week with no points is a figure with nobody in it", () => {
    expect(ratingFigure([row("a", 0, 1), row("me", 0, 2, true)])).toEqual({ top: [], mine: null, total: 0 });
  });

  it("no read — no tile", () => {
    expect(ratingFigure(undefined)).toBeNull();
  });
});

describe("burningFigure", () => {
  // 11:00 in Aqtobe on the 7th: today ends at 19:00Z, tomorrow at 19:00Z of the 8th
  const NOW = new Date("2026-12-07T06:00:00Z");
  const due = (id: string, deadline: string | null, status: "sent" | "accepted" | "rework" | "pending_review" | "declined" | "scheduled" | "done" = "accepted") => ({ id, status, deadline });

  it("while anything is left of today the number is today's, and tomorrow's is said beside it", () => {
    const figure = burningFigure(
      [
        due("late", "2026-12-07T03:00:00Z"),
        due("today", "2026-12-07T12:00:00Z"),
        due("tomorrow-b", "2026-12-08T12:00:00Z"),
        due("tomorrow-a", "2026-12-08T04:00:00Z", "sent"),
        due("after", "2026-12-09T04:00:00Z"),
        due("none", null),
      ],
      NOW,
    );
    expect(figure?.tomorrow.map((task) => task.id)).toEqual(["tomorrow-a", "tomorrow-b"]);
    expect(figure?.today.map((task) => task.id)).toEqual(["today"]);
    // the nearer day leads: «Срок сегодня 1 · завтра ещё 2»
    expect(figure).toMatchObject({ count: 1, day: "today" });
    expect(burningWords(figure!)).toBe("Срок сегодня");
    expect(burningNote(figure!)).toBe("завтра ещё 2");
  });

  it("the day turns at midnight of Asia/Aqtobe, not of UTC", () => {
    // 23:30 on the 7th in Aqtobe is still today; 00:30 on the 8th is tomorrow
    const figure = burningFigure([due("eve", "2026-12-07T18:30:00Z"), due("night", "2026-12-07T19:30:00Z")], NOW);
    expect(figure?.today.map((task) => task.id)).toEqual(["eve"]);
    expect(figure?.tomorrow.map((task) => task.id)).toEqual(["night"]);
  });

  it("with nothing tomorrow today stands alone", () => {
    const figure = burningFigure([due("today", "2026-12-07T12:00:00Z"), due("rework", "2026-12-07T15:00:00Z", "rework")], NOW);
    expect(figure).toMatchObject({ count: 2, day: "today" });
    expect(burningWords(figure!)).toBe("Срок сегодня");
    expect(burningNote(figure!)).toBe("на завтра сроков нет");
  });

  it("with nothing left of today the number is tomorrow's", () => {
    const figure = burningFigure([due("late", "2026-12-07T03:00:00Z"), due("a", "2026-12-08T04:00:00Z"), due("b", "2026-12-08T09:00:00Z", "sent")], NOW);
    expect(figure).toMatchObject({ count: 2, day: "tomorrow" });
    expect(burningWords(figure!)).toBe("Срок завтра");
    expect(burningNote(figure!)).toBe("на сегодня сроков нет");
  });

  it("work handed in, refused, held or closed burns nobody; nothing ahead — no tile", () => {
    const tomorrow = "2026-12-08T06:00:00Z";
    expect(burningFigure([due("a", tomorrow, "pending_review"), due("b", tomorrow, "declined"), due("c", tomorrow, "scheduled"), due("d", tomorrow, "done")], NOW)).toBeNull();
    expect(burningFigure([due("late", "2026-12-07T03:00:00Z")], NOW)).toBeNull();
    expect(burningFigure([], NOW)).toBeNull();
  });
});

describe("reportDebtors", () => {
  const row = (user_id: string, state: string, more: { reminded?: unknown; gone?: boolean } = {}) => ({ user_id, state, reminded: null, ...more });
  const rows = [row("in", "submitted"), row("a", "pending"), row("b", "pending", { reminded: { at: "x" } }), row("gone", "pending", { gone: true }), row("m", "missed"), row("v", "away")];

  it("asks everybody still owing today's report and not reminded today", () => {
    const { waiting, askable } = reportDebtors({ today: true, workday: true, rows });
    expect(waiting.map((one) => one.user_id)).toEqual(["a", "b"]);
    expect(askable.map((one) => one.user_id)).toEqual(["a"]);
  });

  it("nobody on a day off, on a past day, or with no day read", () => {
    expect(reportDebtors({ today: true, workday: false, rows }).askable).toEqual([]);
    expect(reportDebtors({ today: false, workday: true, rows }).waiting).toEqual([]);
    expect(reportDebtors(undefined)).toEqual({ waiting: [], askable: [] });
  });
});

describe("remindGap", () => {
  const row = (user_id: string, state: string, more: { reminded?: unknown; gone?: boolean } = {}) => ({ user_id, state, reminded: null, ...more });
  // 24 owe a report: 13 are in, 8 are waited for (2 of them reminded already), 3 missed it
  const rows = [
    ...Array.from({ length: 13 }, (_, n) => row(`in${n}`, "submitted")),
    ...Array.from({ length: 6 }, (_, n) => row(`p${n}`, "pending")),
    row("r1", "pending", { reminded: { at: "x" } }),
    row("r2", "pending", { reminded: { at: "x" } }),
    ...Array.from({ length: 3 }, (_, n) => row(`m${n}`, "missed")),
    row("v", "away"),
  ];
  const day = { today: true, workday: true, rows, totals: { submitted: 13, pending: 8, missed: 3, excused: 0 } };

  it("the row's numbers close: due − in = asked + everybody the gap names", () => {
    const figure = reportsFigure(day)!;
    const { askable } = reportDebtors(day);
    const gap = remindGap(day)!;
    expect(askable).toHaveLength(6);
    expect(gap).toEqual({ reminded: 2, missed: 3, excused: 0, blind: 0 });
    expect(figure.due - figure.submitted).toBe(askable.length + gap.reminded + gap.missed + gap.excused);
    expect(remindGapWords(gap)).toBe("уже напомнили:\u00A02 · не сдали:\u00A03");
  });

  it("an excused day and a person pushes do not reach are named too", () => {
    const excused = { ...day, totals: { ...day.totals, missed: 2, excused: 1 } };
    const gap = remindGap(excused, new Set(["p0", "r1", "in3"]))!;
    // of those asked now: the reminder will not ring for one; a reminded or a handed-in one is not counted
    expect(gap).toEqual({ reminded: 2, missed: 2, excused: 1, blind: 1 });
    expect(remindGapWords(gap)).toBe("уже напомнили:\u00A02 · не сдали:\u00A02 · уважительная причина:\u00A01 · без уведомлений:\u00A01");
  });

  it("everybody who owes one is asked — nothing to explain", () => {
    const even = { today: true, workday: true, rows: [row("a", "submitted"), row("b", "pending"), row("c", "pending")], totals: { submitted: 1, pending: 2, missed: 0, excused: 0 } };
    expect(remindGap(even)).toBeNull();
    expect(remindGapWords(null)).toBe("");
    expect(remindGap({ ...even, workday: false })).toBeNull();
    expect(remindGap(undefined)).toBeNull();
  });
});

describe("nudgeTargets", () => {
  const sent = (id: string, assignee_id: string, status: "sent" | "accepted" = "sent") => ({ id, assignee_id, status });

  it("one reminder a person, only for orders nobody has taken for long", () => {
    const tasks = [sent("a1", "aigul"), sent("a2", "aigul"), sent("m1", "madi"), sent("fresh", "dana"), sent("taken", "stas", "accepted")];
    const targets = nudgeTargets(tasks, new Set(["a1", "a2", "m1", "taken"]));
    expect(targets.map((task) => task.id)).toEqual(["a1", "m1"]);
  });
});
