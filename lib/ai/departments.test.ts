import { describe, expect, it } from "vitest";

import { resolveMatchingConfig } from "./config";
import {
  departmentNamed,
  departmentNames,
  matchDepartment,
  routeToDepartment,
  wordFit,
  type DepartmentRef,
} from "./departments";
import { matchName, type RosterUser } from "../matchName";

const DEPARTMENTS: DepartmentRef[] = [
  { id: "d-sales", name: "Продажи", head_id: "u-dinara", parent_id: null },
  { id: "d-opt", name: "Опт", head_id: "u-timur", parent_id: "d-sales" },
  { id: "d-acc", name: "Бухгалтерия", head_id: "u-aigul", parent_id: null },
  { id: "d-store", name: "Склад", head_id: null, parent_id: null },
  { id: "d-mkt", name: "Маркетинг", head_id: "u-aliya", parent_id: null },
  { id: "d-sup-sites", name: "Отдел снабжения строительных объектов", head_id: "u-bauyr", parent_id: null },
];

const ROSTER: RosterUser[] = [
  { id: "u-marat", full_name: "Марат Оспанов", aliases: ["Марат"], is_active: true },
  { id: "u-dinara", full_name: "Динара Ахметова", aliases: ["Динара"], is_active: true },
  { id: "u-timur", full_name: "Тимур Салимов", aliases: ["Тимур"], is_active: true },
  { id: "u-aigul", full_name: "Айгуль Сапарова", aliases: ["Айгуль"], is_active: true },
  { id: "u-aliya", full_name: "Алия Нурланова", aliases: ["Алия"], is_active: true },
  { id: "u-bauyr", full_name: "Бауыржан Кайратов", aliases: ["Бауыржан"], is_active: true },
  { id: "u-zhandos", full_name: "Жандос Ермеков", aliases: ["Жандос"], is_active: true },
];

const CFG = resolveMatchingConfig();

const named = (said: string, departments = DEPARTMENTS) => {
  const match = matchDepartment(said, departments);
  return { status: match.status, names: match.options.map((d) => d.name), complete: match.complete };
};

/** The full route: what the model said → the matcher's person → the department's head. */
function route(input: { name?: string | null; query?: string; confidence?: number }, departments = DEPARTMENTS, roster = ROSTER) {
  const said = {
    assignee_name: input.name ?? null,
    assignee_queries: input.query === undefined ? [] : [input.query],
    assignee_confidence: input.confidence ?? 0.9,
  };
  const person = matchName({ ...said, assignee_id: null }, roster, CFG);
  return routeToDepartment(said, person, departments, roster, CFG);
}

describe("wordFit — two forms of one word", () => {
  it("case endings of one word fit", () => {
    expect(wordFit("продаж", "продажи")).toBeGreaterThan(0);
    expect(wordFit("продажам", "продажи")).toBeGreaterThan(0);
    expect(wordFit("складу", "склад")).toBeGreaterThan(0);
    expect(wordFit("бухгалтерии", "бухгалтерия")).toBeGreaterThan(0);
    expect(wordFit("снабжению", "снабжения")).toBeGreaterThan(0);
    expect(wordFit("опта", "опт")).toBeGreaterThan(0);
  });

  it("a short shared beginning is not one word: «Марату» is not «Маркетинг», «Опт» is not «оптика»", () => {
    expect(wordFit("марату", "маркетинг")).toBe(0);
    expect(wordFit("оптика", "опт")).toBe(0);
    expect(wordFit("юридическому", "юристы")).toBe(0);
  });
});

