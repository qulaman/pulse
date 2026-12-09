import { describe, expect, it } from "vitest";

import { barTiming, clockOf, countdownWords, elapsedShare, FINAL_MS, nextEdgeMs, nextTickMs, spanShort, startIsoOf } from "./countdown";
import { SOON_MS, stageOf, stageTone } from "./stage";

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
  const still = { seconds: null, ticks: true, final: false };
  it("inside a day: hours and minutes, no seconds", () => {
    expect(clockOf(3 * H + 59 * M + 58_000)).toEqual({ late: false, big: "3 ч 59 мин", ...still });
    expect(clockOf(2 * H + 14 * M + 37_000)).toEqual({ late: false, big: "2 ч 14 мин", ...still });
    expect(clockOf(23 * H + 59 * M + 59_000)).toEqual({ late: false, big: "23 ч 59 мин", ...still });
    // the minutes keep two figures: the line does not jump when they go under ten
    expect(clockOf(2 * H + 5 * M)).toEqual({ late: false, big: "2 ч 05 мин", ...still });
    expect(clockOf(H)).toEqual({ late: false, big: "1 ч 00 мин", ...still });
  });
  it("the last hour down to ten minutes: whole minutes, no seconds — an hour of beating seconds is a tic", () => {
    expect(clockOf(H - 1)).toEqual({ late: false, big: "1 ч 00 мин", ...still });
    expect(clockOf(H - 1_000)).toEqual({ late: false, big: "59 мин", ...still });
    expect(clockOf(42 * M + 30_000)).toEqual({ late: false, big: "42 мин", ...still });
    expect(clockOf(14 * M + 37_000)).toEqual({ late: false, big: "14 мин", ...still });
    expect(clockOf(10 * M + 1)).toEqual({ late: false, big: "10 мин", ...still });
  });
  it("the last ten minutes: the seconds come in — «9 мин 55 с», never «9:55»", () => {
    expect(clockOf(10 * M)).toEqual({ late: false, big: "10 мин", seconds: "00", ticks: true, final: true });
    expect(clockOf(9 * M + 55_000)).toEqual({ late: false, big: "9 мин", seconds: "55", ticks: true, final: true });
    expect(clockOf(M)).toEqual({ late: false, big: "1 мин", seconds: "00", ticks: true, final: true });
  });
  it("the last minute: seconds alone", () => {
    expect(clockOf(24_000)).toEqual({ late: false, big: "24 с", seconds: null, ticks: true, final: true });
    expect(clockOf(500)).toEqual({ late: false, big: "1 с", seconds: null, ticks: true, final: true });
  });
  it("no figure stands without its unit", () => {
    for (const left of [500, 24_000, 9 * M + 55_000, 30 * M, H, 3 * H + 59 * M, D + 3 * H, -19_000, -(10 * M + 21_000), -(30 * H)]) {
      const clock = clockOf(left);
      expect(clock.big).toMatch(/^\d+ (д|ч|мин|с)( \d+ (ч|мин))?$/);
      expect(clock.big).not.toContain(":");
    }
  });
  it("past a day it stands still in words", () => {
    expect(clockOf(D + 3 * H + 20 * M)).toEqual({ late: false, big: "1 д 3 ч", seconds: null, ticks: false, final: false });
    expect(clockOf(-(2 * D + H))).toEqual({ late: true, big: "2 д 1 ч", seconds: null, ticks: false, final: false });
  });
  it("past the deadline it counts the minutes gone, never the seconds — «просрочено на 1 мин»", () => {
    expect(clockOf(0)).toEqual({ late: true, big: "1 мин", ...still });
    expect(clockOf(-19_000)).toEqual({ late: true, big: "1 мин", ...still });
    expect(clockOf(-(M + 59_000))).toEqual({ late: true, big: "1 мин", ...still });
    expect(clockOf(-2 * M)).toEqual({ late: true, big: "2 мин", ...still });
    expect(clockOf(-(40 * M + 5_000))).toEqual({ late: true, big: "40 мин", ...still });
    expect(clockOf(-(H + 35 * M + 9_999))).toEqual({ late: true, big: "1 ч 35 мин", ...still });
    for (const left of [0, -1, -999, -59_999, -5 * M - 1, -H, -23 * H]) expect(clockOf(left).seconds).toBeNull();
  });
  it("the seconds are shown in the last ten minutes before the deadline and nowhere else", () => {
    for (const left of [FINAL_MS, FINAL_MS - 1, 5 * M, 61_000]) expect(clockOf(left).seconds).not.toBeNull();
    for (const left of [FINAL_MS + 1, 30 * M, H - 1, H, 5 * H, 2 * D, -1, -5 * M, -2 * H]) expect(clockOf(left)).toMatchObject({ seconds: null, final: false });
  });
});

/** What the counter shows: the figures and the seconds beside them. */
const shownAt = (left: number) => {
  const clock = clockOf(left);
  return `${clock.big}${clock.seconds === null ? "" : ` ${clock.seconds} с`}${clock.late ? " late" : ""}`;
};

