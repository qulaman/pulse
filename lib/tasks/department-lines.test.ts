import { describe, expect, it } from "vitest";

import type { Department } from "@/lib/people/org";

import { departmentLines, figuresWords, headWord, laneFigures, lineText, overdueDaysOf, staleLine, workWords } from "./department-lines";

describe("figuresWords", () => {
  it("says a department's figures in the order: в работе · не приняты · ждут решения · просрочены", () => {
    expect(figuresWords({ open: 9, in_work: 7, waiting: 0, overdue: 1 })).toBe("7 в работе · 2 не приняты · 1 просрочена");
    expect(figuresWords({ open: 7, in_work: 2, waiting: 2, overdue: 3 })).toBe("2 в работе · 3 не приняты · 2 ждут решения · 3 просрочены");
    expect(figuresWords({ open: 8, in_work: 7, waiting: 0, overdue: 0 })).toBe("7 в работе · 1 не принята");
  });

  it("declines every part by its number", () => {
    expect(figuresWords({ open: 1, in_work: 0, waiting: 1, overdue: 0 })).toBe("1 ждёт решения");
    expect(figuresWords({ open: 2, in_work: 0, waiting: 0, overdue: 0 })).toBe("2 не приняты");
    expect(figuresWords({ open: 5, in_work: 0, waiting: 0, overdue: 0 })).toBe("5 не принято");
    expect(figuresWords({ open: 21, in_work: 0, waiting: 0, overdue: 21 })).toBe("21 не принята · 21 просрочена");
    expect(figuresWords({ open: 5, in_work: 5, waiting: 0, overdue: 5 })).toBe("5 в работе · 5 просрочено");
    expect(figuresWords({ open: 5, in_work: 0, waiting: 5, overdue: 0 })).toBe("5 ждут решения");
  });

  it("leaves out what is zero; nothing open — «нет открытых задач»; nothing read — nothing", () => {
    expect(figuresWords({ open: 3, in_work: 3, waiting: 0, overdue: 0 })).toBe("3 в работе");
    expect(figuresWords({ open: 0, in_work: 0, waiting: 0, overdue: 0 })).toBe("нет открытых задач");
    expect(figuresWords(undefined)).toBe("");
  });

  it("names the head by the short name, a vacancy in its word", () => {
    expect(headWord({ full_name: "Марат Оспанов" })).toBe("Марат");
    expect(headWord(null)).toBe("Без руководителя");
  });
});

describe("staleLine", () => {
  const row = (stale: number) => ({ stale });

  it("counts every department's stale tasks against the company's threshold, the days in digits", () => {
    expect(staleLine([row(1), row(1), row(0)], 2)).toBe("В отделах: 2 просрочены больше 2 дней");
    expect(staleLine([row(1)], 1)).toBe("В отделах: 1 просрочена больше 1 дня");
    expect(staleLine([row(5)], 5)).toBe("В отделах: 5 просрочено больше 5 дней");
    expect(staleLine([row(21)], 11)).toBe("В отделах: 21 просрочена больше 11 дней");
  });

  it("says nothing with nothing stale, with no overview and with the threshold at 0", () => {
    expect(staleLine([row(0)], 2)).toBeNull();
    expect(staleLine(undefined, 2)).toBeNull();
    expect(staleLine([row(3)], 0)).toBeNull();
  });

  it("reads the threshold from the settings, two days on anything odd", () => {
    expect(overdueDaysOf({ departments: { overdue_days: 4 } })).toBe(4);
    expect(overdueDaysOf({ departments: { overdue_days: 0 } })).toBe(0);
    expect(overdueDaysOf({ departments: { overdue_days: 15 } })).toBe(2);
    expect(overdueDaysOf({ departments: { overdue_days: 1.5 } })).toBe(2);
    expect(overdueDaysOf({})).toBe(2);
    expect(overdueDaysOf(null)).toBe(2);
  });
});

const dept = (id: string, name: string, head_id: string | null, parent_id: string | null = null): Department => ({
  id,
  company_id: "c",
  name,
  head_id,
  parent_id,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
});

