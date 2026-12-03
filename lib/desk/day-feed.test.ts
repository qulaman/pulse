import { describe, expect, it } from "vitest";

import type { TvEvent, TvKind } from "@/lib/tv/feed";

import {
  askAt,
  askRange,
  askStep,
  askWords,
  dayLines,
  dayMoves,
  dayPassedWords,
  dayTally,
  inWorkingDay,
  lineMeetings,
  moveHas,
  pulseColumns,
  shareOf,
  SLOTS,
  spreadMarks,
} from "./day-feed";

/** An event of 2026-11-30 at an Aqtobe time (+05:00). */
function event(id: string, time: string, kind: TvKind, name: string, title: string | null, task: string | null = null, amount: number | null = null, day = "2026-11-30"): TvEvent {
  const payload = { name, title, amount };
  return { id, kind, created_at: new Date(`${day}T${time}:00+05:00`).toISOString(), payload, payload_guest: payload, task_id: task };
}

const now = new Date("2026-11-30T16:40:00+05:00");

describe("dayLines", () => {
  it("keeps today's events only, the newest first", () => {
    const lines = dayLines(
      [event("a", "09:00", "task_sent", "Стас", "Отчёт", "t1"), event("old", "23:30", "task_done", "Стас", "Вчерашнее", "t0", null, "2026-11-29"), event("b", "10:00", "task_accepted", "Стас", "Отчёт", "t1")],
      now,
    );
    expect(lines.map((line) => line.id)).toEqual(["b", "a"]);
    expect(lines[0]?.taskId).toBe("t1");
  });

  it("takes an event just after the Aqtobe midnight as today's", () => {
    // 00:10 Aqtobe is still the day before in UTC
    expect(dayLines([event("night", "00:10", "points", "Стас", "за смену", null, 10)], now)).toHaveLength(1);
  });
});

describe("dayMoves", () => {
  const lines = dayLines(
    [
      event("s1", "16:34", "task_sent", "Стас", "Документы", "t6"),
      event("s2", "16:35", "task_accepted", "Стас", "Документы", "t6"),
      event("a1", "16:34", "task_sent", "Алексей", "Документы", "t7"),
      event("s3", "16:36", "task_review", "Стас", "Документы", "t6"),
      event("s4", "16:37", "task_done", "Стас", "Документы", "t6"),
      event("p", "12:10", "points", "Айгуль", "за акты", null, 50),
    ],
    now,
  );
  const moves = dayMoves(lines);

  it("folds the steps of one task into one move, the latest move first", () => {
    expect(moves.map((move) => move.key)).toEqual(["task:t6", "task:t7", "p"]);
    const first = moves[0];
    expect(first?.type).toBe("task");
    if (first?.type !== "task") return;
    expect(first.stage).toBe("task_done");
    expect(first.id).toBe("s4");
    expect(first.steps.map((step) => step.kind)).toEqual(["task_sent", "task_accepted", "task_review", "task_done"]);
    expect([...first.ids].sort()).toEqual(["s1", "s2", "s3", "s4"]);
  });

  it("keeps two tasks of one title apart by their ids", () => {
    const second = moves[1];
    expect(second?.type === "task" && second.name).toBe("Алексей");
    expect(second?.type === "task" && second.steps).toHaveLength(1);
  });

  it("an event with no task id finds its task by the person and the title", () => {
    const loose = dayMoves(dayLines([event("x1", "09:00", "task_sent", "Стас", "Отчёт"), event("x2", "09:30", "task_accepted", "Стас", "Отчёт"), event("y1", "09:10", "task_sent", "Марат", "Отчёт")], now));
    expect(loose).toHaveLength(2);
    expect(loose[0]?.type === "task" && loose[0].steps).toHaveLength(2);
  });

  it("a task sent back for rework stands where its last step puts it", () => {
    const again = dayMoves(dayLines([event("r1", "09:00", "task_review", "Стас", "Отчёт", "t1"), event("r2", "10:00", "task_accepted", "Стас", "Отчёт", "t1")], now));
    expect(again[0]?.type === "task" && again[0].stage).toBe("task_accepted");
  });

  it("says whether a move has a kind: a task — any of its steps", () => {
    const [task, , points] = moves;
    expect(task && moveHas(task, "task_review")).toBe(true);
    expect(task && moveHas(task, "points")).toBe(false);
    expect(points && moveHas(points, "points")).toBe(true);
  });
});

