import { describe, expect, it } from "vitest";

import type { Department } from "./org";
import { alarmLoad, byUrgency, foldLoads, handedElsewhere, inHand, loadColor, ownRule, type Load, type WorkRow } from "./loads";

const NOW = Date.parse("2026-11-24T05:00:00Z");
const load = (patch: Partial<Load> = {}): Load => ({ active: 1, overdue: 0, review: 0, nearest: null, waiting: 0, ...patch });

describe("loadColor", () => {
  it("work somebody took is green; given and not accepted is not (never green for undone)", () => {
    expect(loadColor(load(), true, NOW)).toBe("green");
    expect(loadColor(load({ waiting: 1 }), true, NOW)).toBe("gray");
    expect(loadColor(load({ active: 2, waiting: 1 }), true, NOW)).toBe("green");
  });

  it("late and close deadlines speak whatever was accepted; away or empty is grey", () => {
    expect(loadColor(load({ waiting: 1, overdue: 1 }), true, NOW)).toBe("red");
    expect(loadColor(load({ waiting: 1, nearest: "2026-11-24T10:00:00Z" }), true, NOW)).toBe("yellow");
    expect(loadColor(load(), false, NOW)).toBe("gray");
    expect(loadColor(undefined, true, NOW)).toBe("gray");
    expect(loadColor(load({ active: 0 }), true, NOW)).toBe("gray");
  });
});

const AT = "2026-11-01T00:00:00Z";
const dep = (id: string, head: string | null, parent: string | null = null): Department => ({ id, company_id: "c", name: id, head_id: head, parent_id: parent, created_at: AT, updated_at: AT });
// «Продажи» headed by Марат, «Опт» under it headed by Мади, «Склад» with nobody at its head
const DEPARTMENTS = [dep("sales", "marat"), dep("whole", "madi", "sales"), dep("store", null)];

let n = 0;
const row = (patch: Partial<WorkRow>): WorkRow => ({
  id: `t${++n}`,
  title: "Задача",
  assignee_id: "aigul",
  author_id: "director",
  department_id: null,
  delegated_from: null,
  deadline: null,
  status: "accepted",
  created_at: AT,
  ...patch,
});
const LATE = "2026-11-23T05:00:00Z";
const SOON = "2026-11-24T08:00:00Z";

describe("foldLoads and the viewer's own share (R17)", () => {
  const rows = [
    row({ status: "accepted", deadline: LATE, department_id: "sales", author_id: "marat" }), // late, the department's
    row({ status: "pending_review", department_id: "sales", author_id: "marat" }), // handed in to Марат
    row({ status: "sent" }), // the director's, not taken
    row({ status: "accepted", deadline: SOON }), // the director's, close
    row({ assignee_id: "dana", status: "accepted", deadline: LATE, department_id: "whole", author_id: "madi" }),
    row({ assignee_id: "marat", status: "accepted", deadline: LATE }), // the director's to the head himself
  ];
  const director = ownRule({ userId: "director", role: "director" }, DEPARTMENTS);
  const marat = ownRule({ userId: "marat", role: "manager" }, DEPARTMENTS);
  const madi = ownRule({ userId: "madi", role: "manager" }, DEPARTMENTS);

  it("the fields keep counting all the work, whoever gave it", () => {
    const loads = foldLoads(rows, director, NOW);
    expect(loads.aigul).toMatchObject({ active: 4, overdue: 1, review: 1, waiting: 1, nearest: LATE });
  });

  it("the director owns his lane only: a department's late and handed-in work is not his alarm", () => {
    const loads = foldLoads(rows, director, NOW);
    expect(loads.aigul.own).toEqual({ active: 2, overdue: 0, review: 0, waiting: 1, nearest: SOON });
    expect(loads.dana.own).toEqual({ active: 0, overdue: 0, review: 0, waiting: 0, nearest: null });
    expect(loads.marat.own?.overdue).toBe(1);
  });

  it("a head owns the department tasks of his tree he runs — never the director's, never his own work", () => {
    const loads = foldLoads(rows, marat, NOW);
    expect(loads.aigul.own).toMatchObject({ active: 2, overdue: 1, review: 1, waiting: 0 });
    expect(loads.dana.own?.overdue).toBe(1);
    expect(loads.marat.own?.active).toBe(0);
    // the head of a group does not run the department above
    expect(foldLoads(rows, madi, NOW).aigul.own?.active).toBe(0);
    expect(foldLoads(rows, madi, NOW).dana.own?.overdue).toBe(1);
  });

  it("with the tree read, a head owns what he is the nearest head of (R14): a group's own head's work is not his alarm, a vacant group's is", () => {
    const withRetail = [...DEPARTMENTS, dep("retail", null, "sales")];
    const tree = { departments: withRetail };
    const nearest = ownRule({ userId: "marat", role: "manager" }, withRetail, tree);
    const rowsWithRetail = [...rows, row({ assignee_id: "stas", status: "accepted", deadline: LATE, department_id: "retail", author_id: "marat" })];
    const loads = foldLoads(rowsWithRetail, nearest, NOW);
    // «Опт» has Мади at its head: Дана's late task is Мади's, not Марат's
    expect(loads.dana.own?.overdue).toBe(0);
    expect(foldLoads(rowsWithRetail, ownRule({ userId: "madi", role: "manager" }, withRetail, tree), NOW).dana.own?.overdue).toBe(1);
    // «Розница» has nobody: it answers to Марат
    expect(loads.stas.own?.overdue).toBe(1);
    // his own department stays his
    expect(loads.aigul.own).toMatchObject({ overdue: 1, review: 1 });
    // the tree not read yet: the wider rule, so nothing blinks
    expect(foldLoads(rowsWithRetail, ownRule({ userId: "marat", role: "manager" }, withRetail), NOW).dana.own?.overdue).toBe(1);
  });

  it("a department's work handed in where nobody heads the branch waits for the director as his own (D-224)", () => {
    const vacant = [row({ assignee_id: "erlan", status: "pending_review", department_id: "store", author_id: "director" })];
    expect(foldLoads(vacant, director, NOW).erlan.own?.review).toBe(1);
  });

  it("before the departments are read the director owns his lane only: no department's work flashes amber", () => {
    const cold = ownRule({ userId: "director", role: "director" }, undefined);
    const handedIn = [row({ status: "pending_review", department_id: "sales", author_id: "marat" }), row({ status: "pending_review", department_id: "store" })];
    expect(foldLoads(handedIn, cold, NOW).aigul.own?.review).toBe(0);
    expect(foldLoads([row({ status: "pending_review" })], cold, NOW).aigul.own?.review).toBe(1);
  });

  it("anybody else owns nothing; a head who heads no department owns nothing", () => {
    expect(foldLoads(rows, ownRule({ userId: "s", role: "secretary" }, DEPARTMENTS), NOW).aigul.own?.active).toBe(0);
    expect(foldLoads(rows, ownRule({ userId: "x", role: "manager" }, DEPARTMENTS), NOW).aigul.own?.active).toBe(0);
    expect(foldLoads(rows, ownRule(null, DEPARTMENTS), NOW).aigul.own?.active).toBe(0);
  });
});