const row = (department_id: string, figures: Partial<{ open: number; in_work: number; waiting: number; overdue: number; stale: number }> = {}) => ({
  department_id,
  open: 0,
  in_work: 0,
  waiting: 0,
  overdue: 0,
  stale: 0,
  direct_open: 0,
  direct_in_work: 0,
  direct_waiting: 0,
  ...figures,
});

const people = [
  { id: "marat", full_name: "Марат Оспанов" },
  { id: "timur", full_name: "Тимур Ибраев" },
];

const departments = [dept("sales", "Продажи", "marat"), dept("store", "Склад", null), dept("opt", "Опт", "timur", "sales")];

describe("departmentLines", () => {
  it("says a department in the contract's words: name · head · figures, zeros left out", () => {
    const lines = departmentLines(departments, [row("sales", { open: 7, in_work: 7, overdue: 1 })], people);
    expect(lineText(lines.find((l) => l.id === "sales")!)).toBe("Продажи · Марат · 7 в работе · 1 просрочена");
  });

  it("a department without a head is «Без руководителя», marked for the colour of attention", () => {
    const store = departmentLines(departments, [], people).find((l) => l.id === "store")!;
    expect(store.head).toBe("Без руководителя");
    expect(store.vacant).toBe(true);
    expect(store.figures).toBe("нет открытых задач");
  });

  it("a department inside another is named by its path", () => {
    expect(departmentLines(departments, [], people).find((l) => l.id === "opt")!.name).toBe("Продажи › Опт");
  });

  it("work late past the threshold puts its department first; the rest by the structure", () => {
    const lines = departmentLines(departments, [row("store", { open: 3, in_work: 3, overdue: 2, stale: 2 })], people);
    expect(lines.map((l) => l.id)).toEqual(["store", "sales", "opt"]);
    expect(lines[0]!.stale).toBe(2);
  });

  it("before the figures are read the row has a name and a head and no numbers", () => {
    const sales = departmentLines(departments, undefined, people).find((l) => l.id === "sales")!;
    expect(sales.figures).toBe("");
    expect(lineText(sales)).toBe("Продажи · Марат");
  });

  it("a head the roster has not brought yet is not named — and not called a vacancy", () => {
    const sales = departmentLines(departments, [], []).find((l) => l.id === "sales")!;
    expect(sales.head).toBe("");
    expect(sales.vacant).toBe(false);
  });
});

describe("a department's line counts the director's own tasks to its people (D-241)", () => {
  const lane = (statuses: string[]) => laneFigures(statuses.map((status) => ({ status })));

  it("the owner's case: no task of the head, one of the director's in work — «1 в работе · от вас»", () => {
    expect(workWords({ open: 0, in_work: 0, waiting: 0, overdue: 0 }, lane(["accepted"]))).toBe("1 в работе · от вас");
    expect(workWords({ open: 0, in_work: 0, waiting: 0, overdue: 0 }, lane(["accepted", "accepted", "sent", "pending_review"]))).toBe(
      "2 в работе · 1 не принята · 1 ждёт вас · от вас",
    );
  });

  it("with the department's own work: its words, then «ещё N от вас», no red of the director's", () => {
    expect(workWords({ open: 3, in_work: 2, waiting: 0, overdue: 1 }, lane(["accepted", "rework"]))).toBe("2 в работе · 1 не принята · 1 просрочена · ещё 2 от вас");
  });

  it("closed and held for the morning are not open; nothing of his — the line as it was", () => {
    expect(lane(["done", "revoked", "scheduled"])).toEqual({ open: 0, in_work: 0, untaken: 0, back: 0 });
    expect(workWords({ open: 0, in_work: 0, waiting: 0, overdue: 0 }, lane(["done"]))).toBe("нет открытых задач");
    expect(workWords({ open: 0, in_work: 0, waiting: 0, overdue: 0 }, undefined)).toBe("нет открытых задач");
  });

  it("the row of the department says it, and counts it open", () => {
    const filial = dept("filial", "Филиал на Казангапа", "erbol");
    const lines = departmentLines([filial], [], [{ id: "erbol", full_name: "Ербол Нуров" }], new Map([["filial", lane(["accepted"])]]));
    expect(lineText(lines[0]!)).toBe("Филиал на Казангапа · Ербол · 1 в работе · от вас");
    expect(lines[0]!.open).toBe(1);
  });
});
