import { describe, expect, it } from "vitest";

import type { Note } from "@/lib/notes/queries";

import { handBody, handDetails } from "./assignPoint";
import { addresseeLabel, branchProgress, departmentOptions, fillDown, foldedInto, foldedKids, handLines, sendSignature, sendsOf, taskCount, type LinePick } from "./handout";

let at = 0;
function note(id: string, text: string, extra: Partial<Note> = {}): Note {
  at += 1;
  return {
    id,
    text,
    parent_id: null,
    position: at,
    created_at: `2026-12-04T00:00:${String(at).padStart(2, "0")}Z`,
    converted_task_id: null,
    done_at: null,
    audio_path: null,
    ...extra,
  } as Note;
}

const erlan = { id: "erlan", full_name: "Ерлан Бекмуханов" };
const marat = { id: "marat", full_name: "Марат Сеитов" };
const pick = (people: LinePick["people"], extra: Partial<LinePick> = {}): LinePick => ({ people, urgent: false, ...extra });

/** «Склад» with three sub-points, then a plain point. */
function board() {
  const rows = [
    note("p1", "Открыть склад"),
    note("k1", "Найти помещение", { parent_id: "p1" }),
    note("k2", "Стеллажи", { parent_id: "p1" }),
    note("k3", "Кладовщик", { parent_id: "p1" }),
    note("p2", "Обновить прайс"),
  ];
  return { rows, lines: handLines(rows) };
}

describe("handLines", () => {
  it("keeps the order of the board and only what has words", () => {
    const rows = [note("p1", "Склад"), note("k1", "  ", { parent_id: "p1" }), note("k2", "Стеллажи", { parent_id: "p1" }), note("p2", "")];
    const lines = handLines(rows);
    expect(lines.map((line) => line.row.id)).toEqual(["p1", "k2"]);
    expect(lines[0].kids.map((kid) => kid.id)).toEqual(["k2"]);
    expect(lines[1]).toMatchObject({ sub: true, parentId: "p1" });
  });
});

describe("a point and its sub-points", () => {
  it("sub-points with their own «Кому» are tasks of their own; the point is not sent", () => {
    const { lines } = board();
    const picks = new Map([
      ["k1", pick([erlan])],
      ["k2", pick([marat])],
    ]);
    const sends = sendsOf(lines, picks, null);
    expect(sends.map((send) => [send.row.id, send.people[0].id, send.kids.length])).toEqual([
      ["k1", "erlan", 0],
      ["k2", "marat", 0],
    ]);
  });

  it("a point with a «Кому» takes the sub-points that have none inside its task", () => {
    const { lines } = board();
    const picks = new Map([
      ["p1", pick([erlan])],
      ["k2", pick([marat])],
    ]);
    const sends = sendsOf(lines, picks, null);
    expect(sends.find((send) => send.row.id === "p1")?.kids.map((kid) => kid.id)).toEqual(["k1", "k3"]);
    expect(sends.find((send) => send.row.id === "k2")?.kids).toEqual([]);
    expect(foldedInto(lines[1], lines, picks)?.[0].id).toBe("erlan");
    expect(foldedInto(lines[2], lines, picks)).toBeNull();
  });

  it("never takes a sub-point that is already a task or ticked", () => {
    const rows = [note("p1", "Склад"), note("k1", "Помещение", { parent_id: "p1", converted_task_id: "t9" }), note("k2", "Стеллажи", { parent_id: "p1", done_at: "2026-12-01T00:00:00Z" }), note("k3", "Кладовщик", { parent_id: "p1" })];
    const lines = handLines(rows);
    expect(foldedKids(lines[0], new Map([["p1", pick([erlan])]])).map((kid) => kid.id)).toEqual(["k3"]);
  });

  it("a sub-point with a deadline or «срочно» of its own is not taken inside: what was set stays in sight", () => {
    const { lines } = board();
    const picks = new Map([
      ["p1", pick([erlan])],
      ["k2", pick([], { deadlineIso: "2026-12-05T10:00:00.000Z" })],
      ["k3", pick([], { urgent: true })],
    ]);
    expect(foldedKids(lines[0], picks).map((kid) => kid.id)).toEqual(["k1"]);
    expect(foldedInto(lines[2], lines, picks)).toBeNull();
    // with no «Кому» they are not sent either
    expect(sendsOf(lines, picks, null).map((send) => send.row.id)).toEqual(["p1"]);
  });

  it("a line already handed out is not sent again, whatever is picked", () => {
    const rows = [note("p1", "Склад", { converted_task_id: "t1" }), note("k1", "Помещение", { parent_id: "p1" })];
    const lines = handLines(rows);
    const picks = new Map([["p1", pick([erlan])]]);
    expect(sendsOf(lines, picks, null)).toEqual([]);
    expect(foldedInto(lines[1], lines, picks)).toBeNull();
  });

  it("«каждому подпункту» gives the point's choice down and stops sending the point", () => {
    const { lines } = board();
    const picks = new Map([
      ["p1", pick([erlan], { deadlineIso: "2026-12-11T18:00:00+05:00", urgent: true })],
      ["k2", pick([marat])],
    ]);
    const next = fillDown(lines[0], picks);
    expect(next?.has("p1")).toBe(false);
    expect(next?.get("k1")).toEqual({ people: [erlan], deadlineIso: "2026-12-11T18:00:00+05:00", urgent: true });
    expect(next?.get("k2")?.people[0].id).toBe("marat");
    expect(next?.get("k3")?.people[0].id).toBe("erlan");
    expect(fillDown(lines[4], picks)).toBeNull();
  });
});

