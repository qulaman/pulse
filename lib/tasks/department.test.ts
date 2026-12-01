import { describe, expect, it } from "vitest";

import {
  awaitsDirector,
  awaitsMyDecision,
  awayHeadOf,
  awayOf,
  batchesOf,
  canDelegate,
  deciderOf,
  delegatesByParent,
  doerBelow,
  fromDirectorLane,
  headOverTask,
  isDepartmentTask,
  isDirectorTask,
  isNearestHead,
  LINK_BATCH,
  linksWanted,
  NO_REACH,
  oneMarkPerWork,
  ownsNoise,
  runsTask,
  waitsForHead,
  workByDepartment,
  workDepartmentOf,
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

describe("isNearestHead / waitsForHead — the head above a group is not called by the group's work", () => {
  // «Продажи» (Марат) › «Опт» (Дина) › «Розница» (nobody); «Склад» — nobody
  const tree = {
    departments: [
      { id: "sales", head_id: "marat", parent_id: null },
      { id: "opt", head_id: "dina", parent_id: "sales" },
      { id: "retail", head_id: null, parent_id: "opt" },
      { id: "store", head_id: null, parent_id: null },
    ],
    people: [
      { id: "marat", is_active: true },
      { id: "dina", is_active: true },
    ],
  };
  const reachOf = { people: new Set(["erlan", "dina", "aigul"]), departments: new Set(["sales", "opt", "retail"]) };
  const optReach = { people: new Set(["aigul"]), departments: new Set(["opt", "retail"]) };
  const task = (department_id: string | null, change: Record<string, unknown> = {}) => ({
    department_id,
    author_id: "x",
    assignee_id: "aigul",
    status: "pending_review" as const,
    ...change,
  });

  it("the group's own head is the nearest; the head above is not", () => {
    expect(isNearestHead(task("opt"), dina, tree)).toBe(true);
    expect(isNearestHead(task("opt"), marat, tree)).toBe(false);
    // a group with nobody heading it answers to the head above it
    expect(isNearestHead(task("retail"), dina, tree)).toBe(true);
    expect(isNearestHead(task("retail"), marat, tree)).toBe(false);
    expect(isNearestHead(task("sales"), marat, tree)).toBe(true);
  });

  it("the group's head handing in his own work: the head above is the nearest", () => {
    expect(isNearestHead(task("opt", { assignee_id: "dina" }), marat, tree)).toBe(true);
    expect(isNearestHead(task("opt", { assignee_id: "dina" }), dina, tree)).toBe(false);
  });

  it("the group's head has left: the head above is the nearest again", () => {
    const gone = { ...tree, people: [{ id: "marat", is_active: true }, { id: "dina", is_active: false }] };
    expect(isNearestHead(task("opt"), marat, gone)).toBe(true);
  });

  it("never the director's lane, never the director, never without the tree", () => {
    expect(isNearestHead(task(null), marat, tree)).toBe(false);
    expect(isNearestHead(task("sales"), director, tree)).toBe(false);
    expect(isNearestHead(task("sales"), marat, null)).toBe(false);
  });

  it("waits for the head: handed in, refused, a question or a request for time in work — where he is the nearest head", () => {
    expect(waitsForHead(task("sales"), marat, reachOf, tree)).toBe(true);
    expect(waitsForHead(task("sales", { status: "declined" }), marat, reachOf, tree)).toBe(true);
    expect(waitsForHead(task("sales", { status: "accepted", question: "Какой адрес?" }), marat, reachOf, tree)).toBe(true);
    expect(waitsForHead(task("sales", { status: "rework", time_request: { proposed: "2026-12-02T10:00:00Z" } }), marat, reachOf, tree)).toBe(true);
    // a late task is the doer's move; a question on a closed task is nobody's
    expect(waitsForHead(task("sales", { status: "accepted", deadline: "2026-11-01T00:00:00Z" }), marat, reachOf, tree)).toBe(false);
    expect(waitsForHead(task("sales", { status: "done", question: "?" }), marat, reachOf, tree)).toBe(false);
  });

  it("the group's hand-in waits for the group's head, not the head above — who still runs it", () => {
    expect(waitsForHead(task("opt"), dina, optReach, tree)).toBe(true);
    expect(waitsForHead(task("opt"), marat, reachOf, tree)).toBe(false);
    expect(runsTask(task("opt"), marat, reachOf)).toBe(true);
    // no tree given: the wider rule of who runs it
    expect(waitsForHead(task("opt"), marat, reachOf)).toBe(true);
  });

  it("not the head's own work, not a task he does not run", () => {
    expect(waitsForHead(task("sales", { assignee_id: "marat" }), marat, reachOf, tree)).toBe(false);
    expect(waitsForHead(task("store"), marat, reachOf, tree)).toBe(false);
    expect(waitsForHead(task(null), marat, reachOf, tree)).toBe(false);
    expect(waitsForHead(task("sales"), director, NO_REACH, tree)).toBe(false);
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

describe("fromDirectorLane — the director's own work passed down is his, not a department's", () => {
  const links = new Map([
    ["p", { department_id: null, delegated_from: null }],
    ["s1", { department_id: "sales", delegated_from: "p" }],
    ["s2", { department_id: "opt", delegated_from: "s1" }],
    ["d", { department_id: "sales", delegated_from: null }],
    ["e1", { department_id: "opt", delegated_from: "d" }],
    ["loop-a", { department_id: "sales", delegated_from: "loop-b" }],
    ["loop-b", { department_id: "sales", delegated_from: "loop-a" }],
  ]);
  const lookup = (id: string) => links.get(id);

  it("a subtask of the director's task, at any depth of the chain", () => {
    expect(fromDirectorLane({ delegated_from: "p" }, lookup)).toBe(true);
    expect(fromDirectorLane({ delegated_from: "s1" }, lookup)).toBe(true);
  });

  it("a department's own work passed down, a plain task, an unknown link, a loop — stay the department's", () => {
    expect(fromDirectorLane({ delegated_from: "d" }, lookup)).toBe(false);
    expect(fromDirectorLane({ delegated_from: "e1" }, lookup)).toBe(false);
    expect(fromDirectorLane({ delegated_from: null }, lookup)).toBe(false);
    expect(fromDirectorLane({ delegated_from: "gone" }, lookup)).toBe(false);
    expect(fromDirectorLane({ delegated_from: "loop-a" }, lookup)).toBe(false);
  });
});

describe("reading the links up a chain", () => {
  it("asks for what the rows came from and nothing known, each once", () => {
    const rows = [{ delegated_from: "p" }, { delegated_from: "p" }, { delegated_from: "s1" }, { delegated_from: null }];
    expect(linksWanted(rows, new Map([["s1", {}]]))).toEqual(["p"]);
    expect(linksWanted([], new Map())).toEqual([]);
  });

  it("in reads of a hundred ids, in order, the last one shorter", () => {
    const ids = Array.from({ length: 250 }, (_, index) => `t${index}`);
    const batches = batchesOf(ids);
    expect(LINK_BATCH).toBe(100);
    expect(batches.map((batch) => batch.length)).toEqual([100, 100, 50]);
    expect(batches.flat()).toEqual(ids);
    expect(batchesOf(ids.slice(0, 100))).toHaveLength(1);
    expect(batchesOf([])).toEqual([]);
    expect(batchesOf(["a", "b", "c"], 2)).toEqual([["a", "b"], ["c"]]);
    expect(batchesOf(["a", "b"], 0)).toEqual([["a"], ["b"]]);
  });
});

describe("oneMarkPerWork — a head's circle draws one arc per work", () => {
  const parents = new Map([
    ["s1", "p"],
    ["s2", "s1"],
    ["other", "elsewhere"],
  ]);
  const parentOf = (id: string) => parents.get(id) ?? null;
  const row = (id: string) => ({ id });

  it("a task and its subtask carried together are one work: the task above stays", () => {
    expect(oneMarkPerWork([row("p"), row("s1")], parentOf).map((task) => task.id)).toEqual(["p"]);
    expect(oneMarkPerWork([row("p"), row("s1"), row("s2")], parentOf).map((task) => task.id)).toEqual(["p"]);
  });

  it("a subtask whose task is not carried here is work of its own; unknown parents change nothing", () => {
    expect(oneMarkPerWork([row("s1"), row("other"), row("x")], parentOf).map((task) => task.id)).toEqual(["s1", "other", "x"]);
    expect(oneMarkPerWork([row("p"), row("s1")], () => undefined)).toHaveLength(2);
  });
});

describe("doerBelow", () => {
  const row = (id: string, delegated_from: string | null, status: "sent" | "accepted" | "done" | "revoked", assignee_id: string) => ({
    id,
    delegated_from,
    status,
    assignee_id,
    created_at: "2026-11-29T10:00:00Z",
  });

  it("the person of the live subtask, down the whole chain", () => {
    const rows = [row("s1", "p", "accepted", "dina"), row("s2", "s1", "accepted", "stas")];
    expect(doerBelow(rows, "p")?.assignee_id).toBe("stas");
    expect(doerBelow(rows, "s1")?.assignee_id).toBe("stas");
  });

  it("the chain stops where the work is closed; nobody below — null", () => {
    expect(doerBelow([row("s1", "p", "accepted", "dina"), row("s2", "s1", "done", "stas")], "p")?.assignee_id).toBe("dina");
    expect(doerBelow([row("s1", "p", "revoked", "dina")], "p")).toBeNull();
    expect(doerBelow([], "p")).toBeNull();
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

describe("a head away — on vacation or sick leave — is stood in for (D-236)", () => {
  // «Продажи» (Марат) › «Опт» (Дина) › «Розница» (nobody)
  const tree = [
    { id: "sales", head_id: "marat", parent_id: null },
    { id: "opt", head_id: "dina", parent_id: "sales" },
    { id: "retail", head_id: null, parent_id: "opt" },
  ];
  const at = (id: string, availability = "active") => ({ id, is_active: true, availability });
  const handed = (department_id: string, assignee_id = "aigul") => ({ department_id, author_id: "x", assignee_id, status: "pending_review" as const });
  const reachOf = { people: new Set(["dina", "aigul"]), departments: new Set(["sales", "opt", "retail"]) };
  const dinaReach = { people: new Set(["aigul"]), departments: new Set(["opt", "retail"]) };

  it("away is vacation or sick leave; «не на месте до …» is not", () => {
    expect(awayOf({ availability: "vacation" })).toBe("vacation");
    expect(awayOf({ availability: "sick" })).toBe("sick");
    expect(awayOf({ availability: "active" })).toBeNull();
    expect(awayOf({})).toBeNull();
    expect(awayOf(null)).toBeNull();
  });

  it("the group's work goes to the head above while its head is away; back at work — his again", () => {
    const awayDina = [at("marat"), at("dina", "vacation")];
    expect(headOverTask(handed("opt"), tree, awayDina)).toBe("marat");
    expect(headOverTask(handed("retail"), tree, awayDina)).toBe("marat");
    expect(isNearestHead(handed("opt"), marat, { departments: tree, people: awayDina })).toBe(true);
    expect(isNearestHead(handed("opt"), dina, { departments: tree, people: awayDina })).toBe(false);
    expect(waitsForHead(handed("opt"), marat, reachOf, { departments: tree, people: awayDina })).toBe(true);
    expect(waitsForHead(handed("opt"), dina, dinaReach, { departments: tree, people: awayDina })).toBe(false);
    // back at work
    const back = [at("marat"), at("dina")];
    expect(isNearestHead(handed("opt"), dina, { departments: tree, people: back })).toBe(true);
    expect(isNearestHead(handed("opt"), marat, { departments: tree, people: back })).toBe(false);
  });

  it("everybody up the branch away: the director decides it as his own", () => {
    const allAway = [at("marat", "sick"), at("dina", "vacation")];
    expect(headOverTask(handed("opt"), tree, allAway)).toBeNull();
    expect(awaitsDirector(handed("opt"), tree, allAway)).toBe(true);
    expect(awaitsDirector(handed("sales"), tree, allAway)).toBe(true);
    // without the presence read — the heads count as at work
    expect(awaitsDirector(handed("opt"), tree, [{ id: "dina", is_active: true }])).toBe(false);
  });

  it("whom the decider stands in for, and who decides a department now", () => {
    const awayDina = [at("marat"), at("dina", "vacation")];
    expect(awayHeadOf(handed("opt"), tree, awayDina)).toEqual({ id: "dina", away: "vacation" });
    expect(awayHeadOf(handed("retail"), tree, awayDina)).toEqual({ id: "dina", away: "vacation" });
    expect(awayHeadOf(handed("sales"), tree, awayDina)).toBeNull();
    expect(awayHeadOf(handed("opt"), tree, [at("marat"), at("dina")])).toBeNull();
    expect(deciderOf("opt", tree, awayDina)).toBe("marat");
    expect(deciderOf("opt", tree, [at("marat"), at("dina")])).toBe("dina");
    expect(deciderOf("sales", tree, [at("marat", "vacation")])).toBeNull();
  });
});

describe("a department's work is the work of its people (D-241)", () => {
  // «Филиал» (Ербол) with Бекзат; «Опт» inside «Продажи»; Тимур of no department
  const places = new Map<string, string | null>([
    ["bekzat", "filial"],
    ["erbol", "filial"],
    ["aigul", "opt"],
    ["timur", null],
  ]);
  const placeOf = (id: string) => places.get(id);
  const task = (id: string, department_id: string | null, assignee_id: string, delegated_from: string | null = null) => ({ id, department_id, assignee_id, delegated_from });

  it("the director's task to a person of a department stands in that department; a department's task in its own", () => {
    expect(workDepartmentOf(task("t", null, "bekzat"), placeOf)).toBe("filial");
    expect(workDepartmentOf(task("t", "sales", "aigul"), placeOf)).toBe("sales");
    expect(workDepartmentOf(task("t", null, "timur"), placeOf)).toBeNull();
    expect(workDepartmentOf(task("t", null, "unknown"), placeOf)).toBeNull();
  });

  it("one row a work: the subtask of the director's own task stands nowhere, its task does", () => {
    const rows = [
      task("own", null, "bekzat"),
      task("given-to-head", null, "erbol"),
      task("sub", "filial", "bekzat", "given-to-head"),
      task("dept", "filial", "bekzat"),
      task("dept-sub", "opt", "aigul", "dept"),
      task("free", null, "timur"),
    ];
    const work = workByDepartment(rows, placeOf);
    expect(work.get("filial")?.map((row) => row.id)).toEqual(["own", "given-to-head", "dept"]);
    expect(work.get("opt")?.map((row) => row.id)).toEqual(["dept-sub"]);
    expect(work.get(null)?.map((row) => row.id)).toEqual(["free"]);
  });

  it("the chain read elsewhere: a lookup says whose the subtask is", () => {
    const sub = task("sub", "filial", "bekzat", "p");
    expect(workByDepartment([sub], placeOf, (id) => (id === "p" ? { department_id: null, delegated_from: null } : undefined)).size).toBe(0);
    // the task above not known: the row stays shown
    expect(workByDepartment([sub], placeOf).get("filial")).toEqual([sub]);
  });
});
