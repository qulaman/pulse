import { describe, expect, it } from "vitest";

import { barTiming, clockOf, countdownWords, elapsedShare, nextEdgeMs, nextTickMs, spanShort, startIsoOf } from "./countdown";
import { stageOf, stageTone } from "./stage";

const M = 60_000;
const H = 60 * M;
const D = 24 * H;

describe("spanShort — a span said short", () => {
  it("minutes, hours with minutes, days with hours", () => {
    expect(spanShort(40 * M)).toBe("40 мин");
    expect(spanShort(2 * H + 14 * M)).toBe("2 ч 14 мин");
    expect(spanShort(3 * H)).toBe("3 ч");
    expect(spanShort(D + 3 * H)).toBe("1 д 3 ч");
    expect(spanShort(12 * D)).toBe("12 д");
  });
  it("never says «0 мин», and reads a negative span as its length", () => {
    expect(spanShort(10_000)).toBe("1 мин");
    expect(spanShort(0)).toBe("1 мин");
    expect(spanShort(-40 * M)).toBe("40 мин");
  });
  it("rounds to the minute across the hour", () => {
    expect(spanShort(59 * M + 40_000)).toBe("1 ч");
    expect(spanShort(23 * H + 59 * M + 50_000)).toBe("1 д");
  });
});

describe("countdownWords", () => {
  it("time left, or how late", () => {
    expect(countdownWords(2 * H + 14 * M)).toBe("2 ч 14 мин");
    expect(countdownWords(D + 3 * H)).toBe("1 д 3 ч");
    expect(countdownWords(-40 * M)).toBe("просрочено на 40 мин");
    expect(countdownWords(0)).toBe("просрочено на 1 мин");
  });
});

describe("clockOf — the figures of the deadline card, every number with its unit", () => {
  it("inside a day: hours and minutes, no seconds", () => {
    expect(clockOf(3 * H + 59 * M + 58_000)).toEqual({ late: false, big: "3 ч 59 мин", seconds: null, ticks: true });
    expect(clockOf(2 * H + 14 * M + 37_000)).toEqual({ late: false, big: "2 ч 14 мин", seconds: null, ticks: true });
    expect(clockOf(23 * H + 59 * M + 59_000)).toEqual({ late: false, big: "23 ч 59 мин", seconds: null, ticks: true });
    // the minutes keep two figures: the line does not jump when they go under ten
    expect(clockOf(2 * H + 5 * M)).toEqual({ late: false, big: "2 ч 05 мин", seconds: null, ticks: true });
    expect(clockOf(H)).toEqual({ late: false, big: "1 ч 00 мин", seconds: null, ticks: true });
  });
  it("the last hour: minutes with the seconds beside them — «9 мин 55 с», never «9:55»", () => {
    expect(clockOf(9 * M + 55_000)).toEqual({ late: false, big: "9 мин", seconds: "55", ticks: true });
    expect(clockOf(14 * M + 37_000)).toEqual({ late: false, big: "14 мин", seconds: "37", ticks: true });
    expect(clockOf(M)).toEqual({ late: false, big: "1 мин", seconds: "00", ticks: true });
  });
  it("the last minute: seconds alone", () => {
    expect(clockOf(24_000)).toEqual({ late: false, big: "24 с", seconds: null, ticks: true });
    expect(clockOf(500)).toEqual({ late: false, big: "1 с", seconds: null, ticks: true });
  });
  it("no figure stands without its unit", () => {
    for (const left of [500, 24_000, 9 * M + 55_000, H, 3 * H + 59 * M, D + 3 * H, -19_000, -(10 * M + 21_000), -(30 * H)]) {
      const clock = clockOf(left);
      expect(clock.big).toMatch(/^\d+ (д|ч|мин|с)( \d+ (ч|мин))?$/);
      expect(clock.big).not.toContain(":");
    }
  });
  it("past a day it stands still in words", () => {
    expect(clockOf(D + 3 * H + 20 * M)).toEqual({ late: false, big: "1 д 3 ч", seconds: null, ticks: false });
    expect(clockOf(-(2 * D + H))).toEqual({ late: true, big: "2 д 1 ч", seconds: null, ticks: false });
  });
  it("past the deadline it counts up in the same figures", () => {
    expect(clockOf(0)).toEqual({ late: true, big: "0 с", seconds: null, ticks: true });
    expect(clockOf(-19_000)).toEqual({ late: true, big: "19 с", seconds: null, ticks: true });
    expect(clockOf(-(40 * M + 5_000))).toEqual({ late: true, big: "40 мин", seconds: "05", ticks: true });
    expect(clockOf(-(H + 35 * M + 9_999))).toEqual({ late: true, big: "1 ч 35 мин", seconds: null, ticks: true });
  });
});

describe("nextTickMs — the counter sleeps till its figures change", () => {
  it("counting down, wakes when a whole second is left", () => {
    expect(nextTickMs(2_500)).toBe(500);
    expect(nextTickMs(2_000)).toBe(1_000);
    expect(nextTickMs(1)).toBe(1);
  });
  it("the last tick of a countdown lands on the deadline itself", () => {
    let left = 3_400;
    const shown: string[] = [];
    while (left > 0) {
      shown.push(clockOf(left).big);
      left -= nextTickMs(left);
    }
    expect(left).toBe(0);
    expect(shown).toEqual(["4 с", "3 с", "2 с", "1 с"]);
    expect(clockOf(left).late).toBe(true);
  });
  it("counting up, wakes when one more second is gone", () => {
    expect(nextTickMs(0)).toBe(1_000);
    expect(nextTickMs(-2_500)).toBe(500);
  });
  it("past a day a minute is often enough", () => {
    expect(nextTickMs(2 * D)).toBe(M);
    expect(nextTickMs(-2 * D)).toBe(M);
  });
});

