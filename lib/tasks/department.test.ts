import { describe, expect, it } from "vitest";

import {
  awaitsDirector,
  awaitsMyDecision,
  canDelegate,
  delegatesByParent,
  headOverTask,
  isDepartmentTask,
  isDirectorTask,
  NO_REACH,
  ownsNoise,
  runsTask,
  type Reach,
} from "./department";

const director = { userId: "boss", role: "director" } as const;
const marat = { userId: "marat", role: "manager" } as const;
const dina = { userId: "dina", role: "manager" } as const;
const erlan = { userId: "erlan", role: "employee" } as const;

// Марат heads «Продажи» with «Опт» (Дина) under it; «Склад» is a neighbour
const maratReach: Reach = { people: new Set(["erlan", "dina", "aigul"]), departments: new Set(["sales", "opt"]) };
const dinaReach: Reach = { people: new Set(["aigul"]), departments: new Set(["opt"]) };

const mine = { department_id: null, author_id: "boss", assignee_id: "erlan" };
const sales = { department_id: "sales", author_id: "marat", assignee_id: "erlan" };
const opt = { department_id: "opt", author_id: "dina", assignee_id: "aigul" };
const store = { department_id: "store", author_id: "timur-head", assignee_id: "timur" };

describe("whose task", () => {
  it("a task with a department is the department's, the rest are the director's", () => {
    expect(isDepartmentTask(sales)).toBe(true);
    expect(isDirectorTask(sales)).toBe(false);
    expect(isDirectorTask(mine)).toBe(true);
  });
});

describe("runsTask", () => {
  it("the director runs any task", () => {
    expect(runsTask(mine, director, NO_REACH)).toBe(true);
    expect(runsTask(sales, director, NO_REACH)).toBe(true);
  });

  it("a head runs the tasks of the departments in their branch, the ones below included", () => {
    expect(runsTask(sales, marat, maratReach)).toBe(true);
    expect(runsTask(opt, marat, maratReach)).toBe(true);
  });

  it("the task stays with its department: a former head's order, a person who moved away", () => {
    expect(runsTask({ ...sales, author_id: "old-head" }, marat, maratReach)).toBe(true);
    expect(runsTask({ ...sales, assignee_id: "moved-to-store" }, marat, maratReach)).toBe(true);
    // the one who wrote it and heads nothing now
    expect(runsTask(sales, marat, NO_REACH)).toBe(false);
  });

  it("the head of a department below does not run a task of the department above", () => {
    // Марат gave it to Айгуль, who sits in Дина's group: it is still a task of «Продажи»
    expect(runsTask({ ...sales, assignee_id: "aigul" }, dina, dinaReach)).toBe(false);
    expect(runsTask(opt, dina, dinaReach)).toBe(true);
  });

  it("a head does not run a task of their own department given to themselves", () => {
    expect(runsTask({ ...sales, assignee_id: "marat" }, marat, maratReach)).toBe(false);
    // the head above runs it
    expect(runsTask({ ...opt, assignee_id: "dina" }, marat, maratReach)).toBe(true);
    expect(awaitsMyDecision({ ...sales, assignee_id: "marat", status: "pending_review" }, marat, maratReach)).toBe(false);
  });

  it("a head sees, but does not run, what the director gave their person directly", () => {
    expect(runsTask(mine, marat, maratReach)).toBe(false);
  });

  it("a head does not run a neighbour department's task", () => {
    expect(runsTask(store, marat, maratReach)).toBe(false);
  });

  it("an employee runs nothing, their own order included", () => {
    expect(runsTask(sales, erlan, NO_REACH)).toBe(false);
    expect(runsTask(mine, erlan, NO_REACH)).toBe(false);
  });
});

describe("ownsNoise", () => {
  it("the director hears only the director's own tasks", () => {
    expect(ownsNoise(mine, director, NO_REACH)).toBe(true);
    expect(ownsNoise(sales, director, NO_REACH)).toBe(false);
  });

  it("a head hears the department's tasks and their own orders, not the director's to their people", () => {
    expect(ownsNoise(sales, marat, maratReach)).toBe(true);
    expect(ownsNoise({ department_id: null, author_id: "boss", assignee_id: "marat" }, marat, maratReach)).toBe(true);
    expect(ownsNoise(mine, marat, maratReach)).toBe(false);
    expect(ownsNoise(store, marat, maratReach)).toBe(false);
  });

  it("an employee hears their own orders, whoever gave them", () => {
    expect(ownsNoise(sales, erlan, NO_REACH)).toBe(true);
    expect(ownsNoise(mine, erlan, NO_REACH)).toBe(true);
    expect(ownsNoise(store, erlan, NO_REACH)).toBe(false);
  });
});

describe("awaitsMyDecision", () => {
  it("handed-in and refused work waits for the one who runs it", () => {
    expect(awaitsMyDecision({ ...sales, status: "pending_review" }, marat, maratReach)).toBe(true);
    expect(awaitsMyDecision({ ...sales, status: "declined" }, marat, maratReach)).toBe(true);
    expect(awaitsMyDecision({ ...sales, status: "accepted" }, marat, maratReach)).toBe(false);
  });

  it("a department's handed-in work does not wait for the director", () => {
    expect(awaitsMyDecision({ ...sales, status: "pending_review" }, director, NO_REACH)).toBe(false);
    expect(awaitsMyDecision({ ...mine, status: "pending_review" }, director, NO_REACH)).toBe(true);
  });

  it("the director's task handed in by a head's person does not wait for the head", () => {
    expect(awaitsMyDecision({ ...mine, status: "pending_review" }, marat, maratReach)).toBe(false);
  });
});

