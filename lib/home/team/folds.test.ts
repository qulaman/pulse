import { describe, expect, it } from "vitest";

import { awaitedHint, headcountWords, HINT_PIECES, homeWaits, loadFacts, ownHint, ownQuiet, peopleHint, shownWith, teamHello, weekHint } from "./folds";
import type { TeamLoad, TeamPerson } from "./people";

const NOW = new Date("2026-12-09T10:00:00Z");
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR).toISOString();
const person = (name: string, active = 0) => ({ name, active }) as TeamPerson;
const load = (change: Partial<TeamLoad>): TeamLoad => ({ total: 8, away: 1, free: [], heavy: [], busy: 7, ...change });

describe("homeWaits — whether anything waits for the head's own tap", () => {
  it("a calm day waits for nothing: the people stand open", () => {
    expect(homeWaits({ yours: 0, ownCalls: 0 }, 0)).toBe(false);
  });
  it("a decision, a late task, his own order or an order nobody takes — each is a wait", () => {
    expect(homeWaits({ yours: 1, ownCalls: 0 }, 0)).toBe(true);
    expect(homeWaits({ yours: 0, ownCalls: 2 }, 0)).toBe(true);
    expect(homeWaits({ yours: 0, ownCalls: 0 }, 1)).toBe(true);
  });
});

describe("shownWith — the cards of a queue the home has room for", () => {
  const queue = ["a", "b", "c", "d", "e"];
  it("nothing held by hand: the first of the queue", () => {
    expect(shownWith(queue, 3, () => false)).toEqual(["a", "b", "c"]);
  });
  it("the card the hand opened is among the first: nothing changes", () => {
    expect(shownWith(queue, 3, (id) => id === "b")).toEqual(["a", "b", "c"]);
  });
  it("work that came pushed it down: it keeps the last place, the number of cards is the same", () => {
    expect(shownWith(queue, 3, (id) => id === "e")).toEqual(["a", "b", "e"]);
  });
  it("it has left the queue (decided): the first of the queue again", () => {
    expect(shownWith(queue, 3, (id) => id === "z")).toEqual(["a", "b", "c"]);
  });
  it("a queue shorter than the room is shown whole", () => {
    expect(shownWith(["a"], 3, (id) => id === "a")).toEqual(["a"]);
  });
});

describe("ownQuiet — his own orders under «Ваши дела»", () => {
  const own = [
    { id: "new", status: "sent", deadline: at(30) },
    { id: "back", status: "rework", deadline: at(50) },
    // inside three hours of its deadline: «Срок близко», a card on top
    { id: "soon", status: "accepted", deadline: at(2) },
    // due today, hours away: still in time
    { id: "today", status: "accepted", deadline: at(5) },
    { id: "going", status: "accepted", deadline: at(70) },
    { id: "passed", status: "accepted", deadline: at(2.5) },
    { id: "handed", status: "pending_review", deadline: at(2) },
    { id: "closed", status: "done", deadline: at(-5) },
  ] as const;

  it("counts what does not call: in time (due today too), passed down, handed in — never the cards on top, never the closed", () => {
    expect(ownQuiet(own, NOW, (id) => id === "passed")).toEqual({ count: 4, working: 3, review: 1 });
  });
  it("what the block of his orders out of his hands draws is not counted under the row again (D-269)", () => {
    expect(ownQuiet(own, NOW, (id) => id === "passed", new Set(["passed", "handed"]))).toEqual({ count: 2, working: 2, review: 0 });
  });
  it("the hint names the stages; with nothing under the row it says where his work is", () => {
    expect(ownHint({ count: 3, working: 2, review: 1 }, 2)).toBe("2 в работе · 1 на проверке");
    expect(ownHint({ count: 1, working: 0, review: 1 }, 0)).toBe("1 на проверке");
    expect(ownHint({ count: 0, working: 0, review: 0 }, 3)).toBe("что ждёт вас — наверху");
    expect(ownHint({ count: 0, working: 0, review: 0 }, 0)).toBe("поручений нет");
    // nothing under the row, his orders passed down or handed in: they are in their block, not gone
    expect(ownHint({ count: 0, working: 0, review: 0 }, 0, { passed: 2, handed: 0 })).toBe("делегированные — выше");
    expect(ownHint({ count: 0, working: 0, review: 0 }, 0, { passed: 0, handed: 1 })).toBe("сданные — выше");
    expect(ownHint({ count: 0, working: 0, review: 0 }, 0, { passed: 1, handed: 1 })).toBe("делегированные и сданные — выше");
  });
});

