import { describe, expect, it } from "vitest";

import { aboveSteps, delegatedAtOf, delegatedPath, handoffLine, handoffSteps, handoffTime, passedByHolderOf, passedFromOf } from "./handoffs";
import type { Step } from "./overview";
import { dativeFirst, dativeName } from "./issued";

// 2026-11-30 12:00 Aqtobe
const NOW = new Date("2026-11-30T07:00:00Z");
const at = (hhmm: string, day = "2026-11-30") => new Date(`${day}T${hhmm}:00+05:00`).toISOString();

describe("the dative of a name (D-226: «Делегировано Стасу»)", () => {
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
    // …and the work waits for the head: he accepts it first, only then the task goes up
    expect(steps.map((step) => handoffLine(step, NOW))).toEqual(["Делегировано Стасу · 11:48", "Стас · принято · 11:52", "Стас · сдано · 14:10", "Ждёт приёмки"]);
    expect(steps.every((step) => step.anchor === "work")).toBe(true);
    expect(handoffSteps({ delegate: subtask, holder: "Аян Садиржанович" }).at(-1)).toMatchObject({ key: "awaits", text: "Проверяет Аян", state: "warn", at: "" });
  });

  it("the head accepted the work: «Принята» with its time, nobody checks any more", () => {
    const steps = handoffSteps({ delegate: { ...subtask, status: "done", closed_at: at("14:30") }, holder: "Аян Садиржанович" });
    expect(steps.map((step) => handoffLine(step, NOW))).toEqual(["Делегировано Стасу · 11:49", "Стас · принято · 11:52", "Стас · сдано · 14:10", "Принята · 14:30"]);
  });

  it("not taken yet: only the delegation; the subtask's birth when the system line is not read", () => {
    const steps = handoffSteps({ delegate: { ...subtask, status: "sent", accepted_at: null, completed_at: null } });
    expect(steps.map((step) => handoffLine(step, NOW))).toEqual(["Делегировано Стасу · 11:49", "Стас · ещё не принято"]);
  });

  it("refused: «Стас · отказ» in red", () => {
    const steps = handoffSteps({ delegate: { ...subtask, status: "declined", completed_at: null, closed_at: at("12:05") } });
    expect(steps.at(-1)).toMatchObject({ text: "Стас · отказ", state: "bad" });
  });

  it("a subtask taken back says nothing", () => {
    expect(handoffSteps({ delegate: { ...subtask, status: "revoked" } })).toEqual([]);
  });
});

describe("delegatedPath — «Делегирована» is a station of the line (the owner, 2026-11-30; D-269)", () => {
  const subtask = { id: "sub", status: "accepted" as const, created_at: at("11:49"), accepted_at: at("11:52"), completed_at: null, closed_at: null, assignee: { full_name: "Стас Ибраев" } };
  const station = (key: string, label: string, state: Step["state"], time: string | null = null): Step => ({ key, label, at: time, state });
  const inWork = [station("handed", "Поручено", "done", at("11:40")), station("work", "В работе", "current", at("11:45")), station("review", "На проверке", "todo"), station("closed", "Готово", "todo")];
  const shape = (steps: readonly Step[]) => steps.map((step) => `${step.label}:${step.state}`);

  it("a task not delegated keeps its four stations and its branch", () => {
    const passed = handoffSteps({ passedFrom: { name: "Марат Оспанов", at: at("11:49") } });
    expect(delegatedPath(inWork, passed)).toEqual({ steps: inWork, branch: passed });
    expect(delegatedPath(inWork, [])).toEqual({ steps: inWork, branch: [] });
  });

  it("the person works: the task waits at «Делегирована», «В работе» is passed", () => {
    const { steps, branch } = delegatedPath(inWork, handoffSteps({ delegate: subtask }));
    expect(shape(steps)).toEqual(["Поручено:done", "В работе:done", "Делегирована:current", "На проверке:todo", "Готово:todo"]);
    expect(steps[2]).toMatchObject({ key: "delegated", at: at("11:49") });
    // what the person did hangs under the new station; the delegation itself is the station
    expect(branch.map((step) => [step.text, step.anchor])).toEqual([["Стас · принято", "delegated"]]);
  });

  it("a late task is red at «Делегирована», not at «В работе»", () => {
    const late = inWork.map((step) => (step.key === "work" ? { ...step, state: "bad" as const } : step));
    expect(shape(delegatedPath(late, handoffSteps({ delegate: subtask })).steps).slice(1, 3)).toEqual(["В работе:done", "Делегирована:bad"]);
  });

  it("the person handed the work in: it waits for the head — the director's «На проверке» is not lit yet", () => {
    const handedIn = { ...subtask, status: "pending_review" as const, completed_at: at("14:10") };
    const { steps, branch } = delegatedPath(inWork, handoffSteps({ delegate: handedIn, holder: "Аян Садиржанович" }));
    expect(shape(steps)).toEqual(["Поручено:done", "В работе:done", "Делегирована:current", "На проверке:todo", "Готово:todo"]);
    expect(branch.map((step) => step.text)).toEqual(["Стас · принято", "Стас · сдано", "Проверяет Аян"]);
  });

  it("the head accepted it and the task went up: «Делегирована» is passed, «На проверке» is the director's", () => {
    const accepted = { ...subtask, status: "done" as const, completed_at: at("14:10"), closed_at: at("14:30") };
    const review = [inWork[0]!, station("work", "В работе", "done", at("11:45")), station("review", "На проверке", "current", at("14:30")), inWork[3]!];
    const { steps, branch } = delegatedPath(review, handoffSteps({ delegate: accepted }));
    expect(shape(steps)).toEqual(["Поручено:done", "В работе:done", "Делегирована:done", "На проверке:current", "Готово:todo"]);
    expect(branch.map((step) => step.text)).toEqual(["Стас · принято", "Стас · сдано", "Принята"]);
  });

  it("a refused or reworked task with a live subtask keeps four stations: «Отказ» and «Доработка» are never ticked as passed", () => {
    const refused = [inWork[0]!, station("work", "Отказ", "bad", at("12:00")), inWork[2]!, inWork[3]!];
    const rework = [inWork[0]!, station("work", "Доработка", "warn"), inWork[2]!, inWork[3]!];
    const handoffs = handoffSteps({ delegate: subtask });
    expect(delegatedPath(refused, handoffs)).toEqual({ steps: refused, branch: handoffs });
    expect(delegatedPath(rework, handoffs)).toEqual({ steps: rework, branch: handoffs });
  });

  it("sent back for rework after the work was accepted: four stations, the history stays a branch of «Доработка»", () => {
    const accepted = { ...subtask, status: "done" as const, completed_at: at("14:10"), closed_at: at("14:30") };
    const rework = [inWork[0]!, station("work", "Доработка", "warn"), inWork[2]!, inWork[3]!];
    const handoffs = handoffSteps({ delegate: accepted });
    expect(delegatedPath(rework, handoffs)).toEqual({ steps: rework, branch: handoffs });
  });
});

