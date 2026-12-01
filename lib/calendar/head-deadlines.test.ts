import { describe, expect, it } from "vitest";

import { deadlineMarks } from "@/components/desk/calendar/deadlines";
import type { TaskWithPeople } from "@/lib/tasks/queries";

import { headDeadlineTasks } from "./head-deadlines";

const task = (id: string, f: Partial<TaskWithPeople>): TaskWithPeople =>
  ({ id, title: id, status: "accepted", department_id: null, delegated_from: null, author_id: "boss", assignee_id: "erbol", created_at: "2026-12-01T05:00:00Z", deadline: "2026-12-03T13:00:00Z", ...f }) as TaskWithPeople;

const ERBOL = { userId: "erbol", role: "manager" as const };
const REACH = { people: new Set(["bekzat", "aizhan"]), departments: new Set(["kaz"]) };

describe("«Сроки задач» on a head's calendar (D-245)", () => {
  it("his own orders and the branch's tasks he runs — not the director's orders to his people", () => {
    const own = [task("report", {})];
    const rows = [
      task("shelf", { department_id: "kaz", author_id: "erbol", assignee_id: "bekzat" }),
      task("cash", { assignee_id: "bekzat" }), // the director's to Бекзат: seen, not run
    ];
    expect(headDeadlineTasks(own, rows, ERBOL, REACH).map((t) => t.id)).toEqual(["report", "shelf"]);
  });

  it("an order he passed down stands once — by its subtask, the person doing it named", () => {
    const own = [task("showcase", {})];
    const rows = [task("showcase-sub", { department_id: "kaz", author_id: "erbol", assignee_id: "bekzat", delegated_from: "showcase" })];
    expect(headDeadlineTasks(own, rows, ERBOL, REACH).map((t) => t.id)).toEqual(["showcase-sub"]);
  });

  it("a refused subtask («Не могу») leaves the order's own mark: the work is his and its deadline runs", () => {
    const now = new Date("2026-12-01T05:00:00Z");
    const own = [task("showcase", { deadline: "2026-12-04T13:00:00Z" })];
    const rows = [task("showcase-sub", { department_id: "kaz", assignee_id: "bekzat", delegated_from: "showcase", status: "declined", deadline: "2026-12-04T13:00:00Z" })];
    const tasks = headDeadlineTasks(own, rows, ERBOL, REACH);
    expect(tasks.map((t) => t.id)).toEqual(["showcase", "showcase-sub"]);
    // on Friday: one mark — the order's; the refusal draws none
    expect((deadlineMarks(tasks, ["2026-12-04"], "2026-12-01", now, { meId: "erbol" }).get("2026-12-04") ?? []).map((mark) => mark.id)).toEqual(["showcase"]);
  });

  it("a subtask with no date of its own leaves the order's mark too", () => {
    const own = [task("showcase", {})];
    const rows = [task("showcase-sub", { department_id: "kaz", assignee_id: "bekzat", delegated_from: "showcase", deadline: null })];
    expect(headDeadlineTasks(own, rows, ERBOL, REACH).map((t) => t.id)).toEqual(["showcase", "showcase-sub"]);
  });

  it("a recalled subtask gives the order back to him", () => {
    const own = [task("showcase", {})];
    const rows = [task("showcase-sub", { department_id: "kaz", assignee_id: "bekzat", delegated_from: "showcase", status: "revoked" })];
    expect(headDeadlineTasks(own, rows, ERBOL, REACH).map((t) => t.id)).toEqual(["showcase", "showcase-sub"]);
  });

  it("a mark of a task he holds himself says «Вы»; anybody else's — their name", () => {
    const now = new Date("2026-12-01T05:00:00Z");
    const tasks = [task("report", { assignee: { full_name: "Ербол Нурланов" } } as Partial<TaskWithPeople>), task("shelf", { assignee_id: "bekzat", deadline: "2026-12-03T10:00:00Z", assignee: { full_name: "Бекзат Алиев" } } as Partial<TaskWithPeople>)];
    const marks = deadlineMarks(tasks, ["2026-12-03"], "2026-12-01", now, { meId: "erbol" }).get("2026-12-03") ?? [];
    expect(marks.map((mark) => mark.who)).toEqual(["Бекзат Алиев", "Вы"]);
    // the director's layer: no reader named — the holder's name as before
    expect((deadlineMarks(tasks, ["2026-12-03"], "2026-12-01", now).get("2026-12-03") ?? []).map((mark) => mark.who)).toEqual(["Бекзат Алиев", "Ербол Нурланов"]);
  });

  it("a department outside his branch, and his own work in a list of the department, are not his to run", () => {
    const rows = [task("far", { department_id: "sales", assignee_id: "stas" }), task("mine", { department_id: "kaz", assignee_id: "erbol" })];
    expect(headDeadlineTasks([], rows, ERBOL, REACH)).toEqual([]);
  });
});