describe("matchDepartment — which department the words mean (D-225)", () => {
  it.each([
    ["отдел продаж", "Продажи"],
    ["отделу продаж", "Продажи"],
    ["продажам", "Продажи"],
    ["в продажи", "Продажи"],
    ["Продажи", "Продажи"],
    ["бухгалтерии", "Бухгалтерия"],
    ["в бухгалтерию", "Бухгалтерия"],
    ["бухгалтерияға", "Бухгалтерия"],
    ["складу", "Склад"],
    ["всему складу", "Склад"],
    ["маркетингу", "Маркетинг"],
    ["отделу опта", "Опт"],
    ["продажам опт", "Опт"],
  ])("«%s» → %s", (said, name) => {
    expect(named(said)).toMatchObject({ status: "matched", names: [name] });
  });

  it("a long name is found by its significant words — «снабжению», «отделу снабжения строительных объектов»", () => {
    expect(named("снабжению")).toMatchObject({ status: "matched", names: ["Отдел снабжения строительных объектов"], complete: false });
    expect(named("отделу снабжения строительных объектов")).toMatchObject({ status: "matched", complete: true });
  });

  it("a nested department is not its parent: «продажам» is «Продажи», not «Опт» inside it", () => {
    expect(named("продажам")).toMatchObject({ status: "matched", names: ["Продажи"] });
  });

  it("two departments the words fit alike are asked about", () => {
    const two: DepartmentRef[] = [
      { id: "a", name: "Снабжение строительных объектов", head_id: "u-bauyr", parent_id: null },
      { id: "b", name: "Снабжение офиса", head_id: "u-zhandos", parent_id: null },
    ];
    expect(named("снабжению", two)).toMatchObject({ status: "ambiguous", names: ["Снабжение офиса", "Снабжение строительных объектов"] });
    // the whole name said settles it
    expect(named("снабжению офиса", two)).toMatchObject({ status: "matched", names: ["Снабжение офиса"] });
  });

  it("the department named whole wins over one that only starts the same", () => {
    const two: DepartmentRef[] = [
      { id: "a", name: "Снабжение", head_id: "u-bauyr", parent_id: null },
      { id: "b", name: "Снабжение офиса", head_id: "u-zhandos", parent_id: null },
    ];
    expect(named("снабжению", two)).toMatchObject({ status: "matched", names: ["Снабжение"] });
  });

  it("a person's name, an unknown department, generic words alone — nothing", () => {
    expect(named("Марату").status).toBe("unmatched");
    expect(named("юридическому отделу").status).toBe("unmatched");
    expect(named("всему отделу").status).toBe("unmatched");
    expect(named("").status).toBe("unmatched");
    expect(named("отделу продаж", []).status).toBe("unmatched");
  });

  it("words of which only part fit are a guess to offer, never an address", () => {
    expect(matchDepartment("отделу продаж срочно", DEPARTMENTS)).toMatchObject({ status: "ambiguous", partial: true });
  });

  it("a loop in the rows does not hang the parent's words", () => {
    const loop: DepartmentRef[] = [
      { id: "a", name: "Опт", head_id: null, parent_id: "b" },
      { id: "b", name: "Розница", head_id: null, parent_id: "a" },
    ];
    expect(named("опту", loop)).toMatchObject({ status: "matched", names: ["Опт"] });
  });
});

describe("departmentNamed — the name the model copied", () => {
  it("finds the department by its name in any case, or by its significant words", () => {
    expect(departmentNamed("продажи", DEPARTMENTS)?.id).toBe("d-sales");
    // «Отдел» is no part of which department it is
    expect(departmentNamed("снабжения строительных объектов", DEPARTMENTS)?.id).toBe("d-sup-sites");
    expect(departmentNamed("снабжение", DEPARTMENTS)).toBeNull();
    expect(departmentNamed("Марат Оспанов", DEPARTMENTS)).toBeNull();
  });
});

describe("departmentNames — what the model is shown", () => {
  it("the names the model sees are sorted, whatever order the rows came in", () => {
    expect(departmentNames([...DEPARTMENTS].reverse())).toEqual(departmentNames(DEPARTMENTS));
    expect(departmentNames(DEPARTMENTS)[0]).toBe("Бухгалтерия");
  });
});

describe("routeToDepartment — the head gets the department's task", () => {
  it("the department the model copied → its head, no yellow chip", () => {
    const match = route({ name: "Продажи", query: "отделу продаж" });
    expect(match).toMatchObject({ status: "matched", user_id: "u-dinara", flag: "ok" });
    expect(match?.department).toEqual({ said: "отделу продаж", options: [{ id: "d-sales", name: "Продажи", head_id: "u-dinara" }], chosen: "d-sales" });
  });

  it("the model named nobody, the words fit a department → its head", () => {
    expect(route({ query: "бухгалтерии" })).toMatchObject({ status: "matched", user_id: "u-aigul", flag: "ok" });
    expect(route({ query: "отделу опта" })).toMatchObject({ status: "matched", user_id: "u-timur" });
  });

  it("part of a long name said → its head, with the yellow chip", () => {
    expect(route({ query: "снабжению" })).toMatchObject({ status: "matched", user_id: "u-bauyr", flag: "check" });
  });

  it("the model unsure of what it copied → the yellow chip", () => {
    expect(route({ name: "Маркетинг", query: "маркетингу", confidence: 0.5 })).toMatchObject({ status: "matched", user_id: "u-aliya", flag: "check" });
  });

  it("a department without a head → nobody, the route says which department", () => {
    const match = route({ name: "Склад", query: "складу" });
    expect(match).toMatchObject({ status: "unmatched", user_id: null, candidates: [] });
    expect(match?.department?.options).toEqual([{ id: "d-store", name: "Склад", head_id: null }]);
  });

  it("a head who is not among the speaker's people counts as no head", () => {
    const left = ROSTER.map((u) => (u.id === "u-dinara" ? { ...u, is_active: false } : u));
    expect(route({ name: "Продажи", query: "продажам" }, DEPARTMENTS, left)).toMatchObject({ status: "unmatched", user_id: null });
  });

  it("a person named is a person: «Марату — отчёт по отделу продаж» stays Марат's", () => {
    expect(route({ name: "Марат Оспанов", query: "Марату" })).toBeNull();
    expect(route({ query: "Марату" })).toBeNull();
  });

  it("a department copied against a person heard by name — the words said win", () => {
    expect(route({ name: "Бухгалтерия", query: "Айгульге" })).toBeNull();
  });

  it("«Маркетингу» is never Марат", () => {
    expect(route({ query: "маркетингу" })).toMatchObject({ status: "matched", user_id: "u-aliya" });
  });

  it("two departments the words fit alike → the card asks, their heads in the order of the options", () => {
    const two: DepartmentRef[] = [
      { id: "a", name: "Снабжение строительных объектов", head_id: "u-bauyr", parent_id: null },
      { id: "b", name: "Снабжение офиса", head_id: "u-zhandos", parent_id: null },
    ];
    // whichever of them the model guessed, the words do not settle it (D-16)
    const match = route({ name: "Снабжение офиса", query: "снабжению" }, two);
    expect(match).toMatchObject({ status: "ambiguous", user_id: null });
    expect(match?.candidates.map((c) => c.user_id)).toEqual(["u-zhandos", "u-bauyr"]);
    expect(match?.department?.options.map((d) => d.name)).toEqual(["Снабжение офиса", "Снабжение строительных объектов"]);
  });

  it("the words name another department whole — they win over the copy", () => {
    expect(route({ name: "Опт", query: "бухгалтерии" })).toMatchObject({ status: "matched", user_id: "u-aigul" });
  });

  it("no departments, an unknown one, the speaker's own «всему отделу» — the person match stands", () => {
    expect(route({ name: "Продажи", query: "продажам" }, [])).toBeNull();
    expect(route({ query: "юридическому отделу" })).toBeNull();
    expect(route({ query: "всему отделу" })).toBeNull();
  });
});

