import { describe, expect, it } from "vitest";

import type { Department } from "@/lib/people/org";

import {
  delegateWords,
  departmentFolded,
  departmentGroups,
  doerWords,
  parentWords,
  departmentKey,
  departmentLine,
  departmentsReached,
  departmentTone,
  deskTabOf,
  fitsWhose,
  handWords,
  issuerWord,
  laneByDepartment,
  matchesDepartmentName,
  OUTSIDE_KEY,
  parseWhose,
  takeOverWords,
  whoseRows,
} from "./departments";

const dept = (id: string, name: string, parent_id: string | null = null, head_id: string | null = null): Department => ({
  id,
  name,
  parent_id,
  head_id,
  company_id: "c",
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
});

const sales = dept("sales", "Продажи", null, "marat");
const wholesale = dept("whole", "Опт", "sales");
const store = dept("store", "Склад");
const DEPTS = [store, wholesale, sales];

const task = (id: string, department_id: string | null, extra: Record<string, unknown> = {}) => ({
  id,
  department_id,
  status: "accepted" as const,
  deadline: null as string | null,
  priority: "normal",
  created_at: `2026-11-2${id.length}T10:00:00Z`,
  closed_at: null as string | null,
  updated_at: "2026-11-28T10:00:00Z",
  assignee: { full_name: "Ерлан Беков" },
  assignee_id: "erlan",
  author_id: "boss",
  delegated_from: null as string | null,
  ...extra,
});

// where the people work (D-241): Бекзат of «Склад», Айгуль of «Опт», the secretary of none
const PLACE: Record<string, string> = { bekzat: "store", aigul: "whole", erlan: "sales" };
const placeOf = (id: string) => PLACE[id] ?? null;

describe("the search by a department's name (E-4)", () => {
  it("finds a department's task by its department's own name, any case", () => {
    expect(matchesDepartmentName(task("a", "store"), "Склад", DEPTS)).toBe(true);
    expect(matchesDepartmentName(task("a", "store"), "склад", DEPTS)).toBe(true);
    expect(matchesDepartmentName(task("a", "sales"), "Продажи", DEPTS)).toBe(true);
  });

  it("does not bring a group's tasks by the name of the department above it", () => {
    expect(matchesDepartmentName(task("a", "whole"), "Продажи", DEPTS)).toBe(false);
  });

  it("finds the director's own task to a person of the department too (D-241)", () => {
    expect(matchesDepartmentName(task("own", null, { assignee_id: "bekzat" }), "Склад", DEPTS, placeOf)).toBe(true);
    expect(matchesDepartmentName(task("sec", null, { assignee_id: "sec" }), "Склад", DEPTS, placeOf)).toBe(false);
  });

  it("never matches the director's own task to nobody's department, an unknown department, or an empty search", () => {
    expect(matchesDepartmentName(task("a", null), "Склад", DEPTS)).toBe(false);
    expect(matchesDepartmentName(task("a", "gone"), "Склад", DEPTS)).toBe(false);
    expect(matchesDepartmentName(task("a", "store"), "  ", DEPTS)).toBe(false);
  });
});

