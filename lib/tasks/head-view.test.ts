import { describe, expect, it } from "vitest";

import {
  approveSendsUp,
  awayNotice,
  decisionsOf,
  defaultHeadView,
  delegateNoteOf,
  lastReworkWords,
  departmentLane,
  FROM_DIRECTOR,
  hasDepartmentView,
  headScreen,
  headViewOf,
  headWaitingCount,
  HEAD_TAB_LABEL,
  outsideBranch,
  quietWord,
  reissueNeedsChoice,
  standInsOf,
} from "./head-view";
import type { StatusScreen } from "./overview";

const NOW = new Date("2026-11-29T06:00:00Z");
const marat = { userId: "marat", role: "manager" } as const;
// Марат heads «Продажи» and «Опт» under it; Ерлан and Айгуль are his people
const reach = { people: new Set(["erlan", "aigul"]), departments: new Set(["sales", "wholesale"]) };

type Row = { id: string; department_id: string | null; author_id: string; assignee_id: string; status: "sent" | "accepted" | "pending_review" | "declined" | "done" | "revoked" | "rework" | "scheduled" | "in_progress"; deadline: string | null; author?: { full_name: string } | null };
const row = (id: string, change: Partial<Row>): Row => ({ id, department_id: "sales", author_id: "marat", assignee_id: "erlan", status: "accepted", deadline: null, ...change });

describe("the head's switch", () => {
  it("only a head with a department has it", () => {
    expect(hasDepartmentView({ role: "manager" }, { id: "sales" })).toBe(true);
    expect(hasDepartmentView({ role: "manager" }, null)).toBe(false);
    expect(hasDepartmentView({ role: "employee" }, { id: "sales" })).toBe(false);
    expect(hasDepartmentView(undefined, { id: "sales" })).toBe(false);
  });

  it("the address keeps the choice; anything else is no choice", () => {
    expect(headViewOf("department")).toBe("department");
    expect(headViewOf("mine")).toBe("mine");
    expect(headViewOf("board")).toBeNull();
    expect(headViewOf(null)).toBeNull();
  });

  it("first look: «Отдел» when work waits for the head's decision, «Мои дела» otherwise", () => {
    expect(defaultHeadView([row("a", { status: "accepted" })], marat, reach)).toBe("mine");
    expect(defaultHeadView([row("a", { status: "pending_review" })], marat, reach)).toBe("department");
    expect(defaultHeadView([row("a", { status: "declined", department_id: "wholesale", author_id: "opt-head" })], marat, reach)).toBe("department");
    // the director's order to the head's person, handed in: the director decides, not the head
    expect(defaultHeadView([row("a", { status: "pending_review", department_id: null, author_id: "boss" })], marat, reach)).toBe("mine");
    expect(defaultHeadView([], marat, reach)).toBe("mine");
  });

  it("the tabs of «Отдел» are the head's words", () => {
    expect(Object.values(HEAD_TAB_LABEL)).toEqual(["Ждут меня", "У отдела", "Закрытые"]);
  });
});

describe("the department's lane — the task belongs to its department", () => {
  it("what the head's departments hold, whoever gave it; the rest of the head's people's work — quiet", () => {
    const rows = [
      row("run", {}),
      // given by the former head of «Продажи»: the department's, so the head runs it
      row("former", { author_id: "old-head" }),
      // the person has moved on: the task stays the department's
      row("moved", { assignee_id: "left-for-store" }),
      row("director", { department_id: null, author_id: "boss" }),
      // the department above gave the head's person a task: seen, not run
      row("above", { department_id: "company-top", author_id: "top-head" }),
      row("mine", { department_id: null, author_id: "boss", assignee_id: "marat" }),
      row("neighbour", { department_id: "store", author_id: "timur", assignee_id: "timur-man" }),
    ];
    const lane = departmentLane(rows, marat, reach);
    expect(lane.all.map((task) => task.id)).toEqual(["run", "former", "moved", "director", "above"]);
    expect([...lane.quiet]).toEqual(["director", "above"]);
  });

  it("a quiet task says who gave it", () => {
    expect(quietWord({ department_id: null })).toBe(FROM_DIRECTOR);
    expect(quietWord({ department_id: "company-top", author: { full_name: "Марат Оспанов" } })).toBe("от Марата");
  });

  it("decisions: handed in or refused in the head's departments, never their own order", () => {
    const rows = [
      row("review", { status: "pending_review" }),
      row("refused", { status: "declined", department_id: "wholesale", author_id: "opt-head" }),
      row("work", { status: "accepted" }),
      row("director", { status: "pending_review", department_id: null, author_id: "boss" }),
      row("above", { status: "pending_review", department_id: "company-top", author_id: "top-head" }),
      row("own", { status: "pending_review", assignee_id: "marat" }),
    ];
    expect(decisionsOf(rows, marat, reach).map((task) => task.id)).toEqual(["review", "refused"]);
  });
});

