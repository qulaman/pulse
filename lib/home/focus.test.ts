import { describe, expect, it } from "vitest";

import { focusCalls, focusOf } from "./focus";

const NOW = new Date("2026-12-07T06:00:00Z");
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000).toISOString();
type Status = Parameters<typeof focusOf>[0][number]["status"];
const task = (id: string, status: Status, deadline: string | null = null, created = -24) => ({ id, status, deadline, created_at: at(created) });

describe("focusOf — «Главное сейчас» (D-264)", () => {
  it("a new order comes first — one tap takes it", () => {
    const focus = focusOf([task("late", "accepted", at(-2)), task("back", "rework", at(1)), task("new", "sent", at(30))], NOW, { asking: true });
    expect(focus).toEqual({ kind: "accept", task: expect.objectContaining({ id: "new" }) });
  });
  it("of several new ones — the earliest deadline, then the oldest", () => {
    expect(focusOf([task("a", "sent", at(9)), task("b", "sent", at(4)), task("c", "sent")], NOW)?.task?.id).toBe("b");
    expect(focusOf([task("young", "sent", null, -1), task("old", "sent", null, -5)], NOW)?.task?.id).toBe("old");
  });
  it("then a return for rework", () => {
    const focus = focusOf([task("late", "accepted", at(-2)), task("back", "rework", at(26))], NOW);
    expect(focus?.kind).toBe("redo");
    expect(focus?.task?.id).toBe("back");
  });
  it("then work that burns: late, or due within the hour", () => {
    expect(focusOf([task("calm", "accepted", at(5)), task("late", "accepted", at(-2))], NOW, { asking: true })).toEqual({
      kind: "finish",
      task: expect.objectContaining({ id: "late" }),
    });
    expect(focusOf([task("calm", "accepted", at(5)), task("hot", "in_progress", at(0.9))], NOW, { asking: true })?.task?.id).toBe("hot");
  });
  it("then the day's report, once the evening asks for it", () => {
    expect(focusOf([task("calm", "accepted", at(5)), task("in", "pending_review", at(1))], NOW, { asking: true })).toEqual({ kind: "report", task: null });
    expect(focusOf([], NOW, { asking: true })).toEqual({ kind: "report", task: null });
  });
  it("otherwise the work whose deadline comes first; undated work last", () => {
    expect(focusOf([task("open", "accepted"), task("far", "accepted", at(72)), task("near", "accepted", at(5))], NOW)?.task?.id).toBe("near");
    expect(focusOf([task("open", "accepted")], NOW)).toEqual({ kind: "finish", task: expect.objectContaining({ id: "open" }) });
  });
  it("nothing to press: all handed in, closed, or no orders at all", () => {
    expect(focusOf([task("in", "pending_review", at(1)), task("done", "done"), task("no", "declined")], NOW)).toBeNull();
    expect(focusOf([], NOW)).toBeNull();
  });
});

describe("focusCalls — the loud focus", () => {
  it("what the tab badge counts, and the report", () => {
    expect(focusCalls(focusOf([task("new", "sent")], NOW), NOW)).toBe(true);
    expect(focusCalls(focusOf([task("late", "accepted", at(-1))], NOW), NOW)).toBe(true);
    expect(focusCalls(focusOf([], NOW, { asking: true }), NOW)).toBe(true);
    expect(focusCalls(focusOf([task("calm", "accepted", at(5))], NOW), NOW)).toBe(false);
    expect(focusCalls(null, NOW)).toBe(false);
  });
});
