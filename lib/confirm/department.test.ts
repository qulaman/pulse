import { describe, expect, it } from "vitest";

import type { AssigneeMatch } from "@/lib/matchName";

import { departmentChoices, departmentQuestion, departmentStatus, headLabel, pickedMatch, routedDepartment, shortlistOf } from "./department";

const sales = { id: "d-sales", name: "Продажи", head_id: "u-dinara" };
const store = { id: "d-store", name: "Склад", head_id: null };
const office = { id: "d-office", name: "Снабжение офиса", head_id: "u-zhandos" };
const sites = { id: "d-sites", name: "Снабжение строительных объектов", head_id: "u-bauyr" };

const toHead: AssigneeMatch = {
  status: "matched",
  user_id: "u-dinara",
  candidates: [{ user_id: "u-dinara", full_name: "Динара Ахметова", score: 1 }],
  flag: "ok",
  department: { said: "отделу продаж", options: [sales] },
};
const headless: AssigneeMatch = { status: "unmatched", user_id: null, candidates: [], flag: "check", department: { said: "складу", options: [store] } };
const two: AssigneeMatch = {
  status: "ambiguous",
  user_id: null,
  candidates: [
    { user_id: "u-zhandos", full_name: "Жандос Ермеков", score: 1 },
    { user_id: "u-bauyr", full_name: "Бауыржан Кайратов", score: 1 },
  ],
  flag: "check",
  department: { said: "снабжению", options: [office, sites] },
};
const person: AssigneeMatch = { status: "unmatched", user_id: null, candidates: [], flag: "check" };

describe("the confirm card's words for a department (D-225)", () => {
  it("«руководитель · Продажи» beside the head — and nothing once somebody else is on the card", () => {
    expect(headLabel(toHead, "u-dinara")).toBe("руководитель · Продажи");
    expect(routedDepartment(toHead, "u-dinara")).toEqual(sales);
    expect(headLabel(toHead, "u-marat")).toBeNull();
    expect(headLabel(toHead, null)).toBeNull();
    expect(headLabel(person, "u-dinara")).toBeNull();
  });

  it("a department without a head says so and asks for a person", () => {
    expect(departmentQuestion(headless)).toBe("В отделе «Склад» нет руководителя — выберите человека");
    expect(departmentStatus(headless)).toBe("в отделе «Склад» нет руководителя");
    expect(departmentChoices(headless)).toEqual([]);
  });

  it("two departments the words fit alike: «какому отделу», each offered by its name with its head behind it", () => {
    expect(departmentQuestion(two)).toBe("Не понял, какому отделу");
    expect(departmentStatus(two)).toBe("какому отделу?");
    expect(departmentChoices(two)).toEqual([
      { department_id: "d-office", user_id: "u-zhandos", full_name: "Жандос Ермеков", label: "Снабжение офиса" },
      { department_id: "d-sites", user_id: "u-bauyr", full_name: "Бауыржан Кайратов", label: "Снабжение строительных объектов" },
    ]);
  });

  it("several departments and none with a head: nothing to choose between — asked as for any name", () => {
    const nobody: AssigneeMatch = { ...person, status: "ambiguous", department: { said: "снабжению", options: [store, { ...office, head_id: null }] } };
    expect(departmentQuestion(nobody)).toBeNull();
    expect(departmentStatus(nobody)).toBeNull();
  });

  it("a matched head, or no department at all, asks nothing of its own", () => {
    expect(departmentQuestion(toHead)).toBeNull();
    expect(departmentQuestion(person)).toBeNull();
    expect(departmentQuestion(undefined)).toBeNull();
  });

  it("a person picked by hand keeps the department: the label stays for its head", () => {
    const picked = pickedMatch(two, { user_id: "u-bauyr", full_name: "Бауыржан Кайратов" });
    expect(picked).toMatchObject({ status: "matched", user_id: "u-bauyr", flag: "ok" });
    expect(headLabel(picked, "u-bauyr")).toBe("руководитель · Снабжение строительных объектов");
    expect(pickedMatch(person, { user_id: "u-x", full_name: "Икс" })).not.toHaveProperty("department");
  });
});