describe("the head's one number", () => {
  it("their moves and the department's decisions — as the badge counts them", () => {
    const own = [
      { status: "sent" as const, deadline: null },
      { status: "accepted" as const, deadline: "2026-11-28T06:00:00Z" },
      { status: "accepted" as const, deadline: "2026-11-30T06:00:00Z" },
    ];
    const department = [row("a", { status: "pending_review" }), row("b", { status: "accepted" })];
    expect(headWaitingCount(own, department, marat, reach, NOW)).toBe(3);
    expect(headWaitingCount([], [], marat, reach, NOW)).toBe(0);
  });
});

describe("the head above a group (D-224): the group's own head is called, he is not", () => {
  // «Продажи» (Марат) › «Опт» (Дина)
  const tree = {
    departments: [
      { id: "sales", head_id: "marat", parent_id: null },
      { id: "wholesale", head_id: "dina", parent_id: "sales" },
    ],
  };
  const rows = [
    row("review", { status: "pending_review" }),
    row("group-review", { status: "pending_review", department_id: "wholesale", author_id: "dina", assignee_id: "aigul" }),
    row("group-head", { status: "pending_review", department_id: "wholesale", author_id: "dina", assignee_id: "dina" }),
    { ...row("question", { status: "accepted" }), question: "Какой адрес?" },
    { ...row("time", { status: "rework" }), time_request: { proposed: "2026-12-02T10:00:00Z" } },
    { ...row("group-question", { status: "accepted", department_id: "wholesale", assignee_id: "aigul" }), question: "?" },
    row("late", { status: "accepted", deadline: "2026-11-28T06:00:00Z" }),
  ];

  it("counts what waits for him: his own departments' hand-ins, questions and requests for time, a group head's own hand-in", () => {
    expect(decisionsOf(rows, marat, reach, tree).map((task) => task.id)).toEqual(["review", "group-head", "question", "time"]);
    expect(headWaitingCount([], rows, marat, reach, NOW, tree)).toBe(4);
  });

  it("the group's work stays in his «Отдел», runnable, but waits for nobody's move there", () => {
    const lane = departmentLane(rows, marat, reach, tree);
    expect(lane.all.map((task) => task.id)).toContain("group-review");
    expect(lane.quiet.has("group-review")).toBe(false);
    expect([...lane.far]).toEqual(["group-review", "group-question"]);
  });

  it("a question alone opens «Отдел» first, as a hand-in does", () => {
    expect(defaultHeadView([rows[3]!], marat, reach, tree)).toBe("department");
    expect(defaultHeadView([rows[1]!], marat, reach, tree)).toBe("mine");
  });

  it("without the tree nothing is far", () => {
    expect(departmentLane(rows, marat, reach).far.size).toBe(0);
  });
});

describe("«Делегировать» a task back from rework (D-223)", () => {
  it("the director's words go down as the first «Пару слов»; any other task starts empty", () => {
    expect(delegateNoteOf({ status: "rework" }, "  Нет октября  ")).toBe("Нет октября");
    expect(delegateNoteOf({ status: "rework" }, null)).toBe("");
    expect(delegateNoteOf({ status: "accepted" }, "Нет октября")).toBe("");
    expect(delegateNoteOf({ status: "rework" }, "x".repeat(600))).toHaveLength(500);
  });

  it("the director's newest rework words of a thread", () => {
    const thread = [
      { seq: 3, content: "Нет октября", meta: { rework_comment: true } },
      { seq: 5, content: "И ноября", meta: { rework_comment: true } },
      { seq: 6, content: "Хорошо", meta: {} },
      { seq: 7, content: "  ", meta: { rework_comment: true } },
    ];
    expect(lastReworkWords(thread)).toBe("И ноября");
    expect(lastReworkWords([])).toBeNull();
    expect(lastReworkWords(undefined)).toBeNull();
  });
});

describe("«Выдать снова» to the same person — or the choice first (D-139, D-227)", () => {
  const madi = { assignee_id: "madi", assignee: { full_name: "Мади Каримов" } };
  const people = [
    { id: "madi", is_active: true },
    { id: "gone", is_active: false },
  ];
  const branch = new Set(["madi", "aigul"]);

  it("one press while the person works here and, for a head, is of the branch", () => {
    expect(reissueNeedsChoice(madi, people, branch)).toBe(false);
    expect(reissueNeedsChoice(madi, people, null)).toBe(false);
  });

  it("a person who left the head's branch: the choice of his own people first; the director gives to anybody", () => {
    expect(reissueNeedsChoice(madi, people, new Set(["aigul"]))).toBe(true);
    expect(reissueNeedsChoice({ ...madi, assignee_id: "zhanna" }, [...people, { id: "zhanna", is_active: true }], null)).toBe(false);
  });

  it("nobody, or somebody who has left the company: the choice first; a roster not read is no objection", () => {
    expect(reissueNeedsChoice({ assignee_id: null, assignee: null }, people, null)).toBe(true);
    expect(reissueNeedsChoice({ ...madi, assignee_id: "gone" }, people, null)).toBe(true);
    expect(reissueNeedsChoice(madi, null, null)).toBe(false);
  });
});