describe("nextEdgeMs — when the clock alone changes a card's look", () => {
  const due = new Date("2026-12-07T12:00:00Z").getTime();
  const iso = new Date(due).toISOString();
  it("the day mark, the hour mark, then the deadline itself", () => {
    expect(nextEdgeMs([iso], due - 30 * H)).toBe(due - D);
    expect(nextEdgeMs([iso], due - 5 * H)).toBe(due - H);
    expect(nextEdgeMs([iso], due - 30_000)).toBe(due);
    expect(nextEdgeMs([iso], due + 1)).toBeNull();
  });
  it("a mark the clock stands on is still ahead: the look changes just past it", () => {
    expect(nextEdgeMs([iso], due)).toBe(due);
    expect(nextEdgeMs([iso], due - D)).toBe(due - D);
  });
  it("the nearest of several orders; undated ones have no edge", () => {
    const other = new Date(due + 2 * H).toISOString();
    expect(nextEdgeMs([other, null, iso, undefined], due - 30_000)).toBe(due);
    expect(nextEdgeMs([other, iso], due + 1)).toBe(due + H);
    expect(nextEdgeMs([null, "not a date"], due)).toBeNull();
  });
});

describe("the edge of a deadline on a live clock — the stage, the colour and the words turn together", () => {
  const due = new Date("2026-12-07T12:00:00Z").getTime();
  const order = { status: "accepted" as const, deadline: new Date(due).toISOString() };
  /** What a card shows at a moment: its stage, its colour, and the words beside the figures. */
  const lookAt = (nowMs: number) => {
    const stage = stageOf(order, new Date(nowMs));
    const clock = clockOf(due - nowMs);
    return { stage, tone: stage ? stageTone(stage) : null, words: stage === "overdue" ? "просрочено" : "до срока", late: clock.late, big: clock.big };
  };
  it("walking the screen from edge to edge never shows an amber card counting up", () => {
    // the screen wakes just past every edge (`nextEdgeMs`) — never a minute late for one
    let now = due - 30 * H;
    const seen: string[] = [];
    for (let step = 0; step < 6; step += 1) {
      const look = lookAt(now);
      seen.push(`${look.stage}/${look.tone}/${look.words}`);
      // the figures count up only on a card that says «просрочено» in red
      expect(look.late).toBe(look.stage === "overdue");
      const edge = nextEdgeMs([order.deadline], now);
      if (edge === null) break;
      // a millisecond before the edge the look is still the old one
      expect(lookAt(edge - 1).stage).toBe(look.stage);
      now = edge + 1;
    }
    expect(seen).toEqual(["working/ok/до срока", "soon/warn/до срока", "soon/warn/до срока", "overdue/danger/просрочено"]);
  });
  it("a second before the deadline: amber, «до срока», counting down; a second after: red, «просрочено», counting up", () => {
    expect(lookAt(due - 1_000)).toEqual({ stage: "soon", tone: "warn", words: "до срока", late: false, big: "1 с" });
    expect(lookAt(due + 1_000)).toEqual({ stage: "overdue", tone: "danger", words: "просрочено", late: true, big: "1 с" });
  });
});

describe("elapsedShare and barTiming — the bar of time gone", () => {
  const start = "2026-12-07T04:00:00Z";
  const end = "2026-12-07T08:00:00Z";
  it("the share of the way from handing out to the deadline", () => {
    expect(elapsedShare(start, end, new Date("2026-12-07T04:00:00Z"))).toBe(0);
    expect(elapsedShare(start, end, new Date("2026-12-07T05:00:00Z"))).toBe(0.25);
    expect(elapsedShare(start, end, new Date("2026-12-07T07:00:00Z"))).toBe(0.75);
  });
  it("full once late, empty before the start, none without a deadline", () => {
    expect(elapsedShare(start, end, new Date("2026-12-07T09:30:00Z"))).toBe(1);
    expect(elapsedShare(start, end, new Date("2026-12-07T03:00:00Z"))).toBe(0);
    expect(elapsedShare(start, null, new Date("2026-12-07T05:00:00Z"))).toBeNull();
    expect(elapsedShare("not a date", end, new Date())).toBeNull();
  });
  it("the bar's own clock: the whole way and how far along", () => {
    expect(barTiming(start, end, new Date("2026-12-07T05:00:00Z"))).toEqual({ totalMs: 4 * H, elapsedMs: H });
    expect(barTiming(start, end, new Date("2026-12-07T10:00:00Z"))).toEqual({ totalMs: 4 * H, elapsedMs: 6 * H });
  });
  it("an order handed out at or after its deadline is gone already", () => {
    expect(elapsedShare(end, start, new Date("2026-12-07T05:00:00Z"))).toBe(1);
    expect(elapsedShare(start, start, new Date("2026-12-07T03:00:00Z"))).toBe(1);
  });
});

describe("startIsoOf — where an order's time starts", () => {
  it("an order sent at once starts when it was given", () => {
    expect(startIsoOf({ created_at: "2026-12-07T04:00:00Z", scheduled_send_at: null })).toBe("2026-12-07T04:00:00Z");
    expect(startIsoOf({ created_at: "2026-12-07T04:00:00Z" })).toBe("2026-12-07T04:00:00Z");
  });
  it("an order held for the morning starts when it was sent", () => {
    expect(startIsoOf({ created_at: "2026-12-06T15:00:00Z", scheduled_send_at: "2026-12-07T03:00:00Z" })).toBe("2026-12-07T03:00:00Z");
  });
});
