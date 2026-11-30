import { describe, expect, it } from "vitest";

import type { Department, OrgPerson } from "./org";
import { heirOf, OPEN, openWork, passAll, passNotes, type OpenTask } from "./handover";

const task = (id: string, status: OpenTask["status"], more: Partial<OpenTask> = {}): OpenTask => ({ id, title: id, status, deadline: null, ...more });

describe("openWork", () => {
  const rows = [task("a", "sent"), task("b", "accepted"), task("c", "rework"), task("d", "pending_review"), task("e", "scheduled")];

  it("says what can move and what stays, in numbers", () => {
    expect(openWork(rows, true)).toMatchObject({ total: 5, movable: 3, review: 1, scheduled: 1, delegated: 0, decisions: 0, morning: 0 });
    expect(openWork(rows, true).tasks.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  it("gives the secretary the numbers without a single task", () => {
    const work = openWork([...rows, task("f", "accepted", { doer: "Айгуль" })], false, { decisions: 2, morning: 1 });
    expect(work).toMatchObject({ total: 6, delegated: 1, decisions: 2, morning: 1 });
    expect(work.tasks).toEqual([]);
    expect(work.doing).toEqual([]);
  });

  it("never offers a task somebody else is doing in a subtask: it stays in work (A-1)", () => {
    const work = openWork([task("kp", "accepted", { doer: "Айгуль" }), task("b", "accepted")], true);
    expect(work.tasks.map((t) => t.id)).toEqual(["b"]);
    expect(work.doing.map((t) => t.id)).toEqual(["kp"]);
    expect(work).toMatchObject({ movable: 1, delegated: 1 });
  });

  it("does not take a refused task for open work", () => {
    expect(OPEN).not.toContain("declined");
  });
});

const AT = "2026-11-29T00:00:00Z";
const dept = (id: string, head_id: string | null, parent_id: string | null = null): Department => ({ id, name: id, head_id, parent_id, company_id: "c", created_at: AT, updated_at: AT });
const DEPARTMENTS = [dept("sales", "marat"), dept("opt", "dina", "sales"), dept("store", null)];
const person = (id: string, department_id: string | null, role = "employee"): OrgPerson => ({ id, department_id, role, is_active: true, full_name: id });
const PEOPLE = [person("marat", "sales", "manager"), person("dina", "opt", "manager"), person("stas", "sales"), person("timur", "store")];

describe("passNotes (R1)", () => {
  const tasks = [
    task("a", "accepted", { department_id: "sales" }),
    task("b", "accepted", { department_id: "sales" }),
    task("c", "accepted", { department_id: "sales", delegated_from: "parent" }),
    task("d", "accepted"),
  ];

  it("a department's task stays in it for a person of its tree, a subtask always; the director's are not said", () => {
    expect(passNotes(tasks, "opt", DEPARTMENTS)).toEqual([{ departmentId: "sales", count: 3, stays: true }]);
  });

  it("to somebody outside the tree a department's task becomes the caller's; the subtask still stays", () => {
    expect(passNotes(tasks, "store", DEPARTMENTS)).toEqual([
      { departmentId: "sales", count: 1, stays: true },
      { departmentId: "sales", count: 2, stays: false },
    ]);
    expect(passNotes(tasks, null, DEPARTMENTS).find((note) => !note.stays)?.count).toBe(2);
  });
});

describe("heirOf (A-6)", () => {
  it("the new head decides; with none — the nearest head above; at the top — the director (null)", () => {
    expect(heirOf(DEPARTMENTS[1], "dina", "stas", PEOPLE, DEPARTMENTS)?.id).toBe("stas");
    expect(heirOf(DEPARTMENTS[1], "dina", null, PEOPLE, DEPARTMENTS)?.id).toBe("marat");
    expect(heirOf(DEPARTMENTS[0], "marat", null, PEOPLE, DEPARTMENTS)).toBeNull();
  });
});

describe("passAll", () => {
  it("hands over everything when nothing fails", async () => {
    const seen: number[] = [];
    const result = await passAll([1, 2, 3, 4, 5], async (n) => void seen.push(n));
    expect(result.passed.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(result.failed).toEqual([]);
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it("keeps one failure to its task, with the reason, and goes on", async () => {
    const result = await passAll(["a", "b", "c", "d"], async (id) => {
      if (id === "b") throw new Error("Так нельзя: статус уже изменился");
    });
    expect(result.passed.sort()).toEqual(["a", "c", "d"]);
    expect(result.failed).toEqual([{ task: "b", reason: "Так нельзя: статус уже изменился" }]);
  });

  it("says something even when the failure says nothing", async () => {
    const result = await passAll(["a"], () => Promise.reject(new Error("")));
    expect(result.failed[0].reason).toBe("Не получилось передать");
  });

  it("does not run more at once than asked", async () => {
    let now = 0;
    let most = 0;
    await passAll([1, 2, 3, 4, 5, 6, 7], async () => {
      now += 1;
      most = Math.max(most, now);
      await new Promise((resolve) => setTimeout(resolve, 1));
      now -= 1;
    }, 2);
    expect(most).toBe(2);
  });

  it("has nothing to do on an empty list", async () => {
    expect(await passAll([], () => Promise.reject(new Error("never")))).toEqual({ passed: [], failed: [] });
  });
});