describe("routeToDepartment — a head away is stood in for (D-236)", () => {
  const away = (id: string, availability: string) => ROSTER.map((u) => (u.id === id ? { ...u, availability } : { ...u, availability: "active" }));

  it("the group's head on vacation → the head above at work takes it, the route says whom for", () => {
    const match = route({ query: "отделу опта" }, DEPARTMENTS, away("u-timur", "vacation"));
    expect(match).toMatchObject({ status: "matched", user_id: "u-dinara" });
    expect(match?.candidates).toEqual([{ user_id: "u-dinara", full_name: "Динара Ахметова", score: 1 }]);
    expect(match?.department?.options).toEqual([
      { id: "d-opt", name: "Опт", head_id: "u-dinara", away: { id: "u-timur", full_name: "Тимур Салимов", availability: "vacation" } },
    ]);
  });

  it("a top department's head on sick leave, nobody above → nobody: the card asks, saying the head is away", () => {
    const match = route({ name: "Продажи", query: "продажам" }, DEPARTMENTS, away("u-dinara", "sick"));
    expect(match).toMatchObject({ status: "unmatched", user_id: null, candidates: [] });
    expect(match?.department?.options[0]).toEqual({ id: "d-sales", name: "Продажи", head_id: null, away: { id: "u-dinara", full_name: "Динара Ахметова", availability: "sick" } });
  });

  it("the head above away too → passed over as well; «не на месте до …» is not away", () => {
    const both = ROSTER.map((u) => ({ ...u, availability: u.id === "u-timur" || u.id === "u-dinara" ? "vacation" : "active" }));
    expect(route({ query: "отделу опта" }, DEPARTMENTS, both)).toMatchObject({ status: "unmatched", user_id: null });
    // the roster without presence — as before: the head himself
    expect(route({ query: "отделу опта" })).toMatchObject({ status: "matched", user_id: "u-timur" });
    expect(route({ query: "отделу опта" })?.department?.options[0]).toEqual({ id: "d-opt", name: "Опт", head_id: "u-timur" });
  });
});

describe("routeToDepartment — one person heading two of the departments said (D-236)", () => {
  it("two departments alike, the head of the inner one away: both offered, the stand-in head once among the candidates", () => {
    const two: DepartmentRef[] = [
      { id: "a", name: "Снабжение строительных объектов", head_id: "u-bauyr", parent_id: null },
      { id: "b", name: "Снабжение офиса", head_id: "u-zhandos", parent_id: "a" },
    ];
    const roster = ROSTER.map((u) => ({ ...u, availability: u.id === "u-zhandos" ? "vacation" : "active" }));
    const match = route({ query: "снабжению" }, two, roster);
    expect(match).toMatchObject({ status: "ambiguous", user_id: null });
    expect(match?.candidates).toEqual([{ user_id: "u-bauyr", full_name: "Бауыржан Кайратов", score: 1 }]);
    // in the order of the fit: the shorter name first
    expect(match?.department?.options.map((o) => [o.id, o.head_id, o.away?.id ?? null])).toEqual([
      ["b", "u-bauyr", "u-zhandos"],
      ["a", "u-bauyr", null],
    ]);
    expect(match?.department?.chosen).toBeUndefined();
  });
});