describe("nextTickMs — the counter sleeps till its figures change", () => {
  it("in the last ten minutes, wakes when a whole second is left", () => {
    expect(nextTickMs(2_500)).toBe(500);
    expect(nextTickMs(2_000)).toBe(1_000);
    expect(nextTickMs(1)).toBe(1);
    expect(nextTickMs(9 * M + 55_400)).toBe(400);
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
  it("past the deadline, wakes with every minute gone — not every second", () => {
    expect(nextTickMs(0)).toBe(M);
    expect(nextTickMs(-2_500)).toBe(M - 2_500);
    expect(nextTickMs(-(3 * M + 59_500))).toBe(500);
  });
  it("past a day a minute is often enough", () => {
    expect(nextTickMs(2 * D)).toBe(M);
    expect(nextTickMs(-2 * D)).toBe(M);
  });
  it("further than ten minutes away it sleeps till the minute turns — no tick changes nothing on the screen", () => {
    // every wake-up of a countdown from «3 ч 00 мин» down to the last ten minutes shows new figures
    let left = 3 * H + 30_400;
    expect(clockOf(left).big).toBe("3 ч 00 мин");
    let shown = shownAt(left);
    let wakes = 0;
    while (left > FINAL_MS) {
      left -= nextTickMs(left);
      wakes += 1;
      expect(shownAt(left)).not.toBe(shown);
      shown = shownAt(left);
    }
    // «3 ч 00 мин» → «10 мин» is 170 turns of the minute, then the seconds come in at ten minutes sharp
    expect(wakes).toBe(171);
    expect(left).toBe(FINAL_MS);
    expect(shown).toBe("10 мин 00 с");
  });
  it("a whole hour of a countdown wakes the counter 50 times before the last ten minutes, then once a second", () => {
    let left = H;
    let wakes = 0;
    while (left > FINAL_MS) {
      left -= nextTickMs(left);
      wakes += 1;
    }
    expect(wakes).toBe(51);
    expect(nextTickMs(left)).toBe(1_000);
  });
  it("…and it never sleeps past a change of the figures", () => {
    const lefts = [2 * H, 2 * H - 1, 2 * H + 1, H + 59_999, H, H + 1, 5 * H + 12_345, 42 * M + 30_000, 11 * M, FINAL_MS + 1, FINAL_MS + 500, FINAL_MS, 5 * M + 1, -1, -59_999, -M, -H, -H - 1, -H + 1, -2 * H - 59_999, -5 * H - 12_345];
    for (const left of lefts) {
      const sleep = nextTickMs(left);
      const before = shownAt(left);
      expect(sleep).toBeGreaterThan(0);
      // a millisecond before the wake-up the figures are still the ones shown
      if (sleep > 1) expect(shownAt(left - (sleep - 1))).toBe(before);
    }
    // and at the wake-up they are new — but for the first minute past the deadline, which says «1 мин» twice
    for (const left of lefts.filter((one) => one > 0 || one <= -M)) expect(shownAt(left - nextTickMs(left))).not.toBe(shownAt(left));
  });
  it("past the deadline by an hour or more the minute turns the same way", () => {
    expect(nextTickMs(-H)).toBe(M);
    expect(nextTickMs(-H - 59_500)).toBe(500);
  });
});

describe("nextEdgeMs — when the clock alone changes a card's look", () => {
  const due = new Date("2026-12-07T12:00:00Z").getTime();
  const iso = new Date(due).toISOString();
  it("the day mark, the three hours of «срок близко», the hour mark, then the deadline itself", () => {
    expect(nextEdgeMs([iso], due - 30 * H)).toBe(due - D);
    expect(nextEdgeMs([iso], due - 5 * H)).toBe(due - SOON_MS);
    expect(nextEdgeMs([iso], due - 2.5 * H)).toBe(due - 2 * H);
    expect(nextEdgeMs([iso], due - 2 * H + 1)).toBe(due - H);
    expect(nextEdgeMs([iso], due - 30_000)).toBe(due);
    expect(nextEdgeMs([iso], due + 1)).toBeNull();
  });
  it("inside the last hour every whole minute left is an edge: the large line counts them with the card", () => {
    expect(nextEdgeMs([iso], due - 42 * M - 30_000)).toBe(due - 42 * M);
    expect(nextEdgeMs([iso], due - 42 * M + 1)).toBe(due - 41 * M);
    expect(nextEdgeMs([iso], due - M + 1)).toBe(due);
    // walking it: one wake-up a minute, each just past a whole minute
    let now = due - H + 1;
    let wakes = 0;
    for (;;) {
      const edge = nextEdgeMs([iso], now);
      if (edge === null) break;
      wakes += 1;
      now = edge + 1;
    }
    expect(wakes).toBe(60);
  });
  it("a mark the clock stands on is still ahead: the look changes just past it", () => {
    expect(nextEdgeMs([iso], due)).toBe(due);
    expect(nextEdgeMs([iso], due - D)).toBe(due - D);
  });
  it("the nearest of several orders; undated ones have no edge", () => {
    const other = new Date(due + 4 * H).toISOString();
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
  it("walking the screen from edge to edge never shows a card of one stage counting as another", () => {
    // the screen wakes just past every edge (`nextEdgeMs`) — never a minute late for one
    let now = due - 30 * H;
    const seen: string[] = [];
    for (let step = 0; step < 80; step += 1) {
      const look = lookAt(now);
      const said = `${look.stage}/${look.tone}/${look.words}`;
      if (seen[seen.length - 1] !== said) seen.push(said);
      // the figures count up only on a card that says «просрочено» in red
      expect(look.late).toBe(look.stage === "overdue");
      const edge = nextEdgeMs([order.deadline], now);
      if (edge === null) break;
      // a millisecond before the edge the look is still the old one
      expect(lookAt(edge - 1).stage).toBe(look.stage);
      now = edge + 1;
    }
    // green through the day — the day mark changes the deadline's colour, not the card's — amber in the last three hours
    expect(seen).toEqual(["working/ok/до срока", "soon/warn/до срока", "overdue/danger/просрочено"]);
  });
  it("a second before the deadline: amber, «до срока», counting down; a second after: red, «просрочено на 1 мин»", () => {
    expect(lookAt(due - 1_000)).toEqual({ stage: "soon", tone: "warn", words: "до срока", late: false, big: "1 с" });
    expect(lookAt(due + 1_000)).toEqual({ stage: "overdue", tone: "danger", words: "просрочено", late: true, big: "1 мин" });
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
