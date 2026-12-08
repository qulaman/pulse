import { describe, expect, it } from "vitest";

import { cameBackAsItWas, leftMarks, NEWS_GAP_MS, spaced, turnMark } from "./news";

const row = (id: string, more: Partial<Parameters<typeof turnMark>[0]> = {}) => ({ id, status: "pending_review", updated_at: "2026-12-08T05:00:00Z", completed_at: "2026-12-08T05:00:00Z", question: null, decline_reason: null, time_request: null, last_message: { id: "m1" }, ...more });

describe("spaced — a heap is answered once (D-264)", () => {
  it("the first news is always a moment of its own", () => {
    expect(spaced(1_000, -Infinity)).toBe(true);
  });
  it("what follows within the gap is the same heap", () => {
    expect(spaced(1_000 + NEWS_GAP_MS - 1, 1_000)).toBe(false);
    expect(spaced(1_300, 1_000)).toBe(false);
  });
  it("after the gap the phone answers again", () => {
    expect(spaced(1_000 + NEWS_GAP_MS, 1_000)).toBe(true);
  });
});

describe("a row put back is not news (D-264)", () => {
  it("«Принять», then «Отменить»: the row is back as it left", () => {
    const before = [row("a"), row("b")];
    const left = leftMarks(before, [row("b")]);
    expect(cameBackAsItWas(row("a"), left)).toBe(true);
    expect(cameBackAsItWas(row("b"), left)).toBe(false);
  });
  it("sent back for rework and handed in again: a new turn, news", () => {
    const left = leftMarks([row("a")], []);
    expect(cameBackAsItWas(row("a", { updated_at: "2026-12-08T07:30:00Z", completed_at: "2026-12-08T07:30:00Z", last_message: { id: "m2" } }), left)).toBe(false);
  });
  it("a question answered and another one asked on the same task: news, though the status is the same", () => {
    const asked = row("a", { status: "accepted", completed_at: null, question: "Когда оплата?", last_message: { id: "q1" } });
    const left = leftMarks([asked], []);
    expect(cameBackAsItWas({ ...asked, last_message: { id: "q2" } }, left)).toBe(false);
    expect(cameBackAsItWas({ ...asked, question: "А договор где?" }, left)).toBe(false);
    expect(cameBackAsItWas(asked, left)).toBe(true);
  });
  it("another date asked for is another request", () => {
    const asks = row("a", { status: "accepted", time_request: { proposed: "2026-12-09T10:00:00Z" } });
    const left = leftMarks([asks], []);
    expect(cameBackAsItWas({ ...asks, time_request: { proposed: "2026-12-10T10:00:00Z" } }, left)).toBe(false);
  });
  it("a row never seen leaving is news", () => {
    expect(cameBackAsItWas(row("new"), leftMarks([row("a")], [row("a")]))).toBe(false);
  });
  it("nothing gone — the marks kept are the very same map; what left earlier is remembered", () => {
    const first = leftMarks([row("a"), row("b")], [row("b")]);
    expect(leftMarks([row("b")], [row("b"), row("c")], first)).toBe(first);
    const second = leftMarks([row("b"), row("c")], [row("c")], first);
    expect(cameBackAsItWas(row("a"), second)).toBe(true);
    expect(cameBackAsItWas(row("b"), second)).toBe(true);
  });
});