describe("deadlines and counts", () => {
  it("a line follows «Срок всем» until it has its own; «без срока» said for a line holds", () => {
    const { lines } = board();
    const common = "2026-12-11T18:00:00+05:00";
    const picks = new Map([
      ["k1", pick([erlan])],
      ["k2", pick([erlan], { deadlineIso: "2026-12-08T10:00:00+05:00" })],
      ["k3", pick([erlan], { deadlineIso: null })],
    ]);
    expect(sendsOf(lines, picks, common).map((send) => send.deadlineIso)).toEqual([common, "2026-12-08T10:00:00+05:00", null]);
  });

  it("counts a task per person and skips a line with a deadline but nobody", () => {
    const { lines } = board();
    const picks = new Map([
      ["k1", pick([erlan, marat])],
      ["p2", pick([], { deadlineIso: "2026-12-08T10:00:00+05:00" })],
    ]);
    const sends = sendsOf(lines, picks, null);
    expect(sends).toHaveLength(1);
    expect(taskCount(sends)).toBe(2);
  });

  it("a changed send is a new request, the same one is the same", () => {
    const { lines } = board();
    const one = sendsOf(lines, new Map([["p2", pick([erlan])]]), null)[0];
    const same = sendsOf(lines, new Map([["p2", pick([erlan])]]), null)[0];
    const other = sendsOf(lines, new Map([["p2", pick([erlan], { urgent: true })]]), null)[0];
    expect(sendSignature(one)).toBe(sendSignature(same));
    expect(sendSignature(one)).not.toBe(sendSignature(other));
  });
});

describe("handBody", () => {
  it("makes a task per person in one group, with the deadline, urgency and the sub-points as a list", () => {
    const body = handBody({ id: "p1", text: "Открыть склад\nв Атырау", audio_path: null }, { people: [erlan, marat], deadlineIso: "2026-12-11T18:00:00+05:00", urgent: true, details: ["Найти помещение", "Стеллажи\nи полки"] }, "k1");
    expect(body.note_id).toBe("p1");
    expect(body.confirmed_entities.map((entity) => entity.assignee_id)).toEqual(["erlan", "marat"]);
    expect(new Set(body.confirmed_entities.map((entity) => entity.group_id))).toEqual(new Set(["g1"]));
    expect(body.confirmed_entities[0]).toMatchObject({ title: "Открыть склад", deadline_iso: "2026-12-11T18:00:00+05:00", priority: "high", body: "в Атырау\n\n— Найти помещение\n— Стеллажи и полки" });
  });

  it("one person is no group; no details and no words under the heading is no body", () => {
    const body = handBody({ id: "p2", text: "Прайс", audio_path: null }, { people: [erlan] }, "k2");
    expect(body.confirmed_entities[0]).toMatchObject({ group_id: null, body: null, deadline_iso: null, priority: "normal" });
    expect(handDetails("Прайс", ["один"])).toBe("— один");
  });
});

