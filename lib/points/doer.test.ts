import { describe, expect, it } from "vitest";

import { echoDoerOf, reactionGoesTo, reactionsByTask, type ChainRow } from "./doer";

const row = (id: string, from: string, status: string, name: string, closed: string | null = "2026-11-30T05:00:00Z"): ChainRow => ({
  id,
  delegated_from: from,
  status,
  created_at: "2026-11-29T05:00:00Z",
  closed_at: closed,
  assignee: { full_name: name },
});

describe("echoDoerOf (D-237)", () => {
  it("the person of the last accepted link, down a chain of any length — as react_to_task walks it", () => {
    // director → Марат → (Мади, head of a group) → Дана
    const rows = [row("s1", "t", "done", "Мади Каримов"), row("s2", "s1", "done", "Дана Жумабаева")];
    expect(echoDoerOf(rows, "t")).toBe("Дана Жумабаева");
  });

  it("work not accepted yet, taken back or still in hand did not go up; of two accepted the latest closed counts", () => {
    expect(echoDoerOf([row("s1", "t", "pending_review", "Айгуль Сейтказиева", null)], "t")).toBeNull();
    expect(echoDoerOf([row("s1", "t", "revoked", "Стас Ковалев"), row("s2", "t", "accepted", "Айгуль Сейтказиева", null)], "t")).toBeNull();
    const twice = [row("a", "t", "done", "Стас Ковалев", "2026-11-28T05:00:00Z"), row("b", "t", "done", "Айгуль Сейтказиева", "2026-11-30T05:00:00Z")];
    expect(echoDoerOf(twice, "t")).toBe("Айгуль Сейтказиева");
    // the group's head accepted it himself, the person below never handed in: the group's head did it
    expect(echoDoerOf([row("s1", "t", "done", "Мади Каримов"), row("s2", "s1", "accepted", "Дана Жумабаева", null)], "t")).toBe("Мади Каримов");
  });

  it("nothing below — the task's own person did it", () => {
    expect(echoDoerOf([], "t")).toBeNull();
  });

  it("says who gets the reaction, with its points when they are on", () => {
    expect(reactionGoesTo("Айгуль Сейтказиева", true)).toBe("Реакцию и очки получит тот, кто сделал работу: Айгуль");
    expect(reactionGoesTo("Айгуль Сейтказиева", false)).toBe("Реакцию получит тот, кто сделал работу: Айгуль");
    expect(reactionGoesTo(null, true)).toBeNull();
  });
});

describe("reactionsByTask (D-237)", () => {
  const rows = [
    { task_id: "parent", code: "fire", author_id: "boss", doer_task_id: "sub", doer: { assignee: { full_name: "Айгуль Сейтказиева" } } },
    { task_id: "own", code: "like", author_id: "boss", doer_task_id: null },
  ];

  it("the doer sees the reaction on his own task", () => {
    expect(reactionsByTask(rows, "aigul").byTask).toEqual({ sub: "fire", own: "like" });
  });

  it("the head who passed it down sees it on his task quietly, with whose it is — never as his own", () => {
    const view = reactionsByTask(rows, "marat");
    expect(view.byTask.parent).toBeUndefined();
    expect(view.passed).toEqual({ parent: { code: "fire", doer: "Айгуль Сейтказиева" } });
  });

  it("the one who put it sees it where he put it, the doer's task not lit for him", () => {
    expect(reactionsByTask(rows, "boss")).toEqual({ byTask: { parent: "fire", own: "like" }, passed: {} });
  });

  it("rows read before the doer's column was there read as before", () => {
    expect(reactionsByTask([{ task_id: "t", code: "heart" }], "boss").byTask).toEqual({ t: "heart" });
    // the doer's name not readable: the reaction still goes to his task
    expect(reactionsByTask([{ task_id: "t", code: "heart", author_id: "boss", doer_task_id: "s" }], "x").passed.t).toEqual({ code: "heart", doer: null });
  });
});
