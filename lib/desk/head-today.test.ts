import { describe, expect, it } from "vitest";

import type { Department } from "@/lib/people/org";
import type { BoardTask } from "@/lib/pulse/board";
import type { DeskReason } from "@/lib/tasks/reasons";

import { branchAudience, branchDepartments, branchRead, headDueToday, headMoment, headTodayTitle, headWork, isMissingFunction, unreachedWords } from "./head-today";

const NOW = new Date("2026-12-01T07:00:00Z"); // 12:00 in Aqtobe
const AT = "2026-11-29T04:00:00Z";

function task(id: string, more: Partial<BoardTask> = {}): BoardTask {
  return {
    id,
    title: `Задача ${id}`,
    status: "accepted",
    deadline: null,
    priority: "normal",
    created_at: AT,
    updated_at: AT,
    closed_at: null,
    assignee_id: "p1",
    author_id: "head",
    department_id: "d1",
    assignee: { full_name: "Асхат Нурланов" },
    ...more,
  } as unknown as BoardTask;
}

function dept(id: string, name: string, parent_id: string | null = null, head_id: string | null = null): Department {
  return { id, name, parent_id, head_id, company_id: "c", created_at: AT, updated_at: AT };
}

describe("branchDepartments (D-245)", () => {
  it("keeps his branch only, his own department at the top", () => {
    const all = [dept("top", "Компания"), dept("d1", "Продажи", "top", "head"), dept("d2", "Опт", "d1"), dept("other", "Склад", "top")];
    const out = branchDepartments(all, "d1", new Set(["d1", "d2"]));
    expect(out.map((d) => [d.id, d.parent_id])).toEqual([
      ["d1", null],
      ["d2", "d1"],
    ]);
  });

  it("is empty for a head of nothing", () => {
    expect(branchDepartments([dept("d1", "Продажи")], null, new Set(["d1"]))).toEqual([]);
  });
});

describe("headWork (D-245): the rules of «Задачи», split for the day", () => {
  const lane = [
    task("review", { status: "pending_review", deadline: "2026-12-02T12:00:00Z" }),
    task("late", { deadline: "2026-11-30T12:00:00Z" }),
    task("question"),
    task("quiet", { author_id: "boss", department_id: null }),
    task("calm", { deadline: "2026-12-01T13:00:00Z" }),
    task("closed", { status: "done" }),
  ];
  const reasons = new Map<string, DeskReason>([
    ["review", "review"],
    ["late", "overdue"],
    ["question", "question"],
  ]);
  const own = [task("o-new", { status: "sent", assignee_id: "head" }), task("o-work", { status: "accepted", assignee_id: "head" }), task("o-late", { status: "accepted", assignee_id: "head", deadline: "2026-11-30T09:00:00Z" })];
  const work = headWork(lane, new Set(["quiet"]), reasons, own, NOW);

  it("puts the decisions in the queue's order and the late ones apart", () => {
    expect(work.decisions.map((item) => [item.task.id, item.reason])).toEqual([
      ["review", "review"],
      ["question", "question"],
    ]);
    expect(work.late.map((item) => item.task.id)).toEqual(["late"]);
  });

  it("counts his own orders that wait for his move — new, returned, late in work", () => {
    expect(work.own.map((t) => t.id).sort()).toEqual(["o-late", "o-new"]);
  });

  it("runs only what he runs and is open: no director's order, nothing closed", () => {
    expect(work.runs.map((t) => t.id)).toEqual(["review", "late", "question", "calm"]);
  });

  it("gives the moment the very number of «Ждут меня» and says what it is made of", () => {
    const screen = headMoment(work, lane, work.runs, NOW);
    expect(screen.value).toBe(4);
    expect(screen.eyebrow).toBe("Ваш ход");
    expect(screen.tone).toBe("danger");
    expect(screen.label).toBe("задачи ждут вас");
    expect(screen.detail).toBe("1 на проверке · 1 вопрос · 2 ваших поручения · 1 просрочка в отделе");
  });

  it("with nothing waiting says the late ones, then the work in hand, then the calm", () => {
    const lateOnly = headMoment({ decisions: [], late: work.late, own: [] }, lane, work.runs, NOW);
    expect([lateOnly.value, lateOnly.eyebrow, lateOnly.label]).toEqual([1, "Просрочено", "задача отдела просрочена"]);
    const calm = headMoment({ decisions: [], late: [], own: [] }, lane, [task("w")], NOW);
    expect([calm.value, calm.eyebrow, calm.tone, calm.label, calm.detail]).toEqual([1, "Всё идёт по плану", "ok", "задача у отдела", "решений от вас не ждут"]);
    const untaken = headMoment({ decisions: [], late: [], own: [] }, lane, [task("s", { status: "sent" })], NOW);
    expect([untaken.eyebrow, untaken.tone]).toEqual(["Ждём ответа", "muted"]);
    const empty = headMoment({ decisions: [], late: [], own: [] }, [], [], NOW);
    expect([empty.value, empty.label]).toEqual([null, "У отдела нет открытых задач"]);
  });
});

