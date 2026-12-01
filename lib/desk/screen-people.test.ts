import { describe, expect, it } from "vitest";

import type { Department } from "@/lib/people/org";

import { awayWords, pickGroups } from "./screen-people";

const NOW = Date.parse("2026-12-01T06:00:00Z"); // 11:00 in Aqtobe

const dept = (id: string, name: string, head_id: string | null = null, parent_id: string | null = null): Department => ({
  id,
  name,
  head_id,
  parent_id,
  company_id: "c",
  created_at: "2026-11-29T00:00:00Z",
  updated_at: "2026-11-29T00:00:00Z",
});

type P = {
  id: string;
  full_name: string;
  position: string | null;
  department_id: string | null;
  role: "director" | "manager" | "employee" | "secretary" | "shopkeeper" | "tv";
  is_active: boolean;
  availability: "active" | "vacation" | "sick";
  away_until: string | null;
};

const person = (id: string, department_id: string | null, more: Partial<P> = {}): P => ({
  id,
  full_name: id,
  position: null,
  department_id,
  role: "employee",
  is_active: true,
  availability: "active",
  away_until: null,
  ...more,
});

const names = (groups: ReturnType<typeof pickGroups<P>>) => groups.map((group) => [group.title, group.rows.map((row) => row.id)]);

describe("awayWords", () => {
  it("says why a person is not here, and nothing for one who is", () => {
    expect(awayWords(person("a", null, { availability: "vacation" }), NOW)).toBe("в отпуске");
    expect(awayWords(person("a", null, { availability: "sick" }), NOW)).toBe("на больничном");
    expect(awayWords(person("a", null, { away_until: "2026-12-01T09:00:00Z" }), NOW)).toBe("не на месте до 14:00");
    expect(awayWords(person("a", null, { away_until: "2026-12-01T05:00:00Z" }), NOW)).toBeNull();
    expect(awayWords(person("a", null), NOW)).toBeNull();
  });
});

describe("pickGroups", () => {
  const flat = [
    person("Тимур", null),
    person("Айгуль", null, { availability: "vacation" }),
    person("Бекзат", null),
    person("Директор", null, { role: "director" }),
    person("Стена", null, { role: "tv" }),
    person("Ушёл", null, { is_active: false }),
  ];

  it("a company without departments: one flat list of the team, here first, the absent after", () => {
    expect(names(pickGroups(flat, [], "", NOW))).toEqual([[null, ["Бекзат", "Тимур", "Айгуль"]]]);
    expect(pickGroups(flat, null, "", NOW)[0].rows.map((row) => row.away)).toEqual([null, null, "в отпуске"]);
  });

  it("by department in the order of the structure: the head first, groups under their department, no department last", () => {
    const departments = [dept("sales", "Продажи", "Марат"), dept("opt", "Опт", "Дина", "sales"), dept("store", "Склад")];
    const people = [
      person("Марат", "sales", { role: "manager", availability: "sick" }),
      person("Ерлан", "sales"),
      person("Асель", "sales", { away_until: "2026-12-01T09:00:00Z" }),
      person("Дина", "opt", { role: "manager" }),
      person("Айгуль", "opt"),
      person("Юля", null, { role: "secretary" }),
      person("Директор", null, { role: "director" }),
    ];
    expect(names(pickGroups(people, departments, "", NOW))).toEqual([
      // the head is the first of the absent once away
      ["Продажи", ["Ерлан", "Марат", "Асель"]],
      ["Продажи › Опт", ["Дина", "Айгуль"]],
      ["Без отдела", ["Юля"]],
    ]);
  });

  it("the search narrows by name, position and the department's name; an empty group is not drawn", () => {
    const departments = [dept("sales", "Продажи"), dept("store", "Склад")];
    const people = [person("Ерлан", "sales", { position: "Менеджер" }), person("Тимур", "store", { position: "Кладовщик" }), person("Фёдор", "store")];
    expect(names(pickGroups(people, departments, "склад", NOW))).toEqual([["Склад", ["Тимур", "Фёдор"]]]);
    expect(names(pickGroups(people, departments, "менедж", NOW))).toEqual([["Продажи", ["Ерлан"]]]);
    expect(names(pickGroups(people, departments, "федор", NOW))).toEqual([["Склад", ["Фёдор"]]]);
    expect(pickGroups(people, departments, "никто", NOW)).toEqual([]);
  });
});