describe("a head away on the confirm card (D-236)", () => {
  const optAway = { id: "d-opt", name: "Опт", head_id: "u-dinara", away: { id: "u-timur", full_name: "Тимур Салимов", availability: "vacation" as const } };
  const standIn: AssigneeMatch = {
    status: "matched",
    user_id: "u-dinara",
    candidates: [{ user_id: "u-dinara", full_name: "Динара Ахметова", score: 1 }],
    flag: "ok",
    department: { said: "отделу опта", options: [optAway] },
  };
  const nobody: AssigneeMatch = {
    status: "unmatched",
    user_id: null,
    candidates: [],
    flag: "check",
    department: { said: "продажам", options: [{ id: "d-sales", name: "Продажи", head_id: null, away: { id: "u-dinara", full_name: "Динара Ахметова", availability: "sick" } }] },
  };

  it("«за Тимура: в отпуске» beside the head who stands in — not «руководитель · Опт»", () => {
    expect(headLabel(standIn, "u-dinara")).toBe("за Тимура: в отпуске");
    expect(headLabel(standIn, "u-marat")).toBeNull();
  });

  it("nobody above at work: the card says the head is away and asks for a person", () => {
    expect(departmentQuestion(nobody)).toBe("«Продажи»: руководитель Динара на больничном — выберите человека");
    expect(departmentStatus(nobody)).toBe("руководитель Динара на больничном");
    expect(departmentChoices(nobody)).toEqual([]);
  });
});

describe("one head for two of the departments said (D-236): the department decides the card, not the person", () => {
  const sales = { id: "d-sales", name: "Продажи", head_id: "u-marat" };
  const opt = { id: "d-opt", name: "Опт", head_id: "u-marat", away: { id: "u-erlan", full_name: "Ерлан Бекмуханов", availability: "vacation" as const } };
  const both: AssigneeMatch = {
    status: "ambiguous",
    user_id: null,
    candidates: [{ user_id: "u-marat", full_name: "Марат Оспанов", score: 1 }],
    flag: "check",
    department: { said: "продажам", options: [opt, sales] },
  };

  it("two chips, one a department, the same head behind both", () => {
    expect(departmentChoices(both)).toEqual([
      { department_id: "d-opt", user_id: "u-marat", full_name: "Марат Оспанов", label: "Опт" },
      { department_id: "d-sales", user_id: "u-marat", full_name: "Марат Оспанов", label: "Продажи" },
    ]);
  });

  it("the chip tapped says the label: «Продажи» — «руководитель · Продажи», «Опт» — «за Ерлана: в отпуске»", () => {
    const marat = { user_id: "u-marat", full_name: "Марат Оспанов" };
    expect(headLabel(pickedMatch(both, { ...marat, department_id: "d-sales" }), "u-marat")).toBe("руководитель · Продажи");
    expect(headLabel(pickedMatch(both, { ...marat, department_id: "d-opt" }), "u-marat")).toBe("за Ерлана: в отпуске");
    // the same head picked from the list, no department said: no label rather than the wrong one
    expect(headLabel(pickedMatch(both, marat), "u-marat")).toBeNull();
    // somebody else put on the card afterwards: nothing
    expect(headLabel(pickedMatch(both, { ...marat, department_id: "d-sales" }), "u-dina")).toBeNull();
  });

  it("the words named one department: the card stands on it", () => {
    const named: AssigneeMatch = { ...both, status: "matched", user_id: "u-marat", department: { said: "отделу продаж", options: [sales, opt], chosen: "d-sales" } };
    expect(headLabel(named, "u-marat")).toBe("руководитель · Продажи");
  });
});

describe("the computer's shortlist and keys 1–4 (D-225, D-236)", () => {
  it("a department each when the words fit several, else the people", () => {
    const shared: AssigneeMatch = {
      status: "ambiguous",
      user_id: null,
      candidates: [{ user_id: "u-marat", full_name: "Марат Оспанов", score: 1 }],
      flag: "check",
      department: { said: "продажам", options: [{ id: "d-opt", name: "Опт", head_id: "u-marat" }, { id: "d-sales", name: "Продажи", head_id: "u-marat" }] },
    };
    expect(shortlistOf(shared).map((pick) => [pick.key, pick.user_id, pick.label])).toEqual([
      ["d-opt", "u-marat", "Опт"],
      ["d-sales", "u-marat", "Продажи"],
    ]);
    const names: AssigneeMatch = { status: "ambiguous", user_id: null, flag: "check", candidates: [{ user_id: "u-a", full_name: "Ерлан Сатов", score: 1 }, { user_id: "u-b", full_name: "Ерлан Ким", score: 1 }] };
    expect(shortlistOf(names).map((pick) => [pick.key, pick.department_id, pick.label])).toEqual([
      ["u-a", null, null],
      ["u-b", null, null],
    ]);
    expect(shortlistOf(null)).toEqual([]);
  });
});