describe("the colleague a refusal suggests (D-226)", () => {
  it("of the head's branch — one press; elsewhere — the choice opens and says why", () => {
    expect(outsideBranch({ id: "aigul", name: "Айгуль Сапарова" }, reach.people)).toBeNull();
    expect(outsideBranch({ id: "zhanna", name: "Жанна Ким" }, reach.people)).toBe("Жанна — не из вашего отдела. Передать можно своим людям");
  });

  it("the director gives to anybody", () => {
    expect(outsideBranch({ id: "zhanna", name: "Жанна Ким" }, null)).toBeNull();
  });
});

describe("the head's status screen", () => {
  it("says «у отдела», not «у команды»", () => {
    const screen = { eyebrow: "Всё идёт по плану", label: "3 задачи у команды", detail: "решений от вас не ждут" } as StatusScreen;
    expect(headScreen(screen).label).toBe("3 задачи у отдела");
    expect(headScreen(screen).detail).toBe("решений от вас не ждут");
  });
});

describe("accepting a subtask", () => {
  const parent = { id: "parent", assignee_id: "marat", status: "accepted" as const };
  it("sends the task up when the one accepting holds it and it is in work (as the SQL does)", () => {
    expect(approveSendsUp({ delegated_from: "parent" }, marat, parent)).toBe(true);
    expect(approveSendsUp({ delegated_from: null }, marat, parent)).toBe(false);
    // the director accepting the subtask leaves the head's task alone
    expect(approveSendsUp({ delegated_from: "parent" }, { userId: "boss", role: "director" }, parent)).toBe(false);
  });

  it("a new head accepting a subtask the former head made: the former head holds the task — a plain accept", () => {
    expect(approveSendsUp({ delegated_from: "parent" }, { userId: "new-head", role: "manager" }, parent)).toBe(false);
  });

  it("the task not on the phone, or not in work: a plain accept", () => {
    expect(approveSendsUp({ delegated_from: "parent" }, marat, null)).toBe(false);
    expect(approveSendsUp({ delegated_from: "parent" }, marat, { ...parent, status: "pending_review" })).toBe(false);
    expect(approveSendsUp({ delegated_from: "parent" }, marat, { ...parent, id: "other" })).toBe(false);
  });
});

describe("the head's own work is «Мои дела», never «Ждут меня»", () => {
  it("a task of the head's own department held by the head: not a decision, not in «Отдел»", () => {
    const own = row("own", { status: "pending_review", assignee_id: "marat", author_id: "top-head" });
    expect(decisionsOf([own], marat, reach)).toEqual([]);
    expect(departmentLane([own], marat, reach).all).toEqual([]);
    expect(defaultHeadView([own], marat, reach)).toBe("mine");
    expect(headWaitingCount([], [own], marat, reach, NOW)).toBe(0);
  });
});

describe("a head away (D-236): the head above stands in, the away head is told who decides", () => {
  // «Продажи» (Марат) › «Опт» (Дина, in the test as the group's head)
  const departments = [
    { id: "sales", head_id: "marat", parent_id: null },
    { id: "wholesale", head_id: "dina", parent_id: "sales" },
  ];
  const people = (dina: string, marat = "active") => [
    { id: "marat", is_active: true, availability: marat, full_name: "Марат Оспанов" },
    { id: "dina", is_active: true, availability: dina, full_name: "Дина Ахметова" },
  ];
  const group = row("g", { status: "pending_review", department_id: "wholesale", author_id: "dina", assignee_id: "aigul" });
  const own = row("o", { status: "pending_review" });

  it("the head above: the group's hand-in waits for him, said «за Дину: в отпуске»", () => {
    const tree = { departments, people: people("vacation") };
    expect(decisionsOf([group, own], marat, reach, tree).map((task) => task.id)).toEqual(["g", "o"]);
    expect([...departmentLane([group, own], marat, reach, tree).far]).toEqual([]);
    expect(standInsOf([group, own], marat, tree)).toEqual(new Map([["g", "за Дину: в отпуске"]]));
  });

  it("back at work: the group's again, nothing said", () => {
    const tree = { departments, people: people("active") };
    expect(decisionsOf([group, own], marat, reach, tree).map((task) => task.id)).toEqual(["o"]);
    expect(standInsOf([group, own], marat, tree).size).toBe(0);
  });

  it("the away head's own «Отдел» says who decides meanwhile — the head above, or the director", () => {
    const dina = { userId: "dina", role: "manager" } as const;
    expect(awayNotice(dina, { departments, people: people("vacation") })).toBe("Вы в отпуске — решения по отделу сейчас принимает Марат");
    expect(awayNotice(dina, { departments, people: people("sick", "vacation") })).toBe("Вы на больничном — решения по отделу сейчас принимает директор");
    expect(awayNotice(dina, { departments, people: people("active") })).toBeNull();
    expect(awayNotice(dina, null)).toBeNull();
    // the away group head is not waited for
    expect(decisionsOf([group], dina, { people: new Set(["aigul"]), departments: new Set(["wholesale"]) }, { departments, people: people("vacation") })).toEqual([]);
  });
});