describe("dayTally", () => {
  it("counts each kind and sums the points; a kind with none is left out", () => {
    const tally = dayTally(
      dayLines(
        [event("a", "09:00", "task_sent", "Стас", "А", "t1"), event("b", "09:05", "task_sent", "Марат", "Б", "t2"), event("c", "11:00", "task_done", "Стас", "А", "t1"), event("p1", "12:00", "points", "Стас", "за А", null, 50), event("p2", "12:05", "points", "Марат", "за Б", null, 30), event("n", "13:00", "announcement", "Директор", "Всем")],
        now,
      ),
    );
    expect(tally).toEqual([
      { kind: "task_sent", count: 2, amount: 0 },
      { kind: "task_done", count: 1, amount: 0 },
      { kind: "points", count: 2, amount: 80 },
    ]);
  });
});

describe("pulseColumns", () => {
  it("stands events in their quarter of an hour, the oldest at the bottom", () => {
    const columns = pulseColumns(dayLines([event("b", "16:37", "task_done", "Стас", "А", "t1"), event("a", "16:34", "task_sent", "Стас", "А", "t1"), event("c", "08:05", "task_sent", "Марат", "Б", "t2")], now));
    expect(columns.map((column) => column.slot)).toEqual([0, 34]);
    expect(columns[1]?.lines.map((line) => line.id)).toEqual(["a", "b"]);
  });

  it("keeps an event before 08:00 or after 19:00 at that end of the line", () => {
    const columns = pulseColumns(dayLines([event("early", "06:30", "task_sent", "Стас", "А", "t1"), event("late", "21:15", "task_done", "Стас", "А", "t1")], new Date("2026-11-30T22:00:00+05:00")));
    expect(columns.map((column) => column.slot)).toEqual([0, SLOTS - 1]);
  });

  it("places a minute on the 08–19 line", () => {
    expect(shareOf(8 * 60)).toBe(0);
    expect(shareOf(19 * 60)).toBe(1);
    expect(shareOf(13 * 60 + 30)).toBe(0.5);
    expect(shareOf(23 * 60)).toBe(1);
  });
});

/** A moment of 2026-11-30 at an Aqtobe time. */
const at = (time: string, day = "2026-11-30") => new Date(`${day}T${time}:00+05:00`);

describe("dayPassedWords", () => {
  it("says the share of the working day gone, and its ends in words", () => {
    expect(dayPassedWords(at("13:30"))).toBe("прошло 50 % рабочего дня");
    expect(dayPassedWords(at("07:59"))).toBe("день ещё не начался");
    expect(dayPassedWords(at("19:00"))).toBe("рабочий день закончен");
    expect(inWorkingDay(at("08:00"))).toBe(true);
    expect(inWorkingDay(at("19:00"))).toBe(false);
  });
});