describe("headDueToday (D-232 for a head): his calendar's rule", () => {
  const who = { userId: "head", role: "manager" as const };
  const reach = { people: new Set(["p1", "p2"]), departments: new Set(["d1"]) };

  it("takes today's deadlines of what he runs and of his own orders, open ones, the earliest first", () => {
    const rows = [task("a", { deadline: "2026-12-01T12:00:00Z" }), task("b", { deadline: "2026-12-02T12:00:00Z" }), task("c", { deadline: "2026-12-01T09:00:00Z" })];
    const own = [task("o", { assignee_id: "head", author_id: "boss", department_id: null, deadline: "2026-12-01T10:00:00Z" }), task("d", { assignee_id: "head", deadline: "2026-12-01T10:30:00Z", status: "done" })];
    expect(headDueToday(own, rows, who, reach, NOW).map((t) => t.id)).toEqual(["c", "o", "a"]);
  });

  it("says an order passed down once — by its subtask — and leaves the director's order to his person off", () => {
    const order = task("order", { assignee_id: "head", author_id: "boss", department_id: null, deadline: "2026-12-01T12:00:00Z" });
    const sub = task("sub", { delegated_from: "order", assignee_id: "p1", deadline: "2026-12-01T11:00:00Z" });
    const quiet = task("quiet", { author_id: "boss", department_id: null, assignee_id: "p2", deadline: "2026-12-01T10:00:00Z" });
    expect(headDueToday([order], [sub, quiet], who, reach, NOW).map((t) => t.id)).toEqual(["sub"]);
  });
});

describe("branchAudience (D-245): a head's «Эфир» counts his department", () => {
  const p = (id: string, more: Partial<{ is_active: boolean; role: "employee" | "manager" | "director" | "tv" | "secretary" }> = {}) => ({ id, is_active: true, role: "employee" as const, ...more });
  const people = [p("head", { role: "manager" }), p("a"), p("b", { is_active: false }), p("other"), p("boss", { role: "director" }), p("wall", { role: "tv" })];

  it("takes the working people of his branch and himself — nobody of another department, no director, no wall, nobody gone", () => {
    expect(branchAudience(people, new Set(["a", "b", "wall"]), "head")?.map((one) => one.id)).toEqual(["head", "a"]);
  });

  it("is unknown while the people are not read, and him alone in an empty branch", () => {
    expect(branchAudience(undefined, new Set(["a"]), "head")).toBeNull();
    expect(branchAudience(people, new Set(), "head")?.map((one) => one.id)).toEqual(["head"]);
  });
});

describe("branchRead (D-245): «не ведёте отдел» only on a real answer", () => {
  const ready = { kind: "ready" } as const;
  const loading = { kind: "loading" } as const;
  const failed = { kind: "failed", offline: false } as const;
  const offline = { kind: "failed", offline: true } as const;
  const stale = { kind: "stale", failedAt: 1, dataAt: 1 } as const;

  it("waits while either read is on its way", () => {
    expect(branchRead([loading, ready], null)).toBe("loading");
    expect(branchRead([ready, loading], null)).toBe("loading");
  });

  it("fails — never «none» — when either read failed or the network is gone with no copy", () => {
    expect(branchRead([failed, ready], null)).toBe("failed");
    expect(branchRead([ready, offline], null)).toBe("failed");
    expect(branchRead([failed, loading], { id: "d1" })).toBe("failed");
  });

  it("says «none» only when both are read and he heads nothing; a copy that missed a refresh still answers", () => {
    expect(branchRead([ready, ready], null)).toBe("none");
    expect(branchRead([ready, ready], { id: "d1" })).toBe("heads");
    expect(branchRead([stale, ready], { id: "d1" })).toBe("heads");
  });
});

describe("isMissingFunction (D-245): only the function itself not being there hides a card", () => {
  it("takes PostgREST's «no such function» and Postgres's own about the called function", () => {
    expect(isMissingFunction({ code: "PGRST202", message: "Could not find the function public.branch_rating without parameters in the schema cache" }, "branch_rating")).toBe(true);
    expect(isMissingFunction({ code: "42883", message: "function branch_day_events(timestamp with time zone, integer) does not exist" }, "branch_day_events")).toBe(true);
  });

  it("leaves every other failure a failure: a missing column, table or helper, a refusal, no error", () => {
    expect(isMissingFunction({ code: "42703", message: 'column "on_time_pct" does not exist' }, "branch_rating")).toBe(false);
    expect(isMissingFunction({ code: "42P01", message: 'relation "tv_events" does not exist' }, "branch_day_events")).toBe(false);
    expect(isMissingFunction({ code: "42883", message: "function head_desk_branch_head() does not exist" }, "branch_rating")).toBe(false);
    expect(isMissingFunction({ code: "P0001", message: "forbidden" }, "branch_rating")).toBe(false);
    expect(isMissingFunction(null, "branch_rating")).toBe(false);
  });
});

describe("the words of a head's day", () => {
  it("names the department in the title, the day alone without one", () => {
    expect(headTodayTitle({ name: "Продажи" })).toBe("Сегодня · Продажи");
    expect(headTodayTitle(null)).toBe("Сегодня");
  });

  it("says who of his people pushes do not reach, as «Команда» does", () => {
    expect(unreachedWords([])).toBeNull();
    expect(unreachedWords(["Асхат"])).toEqual({ count: "1 без уведомлений", rest: " · Асхат увидит задачи, только открыв Pulse", title: "Асхат" });
    expect(unreachedWords(["А", "Б", "В", "Г", "Д"])?.rest).toBe(" · А, Б, В и ещё 2 увидят задачи, только открыв Pulse");
  });
});
