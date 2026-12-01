import { describe, expect, it } from "vitest";

import {
  applyDelete,
  applyJoin,
  applySave,
  bossOf,
  branchOf,
  branchSize,
  deleteOutcome,
  departmentBranch,
  departmentOf,
  departmentOptions,
  departmentPath,
  findNode,
  hasDepartment,
  headedBy,
  headOptions,
  joinOptions,
  noDepartmentWords,
  looseManager,
  nodeSize,
  openTasksLink,
  openTasksRefusal,
  orgTree,
  parentOptions,
  successorOptions,
  workLeftBehind,
  type Department,
  type OrgPerson,
} from "./org";

const dept = (id: string, name: string, head_id: string | null = null, parent_id: string | null = null): Department => ({
  id,
  name,
  head_id,
  parent_id,
  company_id: "c",
  created_at: "2026-11-29T00:00:00Z",
  updated_at: "2026-11-29T00:00:00Z",
});

const person = (id: string, department_id: string | null, more: Partial<OrgPerson> = {}): OrgPerson => ({
  id,
  department_id,
  is_active: true,
  role: "employee",
  full_name: id,
  ...more,
});

// the director; sales (Марат) with a wholesale group (Дина) under it; a warehouse with no head
const departments = [dept("sales", "Продажи", "marat"), dept("opt", "Опт", "dina", "sales"), dept("store", "Склад")];
const people = [
  person("boss", null, { role: "director" }),
  person("marat", "sales", { role: "manager" }),
  person("erlan", "sales"),
  person("dina", "opt", { role: "manager" }),
  person("aigul", "opt"),
  person("timur", "store"),
  person("gone", "sales", { is_active: false }),
  person("free", null),
  person("wall", null, { role: "tv" }),
];

