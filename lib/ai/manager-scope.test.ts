import { describe, expect, it } from "vitest";

import { MANAGER_KINDS, scopeForSpeaker } from "./manager-scope";

const batch = [
  { kind: "task", title: "Сверка" },
  { kind: "announcement", text: "Собрание в 10" },
  { kind: "delegation", title: "Передай Ерлану" },
  { kind: "event", title: "Планёрка" },
  { kind: "points", amount: 5 },
  { kind: "note", text: "мысль" },
  { kind: "reminder", text: "позвонить" },
  { kind: "recurrence", title: "Отчёт по пятницам" },
  { kind: "query", text: "сколько задач" },
];

describe("what a head may give by voice (D-222)", () => {
  it("keeps the director's batch whole", () => {
    const scoped = scopeForSpeaker("director", batch);
    expect(scoped.entities).toEqual(batch);
    expect(scoped.dropped).toBe(0);
  });

  it("leaves a head the tasks only, in their order, and counts the rest", () => {
    const scoped = scopeForSpeaker("manager", batch);
    expect(scoped.entities.map((entity) => entity.kind)).toEqual(["task", "delegation"]);
    expect(scoped.dropped).toBe(7);
  });

  it("drops nothing from a head's batch of tasks, and an empty batch stays empty", () => {
    expect(scopeForSpeaker("manager", [batch[0]])).toEqual({ entities: [batch[0]], dropped: 0 });
    expect(scopeForSpeaker("manager", [])).toEqual({ entities: [], dropped: 0 });
  });

  it("names the same kinds confirm_voice_batch takes from a head", () => {
    expect([...MANAGER_KINDS].sort()).toEqual(["delegation", "task"]);
  });

  it("does not hand back the caller's array", () => {
    const input = [batch[0]];
    expect(scopeForSpeaker("director", input).entities).not.toBe(input);
  });
});