describe("aboveSteps — the doer's work accepted, the order above still open (D-269)", () => {
  const work = { status: "done" as const, closed_at: at("14:30"), author: { full_name: "Марат Оспанов" } };

  it("accepted by the head, the director checks the order: two steps under «На проверке»", () => {
    const steps = aboveSteps({ ...work, above_status: "pending_review", above_lane: "director" });
    expect(steps.map((step) => [handoffLine(step, NOW), step.anchor, step.state])).toEqual([
      ["Принято · Марат · 14:30", "review", "done"],
      ["Проверяет директор", "review", "current"],
    ]);
    expect(aboveSteps({ ...work, above_status: "pending_review", above_lane: "head" }).at(-1)?.text).toBe("Проверяет руководитель");
  });

  it("the order above came back: «Директор вернул на доработку» in orange", () => {
    expect(aboveSteps({ ...work, above_status: "rework", above_lane: "director" }).at(-1)).toMatchObject({ text: "Директор вернул на доработку", state: "redo", at: "" });
    expect(aboveSteps({ ...work, above_status: "accepted", above_lane: "head" }).at(-1)?.text).toBe("Руководитель вернул на доработку");
  });

  it("nothing open above, or not accepted yet: no steps", () => {
    expect(aboveSteps({ ...work, above_status: null, above_lane: null })).toEqual([]);
    expect(aboveSteps({ ...work, above_status: "done", above_lane: "director" })).toEqual([]);
    expect(aboveSteps({ ...work, status: "pending_review", above_status: "pending_review", above_lane: "director" })).toEqual([]);
  });
});

describe("handoffSteps — a task passed on (D-226)", () => {
  it("the old one: «Передано Айгуль» at the closed station; the new one: «передано от Марата» at the first", () => {
    expect(handoffSteps({ passed: { to: "Айгуль Сейтказиева", at: at("11:49") } }).map((step) => [handoffLine(step, NOW), step.anchor])).toEqual([["Передано Айгуль · 11:49", "closed"]]);
    expect(handoffSteps({ passedFrom: { name: "Марат Оспанов", at: at("11:49") } }).map((step) => [handoffLine(step, NOW), step.anchor])).toEqual([["передано от Марата · 11:49", "handed"]]);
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
    // the director reassigning a task: not «передано»
    expect(passedFromOf([{ ...copy[0]!, sender_id: "boss", sender: { full_name: "Тимур Директоров" } }])).toBeNull();
  });
});

describe("handoffSteps — the reader of a hand-in below (D-269)", () => {
  const handed = { id: "sub", status: "pending_review" as const, created_at: at("11:49"), accepted_at: at("11:52"), completed_at: at("14:10"), closed_at: null, assignee: { full_name: "Стас Ибраев" } };

  it("the holder: his own move, in amber; the reader above: the holder's business, quietly; no reader — as before", () => {
    expect(handoffSteps({ delegate: handed, holder: "Аян Садиржанович", reader: "holder" }).at(-1)).toMatchObject({ key: "awaits", text: "Ждёт вашей проверки", state: "warn" });
    expect(handoffSteps({ delegate: handed, holder: "Аян Садиржанович", reader: "above" }).at(-1)).toMatchObject({ key: "awaits", text: "Проверяет Аян", state: "current" });
    expect(handoffSteps({ delegate: handed, holder: "Аян Садиржанович" }).at(-1)).toMatchObject({ key: "awaits", text: "Проверяет Аян", state: "warn" });
  });
});
