import { describe, expect, it } from "vitest";

import { focusCalls, focusOf, standingOf, steadyFocus } from "./focus";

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

describe("steadyFocus — the main deed does not change under the thumb", () => {
  const work = task("work", "accepted", at(72));
  const stand = (tasks: Parameters<typeof focusOf>[0]) => standingOf(focusOf(tasks, NOW));
  it("a new order that comes while work stands on top does not take its place", () => {
    const standing = stand([work]);
    const now = [task("new", "sent", at(2)), work];
    expect(focusOf(now, NOW)?.task?.id).toBe("new");
    expect(steadyFocus(focusOf(now, NOW), standing, now)).toEqual({ kind: "finish", task: work });
  });
  it("neither does a return, nor a deadline that started to burn, nor a newer order with an earlier deadline", () => {
    const standing = stand([work]);
    for (const comer of [task("back", "rework", at(1)), task("hot", "accepted", at(0.5)), task("late", "in_progress", at(-1))]) {
      expect(steadyFocus(focusOf([comer, work], NOW), standing, [comer, work])?.task?.id).toBe("work");
    }
    const first = task("first", "sent", at(9));
    const sooner = task("sooner", "sent", at(1));
    expect(focusOf([first, sooner], NOW)?.task?.id).toBe("sooner");
    expect(steadyFocus(focusOf([first, sooner], NOW), stand([first]), [first, sooner])).toEqual({ kind: "accept", task: first });
  });
  it("with no main deed standing the newcomer is the main deed at once", () => {
    const now = [task("new", "sent", at(2)), work];
    expect(steadyFocus(focusOf(now, NOW), null, now)?.task?.id).toBe("new");
    // nothing in hand at all a moment ago
    expect(steadyFocus(focusOf([task("new", "sent")], NOW), stand([]), [task("new", "sent")])?.task?.id).toBe("new");
  });
  it("the standing deed gone — taken, handed in, recalled — the next one comes up", () => {
    const fresh = task("new", "sent", at(2));
    const other = task("other", "sent", at(5));
    const standing = stand([fresh, other]);
    expect(standing).toEqual({ kind: "task", id: "new", status: "sent" });
    // «Принял»: the order is in work now, it does not stand as the deed to accept any more
    const taken = [{ ...fresh, status: "accepted" as const }, other];
    expect(steadyFocus(focusOf(taken, NOW), standing, taken)?.task?.id).toBe("other");
    // handed in
    const handed = [{ ...work, status: "pending_review" as const }, other];
    expect(steadyFocus(focusOf(handed, NOW), stand([work]), handed)?.task?.id).toBe("other");
    // recalled: not among the orders any more
    expect(steadyFocus(focusOf([other], NOW), stand([work]), [other])?.task?.id).toBe("other");
    expect(steadyFocus(focusOf([{ ...work, status: "revoked" as const }, other], NOW), stand([work]), [{ ...work, status: "revoked" as const }, other])?.task?.id).toBe("other");
  });
  it("back on the screen (nothing handed as standing) the pick is the natural one", () => {
    const now = [task("new", "sent", at(2)), work];
    expect(steadyFocus(focusOf(now, NOW), null, now)).toEqual(focusOf(now, NOW));
  });
  it("the same deed stays itself and reads its fresh row", () => {
    const moved = { ...work, deadline: at(80) };
    expect(steadyFocus(focusOf([moved], NOW), stand([work]), [moved])?.task).toBe(moved);
    const held = [task("new", "sent"), moved];
    expect(steadyFocus(focusOf(held, NOW), stand([work]), held)?.task).toBe(moved);
  });
  it("the evening's report stands while the evening asks for it, and gives way once handed in", () => {
    const now = [task("new", "sent", at(2))];
    const report = standingOf(focusOf([], NOW, { asking: true }));
    expect(report).toEqual({ kind: "report" });
    expect(steadyFocus(focusOf(now, NOW, { asking: true }), report, now, { asking: true })).toEqual({ kind: "report", task: null });
    expect(steadyFocus(focusOf(now, NOW), report, now, { asking: false })?.task?.id).toBe("new");
  });
  it("nothing to do at all is nothing, whatever stood", () => {
    expect(steadyFocus(focusOf([], NOW), stand([work]), [])).toBeNull();
  });
});
