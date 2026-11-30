import { describe, expect, it } from "vitest";

import { closedIn30, finishedOf, isEcho, taskStageParts, withoutEcho } from "./counts";

const NOW = Date.parse("2026-11-24T05:00:00Z");
const day = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

// the review's card: four accepted within 30 days, one recalled — «4 закрыто» beside «Закрытые · 5»
const TASKS = [
  { status: "done" as const, closed_at: day(1) },
  { status: "done" as const, closed_at: day(3) },
  { status: "done" as const, closed_at: day(10) },
  { status: "done" as const, closed_at: day(29) },
  { status: "revoked" as const, closed_at: day(2) },
  { status: "done" as const, closed_at: day(31) },
  { status: "accepted" as const, closed_at: null },
];

describe("a person's counts", () => {
  it("«закрыто за 30 дн.» is accepted within 30 days only", () => {
    expect(closedIn30(TASKS, NOW)).toBe(4);
    expect(closedIn30([], NOW)).toBe(0);
  });

  it("«История» is every finished task — a different word for a different set", () => {
    expect(finishedOf(TASKS)).toHaveLength(6);
  });

  it("a head's task his person did is not his «закрыто» (R16, D-230)", () => {
    const done = (subs: { status: "done" | "pending_review" | "revoked" | "accepted" }[]) => ({ status: "done" as const, closed_at: day(2), subs });
    // Марат delegated three: Айгуль did two (accepted, and handed in when the two crossed); the third he took back
    expect(closedIn30([done([{ status: "done" }]), done([{ status: "pending_review" }]), done([{ status: "revoked" }]), done([])], NOW)).toBe(2);
    // returned by the director and delegated again: two subtasks, still one task, and still not his
    expect(closedIn30([done([{ status: "done" }, { status: "done" }])], NOW)).toBe(0);
  });
});

describe("isEcho — the client's task_echo (D-230)", () => {
  it("an open task echoes a live subtask, not a finished one", () => {
    expect(isEcho({ status: "accepted", subs: [{ status: "sent" }] })).toBe(true);
    expect(isEcho({ status: "accepted", subs: [{ status: "scheduled" }] })).toBe(true);
    expect(isEcho({ status: "rework", subs: [{ status: "pending_review" }] })).toBe(true);
    expect(isEcho({ status: "accepted", subs: [{ status: "done" }] })).toBe(false);
    expect(isEcho({ status: "accepted", subs: [{ status: "revoked" }, { status: "declined" }] })).toBe(false);
  });

  it("a task handed in or accepted echoes a subtask handed in or accepted", () => {
    expect(isEcho({ status: "pending_review", subs: [{ status: "done" }] })).toBe(true);
    expect(isEcho({ status: "done", subs: [{ status: "pending_review" }] })).toBe(true);
    expect(isEcho({ status: "done", subs: [{ status: "accepted" }] })).toBe(false);
  });

  it("the two crossed: a subtask recalled in the very moment the task was accepted keeps it an echo", () => {
    const at = "2026-11-20T09:15:00.123456+00:00";
    // the cascade closes the subtask in the director's acceptance — the same instant, another offset of it too
    expect(isEcho({ status: "done", closed_at: at, subs: [{ status: "revoked", closed_at: at }] })).toBe(true);
    expect(isEcho({ status: "done", closed_at: at, subs: [{ status: "revoked", closed_at: "2026-11-20T14:15:00.123+05:00" }] })).toBe(true);
    // recalled by hand earlier — the head took it back and did it himself: his own
    expect(isEcho({ status: "done", closed_at: at, subs: [{ status: "revoked", closed_at: "2026-11-19T16:00:00+00:00" }] })).toBe(false);
    // no closing to compare — a read without it, or a task not accepted yet — no crossing
    expect(isEcho({ status: "done", closed_at: at, subs: [{ status: "revoked" }] })).toBe(false);
    expect(isEcho({ status: "pending_review", closed_at: null, subs: [{ status: "revoked", closed_at: at }] })).toBe(false);
    // an open task never echoes a recalled subtask
    expect(isEcho({ status: "accepted", closed_at: at, subs: [{ status: "revoked", closed_at: at }] })).toBe(false);
    expect(closedIn30([{ status: "done", closed_at: day(2), subs: [{ status: "revoked", closed_at: day(2) }] }], NOW)).toBe(0);
  });

  it("closed otherwise, or read without its subtasks, it is the person's own", () => {
    expect(isEcho({ status: "revoked", subs: [{ status: "done" }] })).toBe(false);
    expect(isEcho({ status: "declined", subs: [{ status: "sent" }] })).toBe(false);
    expect(isEcho({ status: "done" })).toBe(false);
    expect(isEcho({ status: "done", subs: null })).toBe(false);
  });

  it("withoutEcho keeps the person's own work in its order", () => {
    const own = { id: "a", status: "done" as const, subs: [] };
    const echo = { id: "b", status: "done" as const, subs: [{ status: "done" as const }] };
    const late = { id: "c", status: "pending_review" as const, subs: [{ status: "revoked" as const }] };
    expect(withoutEcho([own, echo, late]).map((task) => task.id)).toEqual(["a", "c"]);
  });
});

describe("taskStageParts — the head of «Команда» names the stages honestly (§4.4)", () => {
  it("a task given and not accepted is not «в работе»", () => {
    expect(taskStageParts(0, 0, 1)).toEqual(["1 задача не принята"]);
    expect(taskStageParts(0, 0, 3)).toEqual(["3 задачи не приняты"]);
  });

  it("the noun once, on the first stage that has anything", () => {
    expect(taskStageParts(2, 1, 1)).toEqual(["2 задачи в работе", "1 на проверке", "1 не принята"]);
    expect(taskStageParts(0, 5, 0)).toEqual(["5 задач на проверке"]);
    expect(taskStageParts(0, 0, 0)).toEqual([]);
  });
});