describe("departmentOptions", () => {
  const departments = [
    { id: "d1", name: "Продажи", head_id: "marat", parent_id: null },
    { id: "d2", name: "Бухгалтерия", head_id: null, parent_id: null },
    { id: "d3", name: "Продажи опт", head_id: "aigul", parent_id: "d1" },
  ];
  const people = [
    { ...marat, is_active: true, availability: "active" },
    { id: "aigul", full_name: "Айгуль Нурова", is_active: true, availability: "vacation" },
    { ...erlan, is_active: true, availability: "active" },
  ];

  it("finds a department by its name and names the head who gets the task", () => {
    const [first] = departmentOptions("прод", departments, people);
    expect(first).toMatchObject({ id: "d1", head: { id: "marat" }, why: null, standsFor: null });
  });

  it("a head away is stood in for by the head above; a department without a head cannot be picked", () => {
    const options = departmentOptions("отдел", departments, people);
    expect(options.map((option) => option.id)).toEqual(["d2", "d1", "d3"]);
    expect(options[0]).toMatchObject({ head: null, why: "нет руководителя" });
    expect(options[2]).toMatchObject({ head: { id: "marat" }, standsFor: "за Айгуль: в отпуске" });
  });

  it("a department headed by the one who gives the task says so", () => {
    const own = [{ id: "d9", name: "Руководство", head_id: "boss", parent_id: null }];
    expect(departmentOptions("руков", own, people, 4, "boss")[0]).toMatchObject({ head: null, why: "руководитель — вы" });
    expect(departmentOptions("руков", own, people)[0]).toMatchObject({ head: null, why: "нет руководителя" });
  });

  it("«отдел» alone lists every department, a name stops at the limit", () => {
    const many = ["Бухгалтерия", "Закупки", "Кадры", "Логистика", "Продажи", "Продажи опт", "Склад"].map((name, index) => ({ id: `m${index}`, name, head_id: "marat", parent_id: null }));
    expect(departmentOptions("отдел", many, people)).toHaveLength(7);
    expect(departmentOptions("прод", many, people, 1)).toHaveLength(1);
  });

  it("is silent under two letters and for a person's name", () => {
    expect(departmentOptions("п", departments, people)).toEqual([]);
    expect(departmentOptions("Ерлан", departments, people)).toEqual([]);
  });

  it("labels a department's addressee by the department", () => {
    expect(addresseeLabel({ ...marat, via: { id: "d1", name: "Продажи" } })).toBe("Продажи · Марат");
    expect(addresseeLabel(erlan)).toBe("Ерлан");
  });
});

describe("branchProgress", () => {
  const tasks: Record<string, { id: string; status: string }[]> = { k1: [{ id: "t1", status: "done" }], k2: [{ id: "t2", status: "accepted" }] };
  const tasksOf = (row: Note) => tasks[row.id] ?? [];

  it("counts the sub-points done among those handed out as their own tasks", () => {
    const kids = [note("k1", "А", { converted_task_id: "t1" }), note("k2", "Б", { converted_task_id: "t2" }), note("k3", "В")];
    expect(branchProgress(kids, tasksOf, null)).toEqual({ done: 1, total: 3 });
  });

  it("a line for two people is done when both are", () => {
    const kids = [note("k1", "А", { converted_task_id: "t1" })];
    const both = () => [
      { id: "t1", status: "done" },
      { id: "t1b", status: "sent" },
    ];
    expect(branchProgress(kids, both, null)).toEqual({ done: 0, total: 1 });
  });

  it("a sub-point inside the point's task is done when that task is", () => {
    const kids = [note("k1", "А", { converted_task_id: "tp" }), note("k2", "Б", { converted_task_id: "tp" }), note("k3", "В", { converted_task_id: "t1" })];
    const of = (row: Note) => (row.id === "k3" ? [{ id: "t1", status: "done" }] : [{ id: "tp", status: "done" }]);
    expect(branchProgress(kids, of, "tp", false)).toEqual({ done: 1, total: 3 });
    expect(branchProgress(kids, of, "tp", true)).toEqual({ done: 3, total: 3 });
  });

  it("says nothing when nothing was handed out, or everything went inside the point's own task", () => {
    expect(branchProgress([note("k1", "А")], tasksOf, null)).toBeNull();
    expect(branchProgress([note("k1", "А", { converted_task_id: "tp" })], () => [{ id: "tp", status: "sent" }], "tp")).toBeNull();
  });
});
