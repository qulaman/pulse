import { describe, expect, it } from "vitest";

import type { Reach } from "@/lib/tasks/department";

import { apartFromDirector, firstHeadTab, FROM_DIRECTOR_GROUP, headPartFor, headReasons, headTabOf, outsideWords, ownMainMove, ownMoves, ownSections, parseOwnTab, suggestionFit } from "./head";

const NOW = new Date("2026-11-30T09:00:00Z");
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR).toISOString();

const marat = { userId: "marat", role: "manager" } as const;
// Марат heads «Продажи» (Ерлан, Айгуль)
const reach: Reach = { people: new Set(["erlan", "aigul"]), departments: new Set(["sales"]) };

const row = (id: string, patch: Record<string, unknown> = {}) => ({
  id,
  status: "accepted" as const,
  deadline: null as string | null,
  priority: "normal",
  created_at: at(-10),
  closed_at: null as string | null,
  updated_at: at(-1),
  scheduled_send_at: null,
  assignee: { full_name: "Ерлан Беков" },
  assignee_id: "erlan",
  author_id: "marat",
  department_id: "sales" as string | null,
  question: null as string | null,
  time_request: null as unknown,
  ...patch,
});

describe("«Мои дела» of a head on the desk (D-229)", () => {
  it("reads the tab from the address, nothing odd", () => {
    expect(parseOwnTab("working")).toBe("working");
    expect(parseOwnTab("yours")).toBeNull();
    expect(parseOwnTab(null)).toBeNull();
  });

  it("puts a new or returned order under «Ждут вас», work in hand by the phone's piles, history by the day", () => {
    const tasks = [
      row("new", { status: "sent", deadline: at(30) }),
      row("back", { status: "rework", deadline: at(5) }),
      row("work", { status: "accepted", deadline: at(-2) }),
      row("given", { status: "pending_review" }),
      row("done", { status: "done", closed_at: at(-3) }),
    ];
    expect(ownSections(tasks, "new", NOW).flatMap((s) => s.tasks.map((t) => t.id))).toEqual(["back", "new"]);
    expect(ownSections(tasks, "working", NOW).flatMap((s) => s.tasks.map((t) => t.id)).sort()).toEqual(["given", "work"]);
    expect(ownSections(tasks, "closed", NOW).flatMap((s) => s.tasks.map((t) => t.id))).toEqual(["done"]);
    expect(ownSections([], "new", NOW)).toEqual([]);
  });

  it("offers the holder's own move on the row: «Принял» on a new order, «Выполнено» on work in hand", () => {
    expect(ownMainMove({ status: "sent" })).toBe("accept");
    expect(ownMainMove({ status: "accepted" })).toBe("complete");
    expect(ownMainMove({ status: "rework" })).toBe("complete");
    expect(ownMainMove({ status: "pending_review" })).toBeNull();
    expect(ownMainMove({ status: "done" })).toBeNull();
  });

  it("offers no holder's move on the row while somebody of his branch does the work (B-10)", () => {
    expect(ownMainMove({ status: "accepted" }, true)).toBeNull();
    expect(ownMainMove({ status: "sent" }, true)).toBeNull();
  });

  it("gives the holder his phone's moves on his own order: keys, «Делегировать», «Передать», «Уточнить», «Не могу»", () => {
    const free = { delegable: true, passable: true, doing: null };
    expect(ownMoves({ status: "sent" }, free)).toEqual(["accept", "complete", "delegate", "pass", "ask", "cant"]);
    expect(ownMoves({ status: "accepted" }, free)).toEqual(["complete", "delegate", "pass", "ask", "cant"]);
    expect(ownMoves({ status: "rework" }, { ...free, delegable: false })).toEqual(["complete", "pass", "ask", "cant"]);
    expect(ownMoves({ status: "pending_review" }, { delegable: false, passable: false, doing: null })).toEqual([]);
    expect(ownMoves({ status: "done" }, { delegable: false, passable: false, doing: null })).toEqual([]);
  });

  it("steps the holder's keys aside while the work is passed down: no «Не могу», «Выполнено» or «Передать» (B-10)", () => {
    // the subtask is made: «Уточнить» and «Забрать себе»
    expect(ownMoves({ status: "accepted" }, { delegable: false, passable: true, doing: { id: "sub" } })).toEqual(["ask", "takeBack"]);
    expect(ownMoves({ status: "sent" }, { delegable: false, passable: true, doing: { id: "sub" } })).toEqual(["ask", "takeBack"]);
    // the tap is still in its «Отменить» window: nothing to take back yet
    expect(ownMoves({ status: "accepted" }, { delegable: false, passable: true, doing: { id: null } })).toEqual(["ask"]);
    // handed up already: only the subtask can be recalled
    expect(ownMoves({ status: "pending_review" }, { delegable: false, passable: false, doing: { id: "sub" } })).toEqual(["takeBack"]);
  });
});

