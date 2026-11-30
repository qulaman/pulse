import { describe, expect, it } from "vitest";

import type { AssigneeMatch } from "@/lib/matchName";

import { departmentChoices, departmentQuestion, departmentStatus, headLabel, pickedMatch, routedDepartment } from "./department";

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
      { user_id: "u-zhandos", full_name: "Жандос Ермеков", label: "Снабжение офиса" },
      { user_id: "u-bauyr", full_name: "Бауыржан Кайратов", label: "Снабжение строительных объектов" },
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