describe("askRange, askAt, askStep, askWords", () => {
  it("offers from the next half hour after now to 19:00, 08:00 before the day, nothing after it", () => {
    expect(askRange(at("14:10"))).toEqual({ from: 14 * 60 + 30, to: 19 * 60 });
    // exactly on a half hour: that one is now, the next is offered
    expect(askRange(at("14:30"))).toEqual({ from: 15 * 60, to: 19 * 60 });
    expect(askRange(at("06:45"))).toEqual({ from: 8 * 60, to: 19 * 60 });
    expect(askRange(at("18:59"))).toEqual({ from: 19 * 60, to: 19 * 60 });
    expect(askRange(at("19:00"))).toBeNull();
    expect(askRange(at("22:15"))).toBeNull();
  });

  it("snaps a place on the line to the nearest half hour, never before the first offered", () => {
    const range = { from: 14 * 60 + 30, to: 19 * 60 };
    // 15:00 is 7/11 of the line; a little either side still snaps to it
    expect(askAt(7 / 11, range)).toBe(15 * 60);
    expect(askAt(7 / 11 + 0.02, range)).toBe(15 * 60);
    expect(askAt(7 / 11 + 0.03, range)).toBe(15 * 60 + 30);
    // the past part and the stretch to the first half hour give the first one
    expect(askAt(0.1, range)).toBe(14 * 60 + 30);
    expect(askAt(1, range)).toBe(19 * 60);
  });

  it("moves by half an hour inside the hours offered", () => {
    const range = { from: 15 * 60, to: 19 * 60 };
    expect(askStep(15 * 60, 1, range)).toBe(15 * 60 + 30);
    expect(askStep(15 * 60, -1, range)).toBe(15 * 60);
    expect(askStep(19 * 60, 1, range)).toBe(19 * 60);
  });

  it("starts the order line with today and the hour, the caret after a space", () => {
    expect(askWords(15 * 60)).toBe("Сегодня в 15:00 ");
    expect(askWords(8 * 60 + 30)).toBe("Сегодня в 08:30 ");
  });
});

describe("lineMeetings", () => {
  const meeting = (id: string, from: string, to: string | null, day = "2026-11-30") => ({ id, starts_at: at(from, day).toISOString(), ends_at: to ? at(to, day).toISOString() : null });

  it("stands today's meetings on the line and says how each stands to now", () => {
    const line = lineMeetings([meeting("b", "16:30", "17:30"), meeting("a", "10:00", "10:45"), meeting("c", "18:00", null), meeting("y", "10:00", "11:00", "2026-11-29")], now);
    expect(line.map((item) => [item.id, item.state])).toEqual([
      ["a", "over"],
      ["b", "on"],
      ["c", "ahead"],
    ]);
    expect(line[0]?.from).toBeCloseTo(2 / 11);
    // a meeting without an end lasts an hour
    expect(line[2]?.to).toBeCloseTo(1);
  });

  it("gives a meeting that shares a stretch with the one before the second lane", () => {
    const line = lineMeetings([meeting("a", "14:00", "15:00"), meeting("b", "14:30", "15:30"), meeting("c", "15:00", "15:20"), meeting("d", "16:00", "16:30")], now);
    expect(line.map((item) => item.lane)).toEqual([0, 1, 0, 0]);
  });

  it("runs a meeting past midnight to the line's end, and one before 08:00 stands at its start", () => {
    const line = lineMeetings([meeting("early", "06:00", "07:00"), { id: "late", starts_at: at("18:30").toISOString(), ends_at: at("01:00", "2026-12-01").toISOString() }], now);
    expect(line[0]).toMatchObject({ from: 0, to: 0 });
    expect(line[1]?.to).toBe(1);
  });
});

describe("spreadMarks", () => {
  it("leaves marks that are far apart where they are", () => {
    expect(spreadMarks([100, 10, 300], 400, 12)).toEqual([100, 10, 300]);
  });

  it("spreads a crowd evenly around where it meant to stand, in the given order", () => {
    expect(spreadMarks([200, 200, 200], 400, 12)).toEqual([188, 200, 212]);
  });

  it("a crowd that reaches its neighbour takes it in", () => {
    const placed = spreadMarks([100, 100, 110], 400, 12);
    const sorted = [...placed].sort((a, b) => a - b);
    expect(sorted[1]! - sorted[0]!).toBeCloseTo(12);
    expect(sorted[2]! - sorted[1]!).toBeCloseTo(12);
    expect((sorted[0]! + sorted[2]!) / 2).toBeCloseTo(310 / 3);
  });

  it("keeps a crowd at an end inside the line", () => {
    expect(spreadMarks([400, 400, 398], 400, 10)).toEqual([390, 400, 380]);
    expect(spreadMarks([0, 0], 400, 10)).toEqual([0, 10]);
  });
});