describe("the colleague a refusal suggests, in a head's hand (B-17)", () => {
  const aigul = { id: "aigul", name: "Айгуль Сапарова" };
  const branch = new Set(["erlan", "aigul"]);

  it("is one press while the person is of his branch, or for the director", () => {
    expect(suggestionFit(aigul, branch)).toEqual({ inside: aigul, outside: null });
    expect(suggestionFit(aigul, null)).toEqual({ inside: aigul, outside: null });
  });

  it("opens the choice of his own people when the person is outside the branch, and says why", () => {
    expect(suggestionFit(aigul, new Set(["erlan"]))).toEqual({ inside: null, outside: aigul });
    expect(outsideWords(aigul.name)).toBe("Айгуль — не из вашего отдела. Передать можно своим людям");
  });

  it("is nothing when the refusal suggests nobody", () => {
    expect(suggestionFit(null, branch)).toEqual({ inside: null, outside: null });
    expect(suggestionFit(undefined, null)).toEqual({ inside: null, outside: null });
  });
});

describe("the director's orders to a head's people stand apart in «Отдел» (D-241)", () => {
  const ours = row("ours");
  const fromBoss = row("boss-1", { department_id: null, author_id: "boss" });
  const fromBossLate = row("boss-2", { department_id: null, author_id: "boss", deadline: at(-3) });
  const above = row("above", { department_id: "top", author_id: "chief" });
  const quiet = new Set(["boss-1", "boss-2", "above"]);

  it("one quiet group «От директора» at the end, out of the groups of the work he runs", () => {
    const sections = [
      { key: "stage-work", title: "В работе", tone: "ok" as const, tasks: [ours, fromBoss, above] },
      { key: "stage-late", title: "Просрочено", tone: "danger" as const, tasks: [fromBossLate] },
    ];
    const out = apartFromDirector(sections, quiet);
    expect(out.map((section) => [section.key, section.tasks.map((task) => task.id)])).toEqual([
      // a department above's task stays where it stood
      ["stage-work", ["ours", "above"]],
      ["from-director", ["boss-2", "boss-1"]],
    ]);
    expect(out.at(-1)).toMatchObject({ key: FROM_DIRECTOR_GROUP, title: "От директора", tone: "muted" });
  });

  it("no director's order — the groups as they were", () => {
    const sections = [{ key: "stage-work", title: "В работе", tone: "ok" as const, tasks: [ours] }];
    expect(apartFromDirector(sections, quiet)).toEqual(sections);
  });
});