describe("the lane of «Задачи»", () => {
  it("is «Мои» by default and in a company without departments, whatever the address says", () => {
    expect(parseWhose(null, true)).toBe("mine");
    expect(parseWhose("departments", true)).toBe("departments");
    expect(parseWhose("all", true)).toBe("all");
    expect(parseWhose("nonsense", true)).toBe("mine");
    expect(parseWhose("departments", false)).toBe("mine");
  });

  it("keeps each list to its own and shows each task once in «Все»", () => {
    const mine = [task("a", null), task("b", null)];
    const theirs = [task("c", "sales"), task("d", "store"), task("a", null)];
    expect(whoseRows("mine", mine, theirs).map((t) => t.id)).toEqual(["a", "b"]);
    expect(whoseRows("departments", mine, theirs).map((t) => t.id)).toEqual(["c", "d"]);
    expect(whoseRows("all", mine, theirs).map((t) => t.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("a department's task is never «Ждут вас»: a refusal waits for its head, done and recalled are closed", () => {
    expect(deskTabOf({ status: "pending_review", department_id: "sales" }, "review")).toBe("working");
    expect(deskTabOf({ status: "declined", department_id: "sales" }, null)).toBe("working");
    expect(deskTabOf({ status: "done", department_id: "sales" }, null)).toBe("closed");
    expect(deskTabOf({ status: "revoked", department_id: "sales" }, null)).toBe("closed");
    expect(deskTabOf({ status: "pending_review", department_id: null }, "review")).toBe("yours");
    expect(deskTabOf({ status: "accepted", department_id: null }, null)).toBe("working");
  });

  it("a department's task that waits for the director himself stands among his own, once", () => {
    const vacant = task("v", "store", { status: "pending_review" });
    const rows = whoseRows("mine", [task("a", null), vacant], [vacant, task("c", "sales")], new Set(["v"]));
    expect(rows.map((t) => t.id)).toEqual(["a", "v"]);
    expect(whoseRows("all", [task("a", null), vacant], [vacant, task("c", "sales")], new Set(["v"])).map((t) => t.id)).toEqual(["a", "v", "c"]);
  });

  it("a director's list never shows a department's task even if one came in it", () => {
    expect(whoseRows("mine", [task("x", "sales")], []).length).toBe(0);
    expect(fitsWhose({ department_id: "sales", assignee_id: "erlan" }, "mine")).toBe(false);
    expect(fitsWhose({ department_id: null, assignee_id: "sec" }, "departments", placeOf)).toBe(false);
    expect(fitsWhose({ department_id: null, assignee_id: "sec" }, "all")).toBe(true);
  });

  it("«Отделы» is the work of the departments' people: the director's own task to Бекзат of «Склад» stands there too (D-241)", () => {
    const toBekzat = task("own", null, { assignee_id: "bekzat" });
    const toSecretary = task("sec", null, { assignee_id: "sec" });
    const theirs = [task("c", "sales")];
    expect(whoseRows("departments", [toBekzat, toSecretary], theirs, new Set(), placeOf).map((t) => t.id)).toEqual(["c", "own"]);
    // only his task: «Отделы» is not empty
    expect(whoseRows("departments", [toBekzat], [], new Set(), placeOf).map((t) => t.id)).toEqual(["own"]);
    // «Мои» and «Все» as they were
    expect(whoseRows("mine", [toBekzat, toSecretary], theirs, new Set(), placeOf).map((t) => t.id)).toEqual(["own", "sec"]);
    expect(whoseRows("all", [toBekzat, toSecretary], theirs, new Set(), placeOf).map((t) => t.id)).toEqual(["own", "sec", "c"]);
    expect(fitsWhose(toBekzat, "departments", placeOf)).toBe(true);
    expect(fitsWhose(toSecretary, "departments", placeOf)).toBe(false);
  });

  it("in «Отделы», which has no «Ждут вас», his task handed in stands «У команды» with its decision", () => {
    expect(deskTabOf({ status: "pending_review", department_id: null }, "review", "departments")).toBe("working");
    expect(deskTabOf({ status: "declined", department_id: null }, "declined", "departments")).toBe("working");
    expect(deskTabOf({ status: "done", department_id: null }, null, "departments")).toBe("closed");
    expect(deskTabOf({ status: "pending_review", department_id: null }, "review", "all")).toBe("yours");
  });
});

describe("a department's line", () => {
  it("names the department by its place, the head by the short name, the vacancy in its word", () => {
    const line = departmentLine(wholesale, DEPTS, null, { department_id: "whole", open: 4, in_work: 3, waiting: 0, overdue: 0, stale: 0, direct_open: 0, direct_in_work: 0, direct_waiting: 0 });
    expect(line).toEqual({ name: "Продажи › Опт", rest: "Без руководителя · 3 в работе · 1 не принята" });
    expect(departmentLine(sales, DEPTS, { full_name: "Марат Оспанов" }, undefined).rest).toBe("Марат");
  });

  it("says the director's own work there too, never «нет открытых задач» over it (D-241)", () => {
    const none = { department_id: "store", open: 0, in_work: 0, waiting: 0, overdue: 0, stale: 0, direct_open: 0, direct_in_work: 0, direct_waiting: 0 };
    const lane = laneByDepartment([task("own", null, { assignee_id: "bekzat" }), task("sec", null, { assignee_id: "sec" }), task("dep", "store")], placeOf);
    expect([...lane.keys()]).toEqual(["store"]);
    expect(departmentLine(store, DEPTS, null, none, lane.get("store")).rest).toBe("Без руководителя · 1 в работе · от вас");
    expect(departmentLine(store, DEPTS, null, none).rest).toBe("Без руководителя · нет открытых задач");
  });

  it("counts his order a head passed down by the one who does it: «не принята» until he takes it (D-194, D-245)", () => {
    const none = { department_id: "store", open: 0, in_work: 0, waiting: 0, overdue: 0, stale: 0, direct_open: 0, direct_in_work: 0, direct_waiting: 0 };
    const order = task("order", null, { assignee_id: "bekzat", status: "accepted" });
    const untaken = laneByDepartment([order], placeOf, new Map([["order", { status: "sent" as const }]]));
    expect(departmentLine(store, DEPTS, null, none, untaken.get("store")).rest).toBe("Без руководителя · 1 не принята · от вас");
    const taken = laneByDepartment([order], placeOf, new Map([["order", { status: "accepted" as const }]]));
    expect(departmentLine(store, DEPTS, null, none, taken.get("store")).rest).toBe("Без руководителя · 1 в работе · от вас");
  });

  it("is red only while something there is late", () => {
    expect(departmentTone({ overdue: 1 })).toBe("danger");
    expect(departmentTone({ overdue: 0 })).toBe("muted");
    expect(departmentTone(undefined)).toBe("muted");
  });
});

describe("the departments' tasks, a group each", () => {
  it("stands in the order of the structure, a department before the ones under it", () => {
    const groups = departmentGroups([task("s1", "store"), task("w1", "whole"), task("p1", "sales")], DEPTS);
    expect(groups.map((g) => g.key)).toEqual([departmentKey("sales"), departmentKey("whole"), departmentKey("store")]);
  });

  it("puts the director's task in its holder's department, a holder of no department in «Без отдела» last (D-241)", () => {
    const groups = departmentGroups([task("me", null, { assignee_id: "sec" }), task("own", null, { assignee_id: "aigul" }), task("p1", "sales")], DEPTS, { placeOf });
    expect(groups.map((g) => [g.key, g.tasks.map((t) => t.id)])).toEqual([
      [departmentKey("sales"), ["p1"]],
      [departmentKey("whole"), ["own"]],
      [OUTSIDE_KEY, ["me"]],
    ]);
    expect(groups.at(-1)).toMatchObject({ outside: true, department: null });
  });

  it("stands the director's order a head passed down once — as the order, not its subtask too (D-241)", () => {
    const order = task("order", null, { assignee_id: "erlan" });
    const sub = task("sub", "sales", { assignee_id: "bekzat", delegated_from: "order" });
    const groups = departmentGroups([order, sub, task("p1", "sales")], DEPTS, { placeOf });
    expect(groups.map((g) => [g.key, g.tasks.map((t) => t.id).sort()])).toEqual([[departmentKey("sales"), ["order", "p1"]]]);
  });

  it("keeps a task of a department the list does not know yet in a group of its own at the end", () => {
    const groups = departmentGroups([task("gone", "nowhere"), task("p1", "sales")], DEPTS);
    expect(groups.map((g) => g.key)).toEqual([departmentKey("sales"), departmentKey(null)]);
    expect(groups[1].department).toBeNull();
  });

  it("sorts the closed ones by when they closed, the newest first", () => {
    const older = task("o", "sales", { status: "done", closed_at: "2026-11-20T10:00:00Z" });
    const newer = task("n", "sales", { status: "done", closed_at: "2026-11-27T10:00:00Z" });
    expect(departmentGroups([older, newer], DEPTS, { closed: true })[0].tasks.map((t) => t.id)).toEqual(["n", "o"]);
  });

  it("is folded until opened — open under a filter and while it holds the task in the panel", () => {
    const key = departmentKey("sales");
    const none = new Set<string>();
    expect(departmentFolded(key, { opened: none, narrowed: false, holdsOpen: false })).toBe(true);
    expect(departmentFolded(key, { opened: new Set([key]), narrowed: false, holdsOpen: false })).toBe(false);
    expect(departmentFolded(key, { opened: none, narrowed: true, holdsOpen: false })).toBe(false);
    expect(departmentFolded(key, { opened: none, narrowed: false, holdsOpen: true })).toBe(false);
  });
});

describe("who issued", () => {
  it("is «Вы» for the director's own and the head's short name for a department's", () => {
    expect(issuerWord({ author_id: "boss", author: { full_name: "Ерлан Директоров" } }, "boss")).toBe("Вы");
    expect(issuerWord({ author_id: "marat", author: { full_name: "Марат Оспанов" } }, "boss")).toBe("Марат");
    expect(issuerWord({ author_id: "x", author: null }, "boss")).toBe("—");
    // among the departments' work his own task says so quietly (D-241)
    expect(issuerWord({ author_id: "boss", author: { full_name: "Ерлан Директоров" } }, "boss", { mark: true })).toBe("от вас");
    expect(issuerWord({ author_id: "marat", author: { full_name: "Марат Оспанов" } }, "boss", { mark: true })).toBe("Марат");
    expect(handWords({ author: { full_name: "Марат Оспанов" }, assignee: { full_name: "Ерлан Беков" } })).toBe("Марат → Ерлан");
  });
});

describe("the form of a task passed down", () => {
  const parent = { assignee: { full_name: "Марат Оспанов" } };
  const child = { assignee: { full_name: "Ерлан Беков" } };

  it("says who does it, what another person does to the subtask, and that a change reaches it", () => {
    expect(delegateWords(parent, child, { moving: false, changed: false })).toBe("Задача делегирована: Марат → Ерлан");
    expect(delegateWords(parent, child, { moving: true, changed: true })).toBe("Задача делегирована: Марат → Ерлан. Подзадача будет отозвана");
    expect(delegateWords(parent, child, { moving: false, changed: true })).toBe("Ерлан получит ту же правку в своей подзадаче");
  });
});

describe("the director passing a department's task on", () => {
  it("says the task becomes his and the head no longer runs it; nothing on his own", () => {
    expect(takeOverWords({ department_id: "sales" })).toBe("Задача станет вашей — руководитель отдела её больше не ведёт");
    expect(takeOverWords({ department_id: null })).toBeNull();
  });
});

describe("many rows of several departments", () => {
  it("says which departments a move reaches besides the director's own", () => {
    const picked = [{ department_id: null }, { department_id: "sales" }, { department_id: "store" }, { department_id: "sales" }];
    expect(departmentsReached(picked, DEPTS)).toBe("из них задачи отделов: Продажи · 2, Склад · 1");
    expect(departmentsReached([{ department_id: "store" }], DEPTS)).toBe("задачи отделов: Склад · 1");
    expect(departmentsReached([{ department_id: null }], DEPTS)).toBeNull();
  });
});


describe("who does a task passed down (D-223, D-245)", () => {
  it("names the person, and says so while he has not taken it", () => {
    expect(doerWords(null)).toBeNull();
    expect(doerWords({ status: "sent", assignee: { full_name: "Бекзат Алиев" } })).toBe("делает Бекзат · ещё не принял");
    expect(doerWords({ status: "accepted", assignee: { full_name: "Бекзат Алиев" } })).toBe("делает Бекзат");
    expect(doerWords({ status: "accepted", assignee: null })).toBe("делает сотрудник");
  });
});

describe("whose the task a subtask came from is (D-223, live pass 2026-12-01)", () => {
  it("the director's — only his lane's order; a head's — a department's task or a subtask; unknown — «Поручение выше»", () => {
    expect(parentWords({ department_id: null, delegated_from: null })).toBe("Задача директора");
    expect(parentWords({ department_id: "sales", delegated_from: null })).toBe("Задача руководителя");
    expect(parentWords({ department_id: "sales", delegated_from: "order" })).toBe("Задача руководителя");
    expect(parentWords(null)).toBe("Поручение выше");
    expect(parentWords(undefined)).toBe("Поручение выше");
  });
});
