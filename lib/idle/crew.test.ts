import { describe, expect, it } from "vitest";

import type { Department } from "@/lib/people/org";

import { alarmRank, crewLook, crewTree, fieldMembers, peopleOrder, personLine } from "./crew";
import type { CrewTask } from "./look";
import type { Member } from "./people";

const person = (id: string, department_id: string | null = null, extra: Partial<{ is_active: boolean; role: string }> = {}) => ({
  id,
  department_id,
  full_name: id,
  is_active: true,
  role: "employee",
  ...extra,
});

const dept = (id: string, head_id: string | null, parent_id: string | null = null): Department => ({
  id,
  company_id: "c",
  name: id,
  head_id,
  parent_id,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
});

const task = (id: string, patch: Partial<CrewTask> = {}): CrewTask => ({
  id,
  title: id,
  status: "accepted",
  overdue: false,
  question: null,
  unread: false,
  reason: null,
  href: `/tasks/${id}`,
  ...patch,
});

// Марат heads «Продажи»; inside it Тимур heads «Опт»; «Склад» has nobody; Айгуль belongs nowhere
const marat = person("marat", "sales", { role: "manager" });
const madi = person("madi", "sales");
const timur = person("timur", "opt", { role: "manager" });
const dana = person("dana", "opt");
const erlan = person("erlan", "store");
const aigul = person("aigul");
const people = [marat, madi, timur, dana, erlan, aigul];
const departments = [dept("sales", "marat"), dept("opt", "timur", "sales"), dept("store", null)];

const ids = (list: readonly { id: string }[]) => list.map((p) => p.id);

describe("crewTree — who stands in the director's field (D-228)", () => {
  it("only those who answer to the director: the top heads, the people of no department, a vacant department's people", () => {
    const tree = crewTree(people, people, departments);
    expect(ids(tree.top)).toEqual(["marat", "erlan", "aigul"]);
    expect(ids(tree.under.get("marat") ?? [])).toEqual(["madi", "timur"]);
    expect(ids(tree.under.get("timur") ?? [])).toEqual(["dana"]);
  });

  it("a company without departments — or before they are read — is everybody, as always", () => {
    expect(ids(crewTree(people, people, []).top)).toEqual(ids(people));
    expect(ids(crewTree(people, people, undefined).top)).toEqual(ids(people));
  });

  it("a vacant group answers to the head above it", () => {
    const tree = crewTree(people, people, [dept("sales", "marat"), dept("opt", null, "sales"), dept("store", null)]);
    expect(ids(tree.under.get("marat") ?? [])).toEqual(["madi", "timur", "dana"]);
  });

  it("a head who has left heads nobody: his people come up to the director", () => {
    const gone = { ...marat, is_active: false };
    const field = people.filter((p) => p.id !== "marat");
    const tree = crewTree(field, [gone, ...field], departments);
    expect(ids(tree.top)).toEqual(["madi", "timur", "erlan", "aigul"]);
    expect(ids(tree.under.get("timur") ?? [])).toEqual(["dana"]);
  });

  it("a boss who is not in the field (a secretary, the director) leaves his people in it", () => {
    const tree = crewTree([madi, aigul], people, departments);
    expect(ids(tree.top)).toEqual(["madi", "aigul"]);
  });
});

describe("fieldMembers — a head carries his branch", () => {
  const tasks: Record<string, CrewTask[]> = {
    marat: [task("m1")],
    dana: [task("d1", { status: "declined", reason: "нет машины" })],
    madi: [task("s1", { department: true, from: "от Марата" })],
  };
  const members = fieldMembers(crewTree(people, people, departments), (p) => ({ id: p.id, fullName: p.full_name, alias: null, tasks: tasks[p.id] ?? [] }));
  const head = members.find((m) => m.id === "marat")!;

  it("people right under him, a group's head with his own, the whole branch's tasks and its size", () => {
    expect(ids(head.people ?? [])).toEqual(["madi", "timur"]);
    expect(ids(head.people?.find((m) => m.id === "timur")?.people ?? [])).toEqual(["dana"]);
    expect(ids(head.branch ?? [])).toEqual(["s1", "d1"]);
    expect(head.size).toBe(3);
    expect(members.find((m) => m.id === "aigul")).not.toHaveProperty("people");
  });

  it("the branch's alarm over the director's task shows on the head's circle; a department's task only keeps him busy", () => {
    expect(crewLook(head)).toMatchObject({ busy: true, badge: "declined", ring: "broken", lead: { id: "d1" } });
    const quiet = fieldMembers(crewTree([marat, madi], people, departments), (p) => ({ id: p.id, fullName: p.full_name, alias: null, tasks: p.id === "madi" ? tasks.madi : [] }))[0]!;
    expect(crewLook(quiet)).toMatchObject({ busy: true, badge: null, ring: "spinning", tone: "var(--ok)" });
  });
});

describe("the rows of «Люди отдела»", () => {
  const member = (id: string, list: CrewTask[], size?: number): Member => ({ id, fullName: id, alias: null, tasks: list, ...(size ? { size } : {}) });

  it("the ones that need the director first, then work, then nothing to do", () => {
    const order = peopleOrder([
      member("free", []),
      member("work", [task("w")]),
      member("late", [task("l", { overdue: true })]),
      member("refused", [task("r", { status: "declined" })]),
      member("dept-late", [task("x", { overdue: true, department: true })]),
    ]);
    expect(ids(order)).toEqual(["refused", "late", "work", "dept-late", "free"]);
    expect(alarmRank(crewLook(member("q", [task("q", { question: "Где?" })])))).toBe(3);
  });

  it("says the stage of the task that matters most, the open tasks, a group's people", () => {
    expect(personLine(member("a", [task("a1", { status: "sent" }), task("a2")]))).toEqual({ word: "выдана, ещё не принята", tasks: "2 задачи", people: null });
    expect(personLine(member("b", [], 4))).toEqual({ word: "дел нет", tasks: null, people: "4 человека" });
  });
});
