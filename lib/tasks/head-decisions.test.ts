import { describe, expect, it } from "vitest";

import { asksOf, DECISION_STATUSES, decisionDepartments, headAskCount, type HeadAsk } from "./head-decisions";

const sales = "d0000000-0000-0000-0000-000000000001";
const north = "d0000000-0000-0000-0000-000000000002";

describe("a head's decisions on the app icon (D-224)", () => {
  it("waits on work handed in and refusals, nothing else", () => {
    expect([...DECISION_STATUSES]).toEqual(["pending_review", "declined"]);
  });

  it("counts in the departments the head runs, each once", () => {
    expect(decisionDepartments([sales, north, sales])).toEqual([sales, north]);
  });

  it("a head of no department has nothing to decide", () => {
    expect(decisionDepartments([])).toEqual([]);
    expect(decisionDepartments(null)).toEqual([]);
    expect(decisionDepartments(undefined)).toEqual([]);
  });

  it("takes ids only from the answer", () => {
    expect(decisionDepartments([sales, null, 7, "", { id: north }])).toEqual([sales]);
  });
});

describe("what a thread asks of the head", () => {
  it("an open question with words, a request for time not answered yet", () => {
    expect(asksOf([{ meta: { is_question: true }, content: "Какой адрес?" }])).toEqual({ question: "Какой адрес?", time_request: null });
    expect(asksOf([{ meta: { time_request: true, proposed_deadline: "2026-12-02T10:00:00Z" }, content: null }])).toEqual({ question: null, time_request: true });
  });

  it("answered or empty — asks nothing", () => {
    expect(asksOf([{ meta: { is_question: true, answered_at: "2026-11-30T10:00:00Z" }, content: "?" }])).toEqual({ question: null, time_request: null });
    expect(asksOf([{ meta: { is_question: true }, content: "  " }])).toEqual({ question: null, time_request: null });
    expect(asksOf([{ meta: { time_request: true, proposed_deadline: "x", answered_at: "y" }, content: null }])).toEqual({ question: null, time_request: null });
    expect(asksOf(null)).toEqual({ question: null, time_request: null });
  });
});

describe("a head's number on the icon and the tab (D-224)", () => {
  // «Продажи» (Марат) › «Опт» (Дина)
  const tree = {
    departments: [
      { id: sales, head_id: "marat", parent_id: null },
      { id: north, head_id: "dina", parent_id: sales },
    ],
    people: [
      { id: "marat", is_active: true },
      { id: "dina", is_active: true },
    ],
  };
  const ask = (id: string, department_id: string, change: Partial<HeadAsk> = {}): HeadAsk => ({
    id,
    department_id,
    author_id: "marat",
    assignee_id: "erlan",
    status: "pending_review",
    question: null,
    time_request: null,
    ...change,
  });
  const rows = [
    ask("review", sales),
    ask("refused", sales, { status: "declined" }),
    ask("question", sales, { status: "accepted", question: "?" }),
    ask("time", sales, { status: "sent", time_request: true }),
    ask("work", sales, { status: "accepted" }),
    ask("group", north, { assignee_id: "aigul" }),
    ask("group-head", north, { assignee_id: "dina" }),
  ];

  it("the head counts what he is the nearest head of: hand-ins, refusals, questions, requests for time", () => {
    expect(headAskCount(rows, "marat", [sales, north], tree)).toBe(5);
  });

  it("the group's head counts the group's own work", () => {
    expect(headAskCount(rows, "dina", [north], tree)).toBe(1);
  });

  it("no structure read: the wider rule of who runs it", () => {
    expect(headAskCount(rows, "marat", [sales, north], null)).toBe(6);
  });
});