describe("orgTree", () => {
  it("nests departments, keeps the head apart from the members, and lists the rest loose", () => {
    const tree = orgTree(people, departments);
    expect(tree.roots.map((n) => n.department.name)).toEqual(["Продажи", "Склад"]);
    const sales = tree.roots[0];
    expect(sales.head?.id).toBe("marat");
    expect(sales.members.map((p) => p.id)).toEqual(["erlan"]);
    expect(sales.children.map((n) => n.department.name)).toEqual(["Опт"]);
    expect(sales.children[0].head?.id).toBe("dina");
    expect(tree.roots[1].head).toBeNull();
    expect(tree.loose.map((p) => p.id)).toEqual(["free"]);
  });

  it("never shows the director, the wall or people who left", () => {
    const tree = orgTree(people, departments);
    const everyone = JSON.stringify(tree);
    for (const id of ["boss", "wall", "gone"]) expect(everyone).not.toContain(`"id":"${id}"`);
  });

  it("a head who left leaves the department without one", () => {
    const tree = orgTree([person("marat", "sales", { role: "manager", is_active: false }), person("erlan", "sales")], [dept("sales", "Продажи", "marat")]);
    expect(tree.roots[0].head).toBeNull();
    expect(tree.roots[0].members.map((p) => p.id)).toEqual(["erlan"]);
  });

  it("a loop or a missing parent puts the department at the top instead of losing it", () => {
    const looped = [dept("a", "А", null, "b"), dept("b", "Б", null, "a"), dept("c", "В", null, "nowhere")];
    expect(orgTree([], looped).roots.map((n) => n.department.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("a person whose department is gone is loose", () => {
    expect(orgTree([person("x", "deleted")], departments).loose.map((p) => p.id)).toEqual(["x"]);
  });
});

describe("branchOf", () => {
  it("takes the whole branch under a head, never the head", () => {
    expect([...branchOf("marat", people, departments)].sort()).toEqual(["aigul", "dina", "erlan", "gone"]);
    expect([...branchOf("dina", people, departments)]).toEqual(["aigul"]);
  });

  it("is empty for somebody who heads nothing", () => {
    expect(branchOf("erlan", people, departments).size).toBe(0);
    expect(branchOf("boss", people, departments).size).toBe(0);
  });

  it("a neighbour department is not in the branch", () => {
    expect(branchOf("marat", people, departments).has("timur")).toBe(false);
  });
});

describe("departmentBranch", () => {
  it("is the department and everything under it", () => {
    expect([...departmentBranch("sales", departments)].sort()).toEqual(["opt", "sales"]);
    expect([...departmentBranch("opt", departments)]).toEqual(["opt"]);
    expect(departmentBranch("nope", departments).size).toBe(0);
  });

  it("does not spin on a loop", () => {
    const looped = [dept("a", "А", null, "b"), dept("b", "Б", null, "a")];
    expect([...departmentBranch("a", looped)]).toEqual(["a"]);
  });
});

describe("bossOf", () => {
  const boss = (id: string) => bossOf(people.find((p) => p.id === id) as OrgPerson, people, departments)?.id ?? null;

  it("a member answers to the head of the department", () => {
    expect(boss("erlan")).toBe("marat");
    expect(boss("aigul")).toBe("dina");
  });

  it("a head answers to the head above, the top head to the director", () => {
    expect(boss("dina")).toBe("marat");
    expect(boss("marat")).toBeNull();
  });

  it("without a head the nearest head above answers, or the director", () => {
    expect(boss("timur")).toBeNull();
    const vacant = [dept("sales", "Продажи", "marat"), dept("opt", "Опт", null, "sales")];
    expect(bossOf(person("aigul", "opt"), people, vacant)?.id).toBe("marat");
  });

  it("nobody without a department answers to a head", () => {
    expect(boss("free")).toBeNull();
  });

  it("a head who left is skipped", () => {
    const left = people.map((p) => (p.id === "dina" ? { ...p, is_active: false } : p));
    expect(bossOf(person("aigul", "opt"), left, departments)?.id).toBe("marat");
  });
});

describe("small lookups", () => {
  it("headedBy and departmentOf", () => {
    expect(headedBy("marat", departments)?.id).toBe("sales");
    expect(headedBy("erlan", departments)).toBeNull();
    expect(departmentOf(person("x", "opt"), departments)?.name).toBe("Опт");
    expect(departmentOf(person("x", null), departments)).toBeNull();
  });

  it("departmentPath names the way down", () => {
    expect(departmentPath(departments[1], departments)).toBe("Продажи › Опт");
    expect(departmentPath(departments[0], departments)).toBe("Продажи");
  });
});

describe("pickers of the structure", () => {
  it("lists departments depth first, each by its path", () => {
    expect(departmentOptions(departments)).toEqual([
      { id: "sales", label: "Продажи", depth: 0 },
      { id: "opt", label: "Продажи › Опт", depth: 1 },
      { id: "store", label: "Склад", depth: 0 },
    ]);
  });

  it("a department never goes under itself or its own branch", () => {
    expect(parentOptions("sales", departments).map((o) => o.id)).toEqual(["store"]);
    expect(parentOptions("opt", departments).map((o) => o.id)).toEqual(["sales", "store"]);
    expect(parentOptions(null, departments)).toHaveLength(3);
  });

  it("offers working employees and managers as heads, the department's own first, and says who heads another", () => {
    const options = headOptions("sales", people, departments);
    expect(options.map((o) => o.person.id)).toEqual(["erlan", "marat", "aigul", "dina", "free", "timur"]);
    expect(options.find((o) => o.person.id === "dina")?.heads?.id).toBe("opt");
    // the head of this very department is not «busy»
    expect(options.find((o) => o.person.id === "marat")?.heads).toBeNull();
    for (const id of ["boss", "gone", "wall"]) expect(options.some((o) => o.person.id === id)).toBe(false);
    const secretary = person("sec", "sales", { role: "secretary" });
    expect(headOptions("sales", [...people, secretary], departments).some((o) => o.person.id === "sec")).toBe(false);
  });

  it("a successor comes from the department or is a manager with no department and none to head", () => {
    const loose = person("bek", null, { role: "manager" });
    const busy = person("ali", null, { role: "manager" });
    const withBusy = [...departments, dept("cars", "Гараж", "ali")];
    const list = successorOptions(departments[0], "marat", [...people, loose, busy], withBusy).map((p) => p.id);
    expect(list).toEqual(["erlan", "bek"]);
  });

  it("says what deleting a department does", () => {
    const outcome = deleteOutcome("sales", people, departments);
    expect(outcome.people.map((p) => p.id)).toEqual(["erlan", "marat"]);
    expect(outcome.children.map((d) => d.id)).toEqual(["opt"]);
    expect(outcome.parent).toBeNull();
    expect(deleteOutcome("opt", people, departments).parent?.id).toBe("sales");
  });

  it("offers people from outside a department to join it, the loose first, a head locked", () => {
    const options = joinOptions("store", people, departments);
    expect(options.map((o) => o.person.id)).toEqual(["free", "erlan", "marat", "aigul", "dina"]);
    expect(options.find((o) => o.person.id === "marat")?.locked?.id).toBe("sales");
    expect(options.find((o) => o.person.id === "erlan")?.locked).toBeNull();
    expect(options.find((o) => o.person.id === "aigul")?.from?.id).toBe("opt");
  });

  it("a save draws the department at once: a new one under its pending id, the head moved in and made a manager", () => {
    const made = applySave(departments, people, { id: null, name: "  Гараж ", head_id: "free", parent_id: "store" }, "pending-1", "2026-11-29T10:00:00Z");
    const garage = made.departments.find((d) => d.id === "pending-1");
    expect(garage).toMatchObject({ name: "Гараж", head_id: "free", parent_id: "store", company_id: "c" });
    expect(made.people.find((p) => p.id === "free")).toMatchObject({ department_id: "pending-1", role: "manager" });
    const renamed = applySave(departments, people, { id: "sales", name: "Сбыт", head_id: "marat", parent_id: null }, "x", "2026-11-29T10:00:00Z");
    expect(renamed.departments).toHaveLength(3);
    expect(renamed.departments.find((d) => d.id === "sales")?.name).toBe("Сбыт");
    expect(renamed.departments.find((d) => d.id === "sales")?.created_at).toBe("2026-11-29T00:00:00Z");
    // a manager stays a manager; the head who was replaced stays where he was
    const handed = applySave(departments, people, { id: "sales", name: "Продажи", head_id: "dina", parent_id: null }, "x", "t");
    expect(handed.people.find((p) => p.id === "dina")).toMatchObject({ department_id: "sales", role: "manager" });
    expect(handed.people.find((p) => p.id === "marat")).toMatchObject({ department_id: "sales", role: "manager" });
  });

  it("a top department's delete leaves its people without a department and lifts the departments under it", () => {
    const after = applyDelete(departments, people, "sales");
    expect(after.departments.map((d) => d.id)).toEqual(["opt", "store"]);
    expect(after.departments.find((d) => d.id === "opt")?.parent_id).toBeNull();
    expect(after.people.filter((p) => p.department_id === "sales")).toEqual([]);
    expect(after.people.find((p) => p.id === "erlan")?.department_id).toBeNull();
    expect(applyDelete(departments, people, "nope").departments).toHaveLength(3);
  });

  it("a group's people go one step up with it, whoever deletes it (live finding 19)", () => {
    const after = applyDelete(departments, people, "opt");
    expect(after.people.filter((p) => p.department_id === "sales").map((p) => p.id).sort()).toEqual(["aigul", "dina", "erlan", "gone", "marat"]);
    expect(after.departments.map((d) => d.id)).toEqual(["sales", "store"]);
  });

  it("finds a department's node however deep", () => {
    const tree = orgTree(people, departments);
    expect(findNode(tree, "opt")?.head?.id).toBe("dina");
    expect(findNode(tree, "sales")?.children).toHaveLength(1);
    expect(findNode(tree, "nope")).toBeNull();
  });

  it("a join moves the people named, nobody else", () => {
    const after = applyJoin(people, ["free", "timur"], "sales");
    expect(after.filter((p) => p.department_id === "sales").map((p) => p.id).sort()).toEqual(["erlan", "free", "gone", "marat", "timur"]);
    expect(applyJoin(people, ["erlan"], null).find((p) => p.id === "erlan")?.department_id).toBeNull();
  });

  it("a manager who heads no department is said as such, wherever he sits; a head or an employee is not (A-4)", () => {
    expect(looseManager(person("bek", null, { role: "manager" }), departments)).toBe(true);
    expect(looseManager(person("bek", "gone-department", { role: "manager" }), departments)).toBe(true);
    // the role set by hand on a member of «Склад»: he heads nothing
    expect(looseManager(person("zhanna", "store", { role: "manager" }), departments)).toBe(true);
    expect(looseManager(person("marat", "sales", { role: "manager" }), departments)).toBe(false);
    expect(looseManager(person("dina", null, { role: "manager" }), departments)).toBe(false);
    expect(looseManager(person("free", null), departments)).toBe(false);
    expect(looseManager(person("old", null, { role: "manager", is_active: false }), departments)).toBe(false);
  });

  it("the secretary stands outside the departments, as the director and the wall; the shopkeeper may sit in one (D-236)", () => {
    expect(["director", "secretary", "tv"].map(hasDepartment)).toEqual([false, false, false]);
    expect(["employee", "manager", "shopkeeper"].map(hasDepartment)).toEqual([true, true, true]);
    expect(noDepartmentWords("secretary")).toBe("Секретарь не состоит в отделе");
    // a secretary left in a department by old rows is neither in it nor loose; never offered to join
    const withSecretary = [...people, person("sec", "sales", { role: "secretary" }), person("sec2", null, { role: "secretary" }), person("shop", "store", { role: "shopkeeper" })];
    const tree = orgTree(withSecretary, departments);
    expect(JSON.stringify(tree)).not.toContain('"id":"sec');
    expect(tree.roots[1].members.map((p) => p.id)).toContain("shop");
    expect(joinOptions("store", withSecretary, departments).map((o) => o.person.id)).not.toContain("sec2");
    expect(deleteOutcome("sales", withSecretary, departments).people.map((p) => p.id)).not.toContain("sec");
  });

  it("says the refusal of a department with open work in the words of who asked (E-4)", () => {
    const plain = (total: number) => ({ total, mine: 0, morning: 0 });
    expect(openTasksRefusal("director", plain(3))).toBe("В отделе 3 незакрытые задачи — сначала закройте или передайте их");
    expect(openTasksRefusal("director", plain(1))).toBe("В отделе 1 незакрытая задача — сначала закройте или передайте её");
    expect(openTasksRefusal("secretary", plain(1))).toBe("В отделе 1 незакрытая задача. Закрыть её может руководитель отдела или директор");
    expect(openTasksRefusal("director", plain(11))).toBe("В отделе 11 незакрытых задач — сначала закройте или передайте их");
    expect(openTasksRefusal("director", null)).toBe("В отделе есть незакрытые задачи — сначала закройте или передайте их");
    expect(openTasksRefusal("manager", plain(2))).toBe("В группе 2 незакрытые задачи — сначала закройте или передайте их");
    expect(openTasksRefusal("secretary", { total: 5, mine: 1, morning: 1 })).toBe("В отделе 5 незакрытых задач. Закрыть их может руководитель отдела или директор");
    expect(openTasksRefusal("secretary", null)).toBe("В отделе есть незакрытые задачи. Закрыть их может руководитель отдела или директор");
  });

  it("tells the director which of the open tasks are his own orders and which wait for the morning — out of the department's list", () => {
    // his order to Марат, delegated to Айгуль of «Склад»: the only open task there
    expect(openTasksRefusal("director", { total: 1, mine: 1, morning: 0 })).toBe(
      "В отделе 1 незакрытая задача — сначала закройте или передайте её. Это ваше поручение, его делают люди отдела: оно в «Мои»",
    );
    expect(openTasksRefusal("director", { total: 4, mine: 2, morning: 1 })).toBe(
      "В отделе 4 незакрытые задачи — сначала закройте или передайте их. 2 из них — ваши поручения, их делают люди отдела: они в «Мои». 1 ждёт утра — её видит только тот, кто её выдал",
    );
    expect(openTasksRefusal("director", { total: 3, mine: 3, morning: 0 })).toContain("Все они — ваши поручения");
    // a head is told of the morning, never of the director's orders
    expect(openTasksRefusal("manager", { total: 2, mine: 1, morning: 2 })).toBe(
      "В группе 2 незакрытые задачи — сначала закройте или передайте их. 2 ждут утра — их видит только тот, кто их выдал",
    );
  });

  it("leads the refusal where the tasks are (E-4)", () => {
    expect(openTasksLink("director", { total: 3, mine: 1, morning: 0 }, "Склад")?.href).toBe("/desk/tasks?whose=departments&q=%D0%A1%D0%BA%D0%BB%D0%B0%D0%B4");
    // only his own order is left: his «Мои», not an empty list of the department
    expect(openTasksLink("director", { total: 1, mine: 1, morning: 0 }, "Склад")).toEqual({ href: "/desk/tasks", label: "Открыть «Мои»" });
    // only the morning's, out of his sight: no link
    expect(openTasksLink("director", { total: 1, mine: 0, morning: 1 }, "Склад")).toBeNull();
    // the counts did not come: the department's list, as before
    expect(openTasksLink("director", null, "Склад")?.label).toBe("Открыть задачи отдела");
    expect(openTasksLink("manager", { total: 2, mine: 0, morning: 0 }, "Розница")?.href).toBe("/desk/tasks?view=department");
    expect(openTasksLink("secretary", { total: 2, mine: 0, morning: 0 }, "Склад")).toBeNull();
  });

  it("the open work of another department stays behind with its head when people move (A-12)", () => {
    const tasks = [
      { assignee_id: "erlan", department_id: "sales" },
      { assignee_id: "erlan", department_id: "sales" },
      { assignee_id: "erlan", department_id: null }, // the director's: it goes nowhere
      { assignee_id: "aigul", department_id: "opt" },
      { assignee_id: "timur", department_id: "store" },
    ];
    // Ерлан to «Склад»: the two of «Продажи» stay with Марат
    const erlan = workLeftBehind(["erlan"], tasks, "store", people, departments);
    expect(erlan.map((item) => [item.department.id, item.count, item.runner?.id ?? null])).toEqual([["sales", 2, "marat"]]);
    // within the department nothing is said; out of «Склад» (no head) — the director runs it
    expect(workLeftBehind(["erlan"], tasks, "sales", people, departments)).toEqual([]);
    expect(workLeftBehind(["timur"], tasks, null, people, departments).map((item) => item.runner)).toEqual([null]);
    // several at once, one line a department
    expect(workLeftBehind(["erlan", "aigul"], tasks, "store", people, departments).map((item) => [item.department.id, item.count])).toEqual([
      ["sales", 2],
      ["opt", 1],
    ]);
    // the group's work answers to its own head
    expect(workLeftBehind(["aigul"], tasks, "sales", people, departments)[0]?.runner?.id).toBe("dina");
  });

  it("counts the people of a node and of its branch", () => {
    const sales = orgTree(people, departments).roots[0];
    expect(nodeSize(sales)).toBe(2);
    expect(branchSize(sales)).toBe(4);
  });
});
