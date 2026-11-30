import { describe, expect, it } from "vitest";

import { hearsOf, ownBoard, sameRows } from "./own";

const director = { userId: "boss", role: "director" } as const;
const marat = { userId: "marat", role: "manager" } as const;

const mine = { id: "1", department_id: null, author_id: "boss", assignee_id: "erlan" };
const sales = { id: "2", department_id: "sales", author_id: "marat", assignee_id: "erlan" };
const passed = { id: "3", department_id: null, author_id: "boss", assignee_id: "marat" };
const subtask = { id: "4", department_id: "sales", author_id: "marat", assignee_id: "aigul" };

describe("ownBoard — the director's lane of the board (D-224)", () => {
  it("keeps the director's own tasks, a task passed down included, and drops the departments'", () => {
    expect(ownBoard([mine, sales, passed, subtask], director).map((t) => t.id)).toEqual(["1", "3"]);
  });

  it("a company without departments keeps every row", () => {
    expect(ownBoard([mine, passed], director)).toEqual([mine, passed]);
  });

  it("a head hears the department's tasks of their branch and their own orders", () => {
    expect(ownBoard([mine, sales, passed, subtask], marat, { people: new Set(["erlan", "aigul"]), departments: new Set(["sales"]) }).map((t) => t.id)).toEqual(["2", "3", "4"]);
  });
});

describe("hearsOf — the director's lane and a vacant branch's hand-in (D-224)", () => {
  const departments = [
    { id: "sales", head_id: "marat", parent_id: null },
    { id: "store", head_id: null, parent_id: null },
    { id: "shelf", head_id: null, parent_id: "store" },
  ];
  const people = [{ id: "marat", is_active: true }];
  const handedSales = { id: "5", department_id: "sales", author_id: "marat", assignee_id: "erlan", status: "pending_review" as const };
  const handedStore = { id: "6", department_id: "shelf", author_id: "old", assignee_id: "dana", status: "pending_review" as const };
  const refusedStore = { id: "7", department_id: "store", author_id: "old", assignee_id: "dana", status: "declined" as const };
  const workingStore = { id: "8", department_id: "store", author_id: "old", assignee_id: "dana", status: "accepted" as const };
  const own = { ...mine, status: "accepted" as const };
  const rows = [own, handedSales, handedStore, refusedStore, workingStore];

  it("adds a department's handed-in or refused task where nobody heads the branch all the way up, in the board's order", () => {
    expect(hearsOf(rows, director, undefined, { departments, people }).map((t) => t.id)).toEqual(["1", "6", "7"]);
  });

  it("a head who left heads nothing: their department's hand-in waits for the director", () => {
    expect(hearsOf(rows, director, undefined, { departments, people: [{ id: "marat", is_active: false }] }).map((t) => t.id)).toEqual(["1", "5", "6", "7"]);
  });

  it("before the structure comes, or in a company without departments — the director's own lane, the very same rows", () => {
    const before = hearsOf(rows, director);
    expect(before.map((t) => t.id)).toEqual(["1"]);
    // the structure arrives and no branch is vacant for these rows: nothing changes, row by row
    expect(sameRows(before, hearsOf([own, handedSales], director, undefined, { departments, people }))).toBe(true);
    expect(hearsOf(rows, director, undefined, { departments: [], people })).toEqual([own]);
  });

  it("anybody but the director hears as `ownBoard` says", () => {
    const reach = { people: new Set(["erlan"]), departments: new Set(["sales"]) };
    expect(hearsOf(rows, marat, reach, { departments, people }).map((t) => t.id)).toEqual(["5"]);
  });
});

describe("sameRows", () => {
  it("the same objects in the same order are the same list", () => {
    expect(sameRows([mine, passed], [mine, passed])).toBe(true);
  });

  it("a changed row, another order or another length is a new list", () => {
    expect(sameRows([mine, passed], [{ ...mine }, passed])).toBe(false);
    expect(sameRows([mine, passed], [passed, mine])).toBe(false);
    expect(sameRows([mine], [mine, passed])).toBe(false);
    expect(sameRows(undefined, [])).toBe(false);
  });
});
