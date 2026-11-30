import { describe, expect, it } from "vitest";

import { delegatedAtOf, handoffLine, handoffSteps, handoffTime, passedByHolderOf, passedFromOf } from "./handoffs";
import { dativeFirst, dativeName } from "./issued";

// 2026-11-30 12:00 Aqtobe
const NOW = new Date("2026-11-30T07:00:00Z");
const at = (hhmm: string, day = "2026-11-30") => new Date(`${day}T${hhmm}:00+05:00`).toISOString();

describe("the dative of a name (D-226: «Делегировал Стасу»)", () => {
  it("declines the first name by its ending and the surname's gender", () => {
    expect(dativeFirst("Стас", "m")).toBe("Стасу");
    expect(dativeFirst("Дана", "f")).toBe("Дане");
    expect(dativeFirst("Алия", "f")).toBe("Алии");
    expect(dativeFirst("Сергей", "m")).toBe("Сергею");
    expect(dativeFirst("Айгуль", "f")).toBe("Айгуль");
    expect(dativeFirst("Мади", "m")).toBe("Мади");
    // a consonant with no gender known: as the roster has it
    expect(dativeFirst("Стас", null)).toBe("Стас");
    expect(dativeName("Стас Ибраев")).toBe("Стасу");
    expect(dativeName("Айгуль Сейтказиева")).toBe("Айгуль");
  });
});

describe("handoffSteps — a delegated task (D-226)", () => {
  const subtask = { id: "sub", status: "pending_review" as const, created_at: at("11:49"), accepted_at: at("11:52"), completed_at: at("14:10"), closed_at: null, assignee: { full_name: "Стас Ибраев" } };

  it("delegated, taken and handed in — each with its time", () => {
    const steps = handoffSteps({ delegate: subtask, delegatedAt: at("11:48") });
    expect(steps.map((step) => handoffLine(step, NOW))).toEqual(["Делегировал Стасу · 11:48", "Стас принял · 11:52", "Стас сдал · 14:10"]);
    expect(steps.every((step) => step.anchor === "work")).toBe(true);
  });

  it("not taken yet: only the delegation; the subtask's birth when the system line is not read", () => {
    const steps = handoffSteps({ delegate: { ...subtask, status: "sent", accepted_at: null, completed_at: null } });
    expect(steps.map((step) => handoffLine(step, NOW))).toEqual(["Делегировал Стасу · 11:49"]);
  });

  it("refused: «Стас не может» in red", () => {
    const steps = handoffSteps({ delegate: { ...subtask, status: "declined", completed_at: null, closed_at: at("12:05") } });
    expect(steps.at(-1)).toMatchObject({ text: "Стас не может", state: "bad" });
  });

  it("a subtask taken back says nothing", () => {
    expect(handoffSteps({ delegate: { ...subtask, status: "revoked" } })).toEqual([]);
  });
});

describe("handoffSteps — a task passed on (D-226)", () => {
  it("the old one: «Передал Айгуль» at the closed station; the new one: «передал Марат» at the first", () => {
    expect(handoffSteps({ passed: { to: "Айгуль Сейтказиева", at: at("11:49") } }).map((step) => [handoffLine(step, NOW), step.anchor])).toEqual([["Передал Айгуль · 11:49", "closed"]]);
    expect(handoffSteps({ passedFrom: { name: "Марат Оспанов", at: at("11:49") } }).map((step) => [handoffLine(step, NOW), step.anchor])).toEqual([["передал Марат · 11:49", "handed"]]);
  });

  it("another day says the day and the time", () => {
    expect(handoffTime(at("11:49", "2026-11-29"), NOW)).toBe("вчера 11:49");
  });
});

describe("the times from the thread", () => {
  const messages = [
    { type: "system", content: "Делегировал: Стас Ибраев", meta: { delegated_to: "sub", assignee_id: "stas" }, created_at: at("11:48"), sender_id: "marat" },
    { type: "system", content: "Передана: Айгуль Сейтказиева", meta: { reassigned_to: "new", assignee_id: "aigul" }, created_at: at("15:00"), sender_id: "marat" },
  ];

  it("when the head delegated", () => {
    expect(delegatedAtOf(messages, "sub")).toBe(at("11:48"));
    expect(delegatedAtOf(messages, "other")).toBeNull();
  });

  it("passed on by its holder — not by the director", () => {
    expect(passedByHolderOf(messages, { assignee_id: "marat", passed: { full_name: "Айгуль Сейтказиева" } })).toEqual({ to: "Айгуль Сейтказиева", at: at("15:00") });
    expect(passedByHolderOf(messages, { assignee_id: "somebody-else" })).toBeNull();
  });

  it("the new task: who handed it on himself", () => {
    const copy = [{ type: "system", content: "Передана от Марат Оспанов", meta: { passed_from: "old", from_assignee_id: "marat" }, created_at: at("15:00"), sender_id: "marat", sender: { full_name: "Марат Оспанов" } }];
    expect(passedFromOf(copy)).toEqual({ name: "Марат Оспанов", at: at("15:00") });
    // the director reassigning a task: not «передал»
    expect(passedFromOf([{ ...copy[0]!, sender_id: "boss", sender: { full_name: "Тимур Директоров" } }])).toBeNull();
  });
});
