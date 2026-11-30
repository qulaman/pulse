import { describe, expect, it } from "vitest";

import type { Department, OrgPerson } from "./org";
import { placeOf, placesOf, placeWords } from "./place";

const dept = (id: string, name: string, head_id: string | null = null, parent_id: string | null = null): Department => ({
  id,
  name,
  head_id,
  parent_id,
  company_id: "c",
  created_at: "2026-11-29T00:00:00Z",
  updated_at: "2026-11-29T00:00:00Z",
});

const NAMES: Record<string, string> = { marat: "Марат Иванов", daniyar: "Данияр Кенжебеков" };

const person = (id: string, department_id: string | null, more: Partial<OrgPerson> = {}): OrgPerson => ({
  id,
  department_id,
  is_active: true,
  role: "employee",
  full_name: NAMES[id] ?? `${id} Иванов`,
  ...more,
});

// Продажи (Марат) › Опт (no head) › Розница (Данияр); Склад — nobody heads it
const departments = [dept("sales", "Продажи", "marat"), dept("opt", "Опт", null, "sales"), dept("retail", "Розница", "daniyar", "opt"), dept("store", "Склад")];
const people = [
  person("director", null, { role: "director" }),
  person("marat", "sales", { role: "manager" }),
  person("aigul", "sales"),
  person("stas", "opt"),
  person("daniyar", "retail", { role: "manager" }),
  person("zhanna", "store"),
  person("loose", null),
  person("gone", "sales", { is_active: false }),
  person("wall", null, { role: "tv" }),
];
const at = (id: string) => placeOf(people.find((p) => p.id === id)!, people, departments);

describe("placeOf — where a person stands (A-10)", () => {
  it("a person in a department answers to its head", () => {
    expect(at("aigul")).toEqual({ heads: null, department: "Продажи", boss: "Марат Иванов" });
  });

  it("a department without a head: the nearest head above, the path in full", () => {
    expect(at("stas")).toEqual({ heads: null, department: "Продажи › Опт", boss: "Марат Иванов" });
    expect(at("zhanna")).toEqual({ heads: null, department: "Склад", boss: null });
  });

  it("a head heads his department and answers to the head above, or to the director", () => {
    expect(at("daniyar")).toEqual({ heads: "Продажи › Опт › Розница", department: null, boss: "Марат Иванов" });
    expect(at("marat")).toEqual({ heads: "Продажи", department: null, boss: null });
  });

  it("no department in a company with departments — the director's", () => {
    expect(at("loose")).toEqual({ heads: null, department: null, boss: null });
  });

  it("says nothing of the director, the wall, who left, or anybody in a company without departments", () => {
    expect(at("director")).toBeNull();
    expect(at("wall")).toBeNull();
    expect(at("gone")).toBeNull();
    expect(placeOf(people[2]!, people, [])).toBeNull();
  });

  it("a department gone from the list is no department", () => {
    expect(placeOf(person("x", "deleted"), people, departments)).toEqual({ heads: null, department: null, boss: null });
  });
});

describe("placeWords", () => {
  it("says where, and whom to, in the editor's words", () => {
    expect(placeWords({ heads: null, department: "Продажи › Опт", boss: "Марат Иванов" }, (name) => name.split(" ")[0]!)).toEqual({ where: "Продажи › Опт", boss: "подчиняется: Марат" });
    expect(placeWords({ heads: "Склад", department: null, boss: null })).toEqual({ where: "Ведёт «Склад»", boss: "подчиняется: директору" });
    expect(placeWords({ heads: null, department: null, boss: null })).toEqual({ where: "Без отдела", boss: "подчиняется: директору" });
  });
});

describe("placesOf", () => {
  it("one map for the list, without the people it says nothing of", () => {
    const places = placesOf(people, departments);
    expect(places.get("aigul")?.boss).toBe("Марат Иванов");
    expect(places.has("director")).toBe(false);
    expect(places.has("gone")).toBe(false);
  });

  it("empty while the departments are not there, or there are none", () => {
    expect(placesOf(people, undefined).size).toBe(0);
    expect(placesOf(people, []).size).toBe(0);
  });
});