describe("the people in numbers that close — one base: everybody of the branch without the head", () => {
  it("the top line says the people and, in words, who is not at work", () => {
    expect(headcountWords({ total: 8, away: 1 })).toBe("8 человек · 1 не на месте");
    expect(headcountWords({ total: 3, away: 0 })).toBe("3 человека");
    expect(headcountWords({ total: 0, away: 0 })).toBe("");
    expect(teamHello("Продажи", { total: 8, away: 1 })).toBe("Продажи · 8 человек · 1 не на месте");
    expect(teamHello(null, { total: 21, away: 0 })).toBe("Отдел · 21 человек");
    expect(teamHello("Продажи", { total: 0, away: 0 })).toBe("Продажи");
  });
  it("a long name keeps the people and leaves the absent to the people's own row — the line is never cut", () => {
    expect(teamHello("Отдел оптовых продаж и логистики", { total: 12, away: 2 })).toBe("Отдел оптовых продаж и логистики · 12 человек");
  });
  it("«заняты» is counted of everybody — the number of the row and of the top line", () => {
    // 6 busy + Тимур free + 1 away = 8
    expect(peopleHint(load({ busy: 6, free: [person("Тимур Ахметов")] }))).toEqual(["заняты 6 из 8", "без дел: Тимур", "не на месте: 1"]);
  });
  it("one is named, a crowd is counted", () => {
    expect(peopleHint(load({ total: 10, away: 0, busy: 7, free: [person("Мади К"), person("Гульнара О"), person("Руслан К")], heavy: [person("Стас Ковалев", 6)] }))).toEqual(["заняты 7 из 10", "без дел: 3", "много дел: Стас"]);
  });
  it("nobody at work: the row says how many are away", () => {
    expect(peopleHint(load({ total: 2, away: 2, busy: 0 }))).toEqual(["не на месте: 2"]);
  });
  it("the line over the circles says the same two facts as the folded row, with the names in full", () => {
    const facts = loadFacts(load({ busy: 5, free: [person("Тимур Ахметов"), person("Гульнара Омарова")], heavy: [person("Стас Ковалев", 6)] }));
    expect(facts.map((fact) => fact.key)).toEqual(["busy", "free", "heavy", "away"]);
    expect(facts.slice(0, HINT_PIECES).map((fact) => `${fact.label}: ${fact.full}`)).toEqual(["заняты: 5 из 8", "без дел: Тимур, Гульнара"]);
    // with nobody free the second fact is who carries a lot, with how much
    expect(loadFacts(load({ busy: 7, heavy: [person("Стас Ковалев", 6)] }))[1]).toMatchObject({ key: "heavy", full: "Стас · 6", short: "Стас" });
    // …and with neither — who is away: the «из 8» beside it closes
    expect(loadFacts(load({ busy: 7 })).map((fact) => fact.key)).toEqual(["busy", "away"]);
  });
});

describe("weekHint — the folded «Неделя отдела»", () => {
  const top = [
    { id: "a", name: "Стас Ковалев", points: 120, me: false },
    { id: "b", name: "Марат Оспанов", points: 40, me: true },
  ];
  it("the number with its word, then who leads", () => {
    expect(weekHint({ top, mine: { place: 2, points: 40 }, total: 160 })).toBe("160 очков · впереди Стас");
    expect(weekHint({ top: [top[1]], mine: { place: 1, points: 41 }, total: 41 })).toBe("41 очко · впереди вы");
  });
  it("an empty week says so", () => {
    expect(weekHint({ top: [], mine: null, total: 0 })).toBe("очков за неделю пока нет");
  });
});

describe("awaitedHint — the folded «Отчёты за день»", () => {
  const rows = (...names: string[]) => names.map((full_name) => ({ full_name }));
  it("names the first and counts the rest", () => {
    expect(awaitedHint(rows("Стас Ковалев", "Мади К", "Дана Ж", "Тимур А"))).toBe("ждём: Стас и ещё 3");
    expect(awaitedHint(rows("Мади К"))).toBe("ждём: Мади");
  });
  it("who is not at work owes no report: said beside it, so «3 из 7» under «8 человек» closes", () => {
    expect(awaitedHint(rows("Стас Ковалев", "Мади К", "Дана Ж", "Тимур А"), 1)).toBe("ждём: Стас и ещё 3 · не ждём: 1");
    expect(awaitedHint([], 2)).toBe("не ждём: 2");
  });
  it("a line too long for the row steps back to the count — never cut", () => {
    expect(awaitedHint(rows("Константин Константинопольский", "Стас К", "Тимур А"), 2)).toBe("ждём: 3 · не ждём: 2");
  });
  it("nobody is awaited and everybody is at work — no hint", () => {
    expect(awaitedHint([])).toBe("");
  });
});