describe("«Отдел» of a head on the desk (D-229)", () => {
  it("waits for the head only on what he runs: his department's hand-ins, questions, refusals, late work", () => {
    const rows = [
      row("handed", { status: "pending_review" }),
      row("asks", { question: "какой адрес?" }),
      row("refused", { status: "declined" }),
      row("late", { deadline: at(-5) }),
      row("calm", { deadline: at(20) }),
      // the director's order to his person: seen, never his move
      row("director", { department_id: null, author_id: "boss", status: "pending_review" }),
      // his own order is «Мои дела»
      row("mine", { assignee_id: "marat", status: "pending_review" }),
    ];
    const reasons = headReasons(rows, marat, reach, NOW);
    expect(Object.fromEntries(reasons)).toEqual({ handed: "review", asks: "question", refused: "declined", late: "overdue" });
  });

  it("waits for the head only where he is the nearest head: a group with its own head waits for that head (R14)", () => {
    // «Продажи» (Марат) › «Опт» (Нурлан): Стас of «Опт» hands in; Айгуль of «Продажи» hands in
    const tree = {
      departments: [
        { id: "sales", head_id: "marat", parent_id: null },
        { id: "whole", head_id: "nurlan", parent_id: "sales" },
        { id: "store", head_id: null, parent_id: "sales" },
      ],
      people: [
        { id: "marat", is_active: true },
        { id: "nurlan", is_active: true },
      ],
    };
    const wide: Reach = { people: new Set(["aigul", "stas", "nurlan", "dana"]), departments: new Set(["sales", "whole", "store"]) };
    const rows = [
      row("ours", { assignee_id: "aigul", status: "pending_review" }),
      row("group", { assignee_id: "stas", department_id: "whole", status: "pending_review" }),
      row("group-late", { assignee_id: "stas", department_id: "whole", deadline: at(-5) }),
      // the group's head hands in his own work: Марат is the nearest head over it
      row("group-head", { assignee_id: "nurlan", department_id: "whole", status: "pending_review" }),
      // a group with no head of its own: Марат is the nearest one
      row("vacant", { assignee_id: "dana", department_id: "store", status: "declined" }),
    ];
    expect(Object.fromEntries(headReasons(rows, marat, wide, NOW, tree))).toEqual({ ours: "review", "group-head": "review", vacant: "declined" });
    // the tree not read yet: the wider rule of who runs it, as before
    expect([...headReasons(rows, marat, wide, NOW).keys()].sort()).toEqual(["group", "group-head", "group-late", "ours", "vacant"]);
  });

  it("stands a row in «Ждут меня» with a reason, closed ones in «Закрытые», the rest in «У отдела»", () => {
    expect(headTabOf({ status: "pending_review" }, "review")).toBe("yours");
    expect(headTabOf({ status: "pending_review" }, null)).toBe("working");
    expect(headTabOf({ status: "declined" }, null)).toBe("working");
    expect(headTabOf({ status: "done" }, null)).toBe("closed");
    expect(headTabOf({ status: "revoked" }, null)).toBe("closed");
  });
});

describe("which part of «Задачи» opens (D-229)", () => {
  const ownIds = new Set(["own-1"]);
  const laneIds = new Set(["dept-1"]);

  it("the part the address names wins", () => {
    expect(headPartFor({ chosen: "department", openId: "own-1", ownIds, laneIds, firstLook: "mine" })).toBe("department");
  });

  it("a task named by its id opens the part whose list holds it, whatever the first look", () => {
    expect(headPartFor({ chosen: null, openId: "own-1", ownIds, laneIds, firstLook: "department" })).toBe("mine");
    expect(headPartFor({ chosen: null, openId: "dept-1", ownIds, laneIds, firstLook: "mine" })).toBe("department");
  });

  it("a task neither list holds yet, or no task — the first look, «Мои дела» before it is decided", () => {
    expect(headPartFor({ chosen: null, openId: "dept-1", ownIds, laneIds: null, firstLook: null })).toBe("mine");
    expect(headPartFor({ chosen: null, openId: null, ownIds, laneIds, firstLook: "department" })).toBe("department");
  });

  it("«Отдел» opens on «Ждут меня» while anything waits for the head", () => {
    expect(firstHeadTab(new Map([["t", "review" as const]]))).toBe("yours");
    expect(firstHeadTab(new Map())).toBe("working");
  });
});