describe("awaitsDirector / headOverTask", () => {
  // «Продажи» (Марат) › «Опт» (Дина) › «Розница» (nobody); «Склад» — nobody
  const tree = [
    { id: "sales", head_id: "marat", parent_id: null },
    { id: "opt", head_id: "dina", parent_id: "sales" },
    { id: "retail", head_id: null, parent_id: "opt" },
    { id: "store", head_id: null, parent_id: null },
    { id: "loop-a", head_id: null, parent_id: "loop-b" },
    { id: "loop-b", head_id: null, parent_id: "loop-a" },
  ];
  const people = [
    { id: "marat", is_active: true },
    { id: "dina", is_active: true },
  ];
  const handed = (department_id: string | null, assignee_id = "aigul") => ({ department_id, assignee_id, status: "pending_review" as const });

  it("a branch vacant all the way up waits for the director", () => {
    expect(awaitsDirector(handed("store"), tree, people)).toBe(true);
    expect(awaitsDirector({ ...handed("store"), status: "declined" }, tree, people)).toBe(true);
    expect(headOverTask(handed("store"), tree, people)).toBeNull();
  });

  it("an active head above the department runs it, not the director", () => {
    expect(awaitsDirector(handed("retail"), tree, people)).toBe(false);
    expect(headOverTask(handed("retail"), tree, people)).toBe("dina");
    expect(headOverTask(handed("opt"), tree, people)).toBe("dina");
  });

  it("the doer who is the only head of the branch does not accept their own work: the director does", () => {
    const alone = [{ id: "solo", head_id: "dina", parent_id: null }];
    expect(awaitsDirector(handed("solo", "dina"), alone, people)).toBe(true);
    // the head of «Опт» handed in: the head above runs it
    expect(headOverTask(handed("opt", "dina"), tree, people)).toBe("marat");
  });

  it("a head who has left is no head", () => {
    expect(awaitsDirector(handed("opt"), tree, [{ id: "dina", is_active: false }, { id: "marat", is_active: false }])).toBe(true);
  });

  it("only handed-in or refused department work waits; the director's own is not this rule's", () => {
    expect(awaitsDirector({ ...handed("store"), status: "accepted" }, tree, people)).toBe(false);
    expect(awaitsDirector(handed(null), tree, people)).toBe(false);
  });

  it("a loop in the rows or a department the list does not know cannot spin it", () => {
    expect(awaitsDirector(handed("loop-a"), tree, people)).toBe(true);
    expect(awaitsDirector(handed("unknown"), tree, people)).toBe(true);
  });
});

describe("delegatesByParent", () => {
  const row = (id: string, delegated_from: string | null, status: "sent" | "accepted" | "done" | "revoked" | "declined", created_at: string) => ({
    id,
    delegated_from,
    status,
    assignee_id: "erlan",
    created_at,
  });

  it("maps a task to its open subtask", () => {
    const map = delegatesByParent([row("c1", "p1", "accepted", "2026-11-29T10:00:00Z"), row("x", null, "sent", "2026-11-29T10:00:00Z")]);
    expect(map.get("p1")?.id).toBe("c1");
    expect(map.size).toBe(1);
  });

  it("a closed subtask no longer holds the task; a refused one still does", () => {
    expect(delegatesByParent([row("c1", "p1", "done", "2026-11-29T10:00:00Z")]).has("p1")).toBe(false);
    expect(delegatesByParent([row("c1", "p1", "revoked", "2026-11-29T10:00:00Z")]).has("p1")).toBe(false);
    expect(delegatesByParent([row("c1", "p1", "declined", "2026-11-29T10:00:00Z")]).get("p1")?.id).toBe("c1");
  });

  it("of two rows the newest wins", () => {
    const map = delegatesByParent([row("old", "p1", "sent", "2026-11-29T09:00:00Z"), row("new", "p1", "sent", "2026-11-29T11:00:00Z")]);
    expect(map.get("p1")?.id).toBe("new");
  });
});

describe("canDelegate", () => {
  const held = { status: "sent" as const, assignee_id: "marat" };

  it("a head passes down their own open task once", () => {
    expect(canDelegate(held, marat, true, false)).toBe(true);
    expect(canDelegate({ ...held, status: "accepted" }, marat, true, false)).toBe(true);
    expect(canDelegate({ ...held, status: "rework" }, marat, true, false)).toBe(true);
    expect(canDelegate(held, marat, true, true)).toBe(false);
  });

  it("not handed-in work, not somebody else's task, not without people", () => {
    expect(canDelegate({ ...held, status: "pending_review" }, marat, true, false)).toBe(false);
    expect(canDelegate({ ...held, assignee_id: "erlan" }, marat, true, false)).toBe(false);
    expect(canDelegate(held, marat, false, false)).toBe(false);
  });

  it("only a head delegates", () => {
    expect(canDelegate({ ...held, assignee_id: "erlan" }, erlan, true, false)).toBe(false);
    expect(canDelegate({ ...held, assignee_id: "boss" }, director, true, false)).toBe(false);
  });
});