describe("alarmLoad", () => {
  it("keeps how much there is and takes the alarm from the viewer's own", () => {
    const seen = alarmLoad({ active: 4, overdue: 1, review: 1, waiting: 1, nearest: LATE, own: { active: 2, overdue: 0, review: 0, waiting: 1, nearest: SOON } });
    expect(seen).toMatchObject({ active: 4, waiting: 1, overdue: 0, review: 0, nearest: SOON });
    // work there, none of it the viewer's to chase: green, not red
    expect(loadColor(alarmLoad({ active: 1, overdue: 1, review: 0, waiting: 0, nearest: LATE, own: { active: 0, overdue: 0, review: 0, waiting: 0, nearest: null } }), true, NOW)).toBe("green");
  });

  it("«в работе» is all the work less all that is handed in; the viewer's own handed-in is only the amber", () => {
    // Айгуль: three tasks of her department, two handed in to its head — the director's view
    const seen = alarmLoad({ active: 3, overdue: 0, review: 2, waiting: 0, nearest: null, own: { active: 0, overdue: 0, review: 0, waiting: 0, nearest: null } });
    expect(seen.review).toBe(0);
    expect(inHand(seen)).toBe(1);
    expect(handedElsewhere(seen)).toBe(2);
    // his own handed in: amber, and still not in hand
    const mine = alarmLoad({ active: 3, overdue: 0, review: 2, waiting: 0, nearest: null, own: { active: 1, overdue: 0, review: 1, waiting: 0, nearest: null } });
    expect([mine.review, inHand(mine), handedElsewhere(mine)]).toEqual([1, 1, 1]);
    // a plain load reads as before
    expect(inHand(load({ active: 3, review: 1 }))).toBe(2);
    expect(handedElsewhere(load({ active: 3, review: 1 }))).toBe(0);
    expect(inHand(undefined)).toBe(0);
  });

  it("a load made by hand (no own share) reads as before", () => {
    const plain = load({ overdue: 1 });
    expect(alarmLoad(plain)).toBe(plain);
    expect(alarmLoad(undefined)).toBeUndefined();
  });
});

describe("byUrgency", () => {
  it("late first, then the nearest deadline, the undated last", () => {
    const now = new Date(NOW);
    const undated = row({ id: "u", deadline: null });
    const late = row({ id: "l", deadline: LATE });
    const soon = row({ id: "s", deadline: SOON });
    const later = row({ id: "x", deadline: "2026-11-30T00:00:00Z" });
    expect(byUrgency([undated, later, soon, late], now).map((r) => r.id)).toEqual(["l", "s", "x", "u"]);
  });
});
