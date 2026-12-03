import { describe, expect, it } from "vitest";

import { assignableRoles, canChangeAccess, canDeletePerson, canEditPerson, canHeadEdit, canIssueCode, canResetLogin, headEditable, managerByStructure, mayAskLogin } from "./access";

const director = { id: "d1", role: "director" as const };
const director2 = { id: "d2", role: "director" as const };
const secretary = { id: "s1", role: "secretary" as const };
const marat = { id: "e1", role: "employee" as const };
const kiosk = { id: "tv", role: "tv" as const };

describe("assignableRoles", () => {
  it("lets the director hand out every people role but the head's, the kiosk only at creation", () => {
    expect(assignableRoles("director", "employee")).toEqual(["employee", "secretary", "shopkeeper", "director"]);
    expect(assignableRoles("director", null)).toContain("tv");
  });

  it("never lets the secretary make a director", () => {
    expect(assignableRoles("secretary", "employee")).not.toContain("director");
    expect(assignableRoles("secretary", null)).toEqual(["employee", "secretary", "shopkeeper", "tv"]);
  });

  it("never hands out «Руководитель» — it follows a department (R13); a head keeps it in the list to be shown and taken off", () => {
    expect(assignableRoles("director", null)).not.toContain("manager");
    expect(assignableRoles("secretary", "shopkeeper")).not.toContain("manager");
    expect(assignableRoles("director", "manager")).toEqual(["employee", "manager", "secretary", "shopkeeper", "director"]);
    expect(assignableRoles("secretary", "manager")).toEqual(["employee", "manager", "secretary", "shopkeeper"]);
  });

  it("says «Руководитель» is set in «Структура» only where roles are handed out and it is not on the list", () => {
    expect(managerByStructure("director", assignableRoles("director", "employee"))).toBe(true);
    expect(managerByStructure("secretary", assignableRoles("secretary", null))).toBe(true);
    expect(managerByStructure("director", assignableRoles("director", "manager"))).toBe(false);
    expect(managerByStructure("director", assignableRoles("director", "tv"))).toBe(false);
    expect(managerByStructure("manager", assignableRoles("manager", "employee"))).toBe(false);
  });

  it("keeps a kiosk a kiosk", () => {
    expect(assignableRoles("director", "tv")).toEqual(["tv"]);
  });

  it("gives nothing to anyone else", () => {
    expect(assignableRoles("employee", "employee")).toEqual([]);
    expect(assignableRoles("manager", null)).toEqual([]);
  });
});

describe("mayAskLogin (live pass 2026-12-01)", () => {
  it("the director and the secretary ask about anybody's way in", () => {
    expect(mayAskLogin({ userId: "d1", role: "director" }, "e1", "login")).toBe(true);
    expect(mayAskLogin({ userId: "s1", role: "secretary" }, "e1", "code")).toBe(true);
  });

  it("a head or an employee never asks about somebody else's; about one's own code — yes", () => {
    expect(mayAskLogin({ userId: "m1", role: "manager" }, "e1", "login")).toBe(false);
    expect(mayAskLogin({ userId: "m1", role: "manager" }, "e1", "code")).toBe(false);
    expect(mayAskLogin({ userId: "e1", role: "employee" }, "e1", "code")).toBe(true);
    expect(mayAskLogin({ userId: "e1", role: "employee" }, "e1", "login")).toBe(false);
    expect(mayAskLogin(undefined, "e1", "code")).toBe(false);
  });
});

describe("canEditPerson", () => {
  it("director edits anyone, secretary anyone but a director", () => {
    expect(canEditPerson(director, director2)).toBe(true);
    expect(canEditPerson(secretary, marat)).toBe(true);
    expect(canEditPerson(secretary, kiosk)).toBe(true);
    expect(canEditPerson(secretary, director)).toBe(false);
  });

  it("an employee edits only themself", () => {
    expect(canEditPerson(marat, marat)).toBe(true);
    expect(canEditPerson(marat, secretary)).toBe(false);
  });
});

describe("canChangeAccess", () => {
  it("never on one's own card", () => {
    expect(canChangeAccess(director, director)).toBe(false);
    expect(canChangeAccess(secretary, secretary)).toBe(false);
  });

  it("follows who may edit whom", () => {
    expect(canChangeAccess(director, secretary)).toBe(true);
    expect(canChangeAccess(secretary, marat)).toBe(true);
    expect(canChangeAccess(secretary, director)).toBe(false);
    expect(canChangeAccess(marat, secretary)).toBe(false);
  });
});

describe("canResetLogin", () => {
  it("the director resets anyone but another director", () => {
    expect(canResetLogin(director, marat)).toBe(true);
    expect(canResetLogin(director, director)).toBe(true);
    expect(canResetLogin(director, director2)).toBe(false);
  });

  it("the secretary resets anyone but a director, herself included", () => {
    expect(canResetLogin(secretary, marat)).toBe(true);
    expect(canResetLogin(secretary, secretary)).toBe(true);
    expect(canResetLogin(secretary, director)).toBe(false);
  });

  it("nobody else resets anything", () => {
    expect(canResetLogin(marat, marat)).toBe(false);
  });
});

describe("canIssueCode", () => {
  const head = { id: "m1", role: "manager" as const };

  it("the director hands a code to anybody, another director too — the code only, not his login", () => {
    expect(canIssueCode(director, marat)).toBe(true);
    expect(canIssueCode(director, kiosk)).toBe(true);
    expect(canIssueCode(director, director)).toBe(true);
    expect(canIssueCode(director, director2)).toBe(true);
    expect(canResetLogin(director, director2)).toBe(false);
  });

  it("the secretary — anyone but a director", () => {
    expect(canIssueCode(secretary, marat)).toBe(true);
    expect(canIssueCode(secretary, secretary)).toBe(true);
    expect(canIssueCode(secretary, kiosk)).toBe(true);
    expect(canIssueCode(secretary, director)).toBe(false);
  });

  it("anybody to themselves, nobody else to anyone", () => {
    expect(canIssueCode(marat, marat)).toBe(true);
    expect(canIssueCode(head, head)).toBe(true);
    expect(canIssueCode(marat, secretary)).toBe(false);
    expect(canIssueCode(marat, director)).toBe(false);
    expect(canIssueCode(head, marat)).toBe(false);
    expect(canIssueCode(head, director)).toBe(false);
  });
});

describe("canDeletePerson", () => {
  it("follows the rule of editing, and never takes oneself or a director", () => {
    expect(canDeletePerson(director, marat)).toBe(true);
    expect(canDeletePerson(secretary, marat)).toBe(true);
    expect(canDeletePerson(secretary, kiosk)).toBe(true);
    expect(canDeletePerson(director, director)).toBe(false);
    expect(canDeletePerson(director, director2)).toBe(false);
    expect(canDeletePerson(secretary, secretary)).toBe(false);
    expect(canDeletePerson(secretary, director)).toBe(false);
    expect(canDeletePerson(marat, kiosk)).toBe(false);
  });
});

describe("headEditable", () => {
  const head = { id: "m1", role: "manager" as const };
  const branch = new Set(["e1", "e2", "sec-in", "left"]);
  const mine = { id: "e1", role: "employee" as const, is_active: true };

  it("lets a head change the work fields of his own working person, nothing else", () => {
    expect(headEditable(head, mine, branch)).toEqual(["position", "phone", "photo", "availability", "department"]);
    expect(canHeadEdit(head, { id: "e2", role: "manager" }, branch)).toBe(true);
    // a secretary of his department is his person too
    expect(canHeadEdit(head, { id: "sec-in", role: "secretary" }, branch)).toBe(true);
  });

  it("not a person of a neighbour department, the director, a secretary outside, himself or who left", () => {
    expect(canHeadEdit(head, { id: "x9", role: "employee" }, branch)).toBe(false);
    expect(canHeadEdit(head, director, branch)).toBe(false);
    expect(canHeadEdit(head, secretary, branch)).toBe(false);
    expect(canHeadEdit(head, head, new Set([head.id]))).toBe(false);
    expect(canHeadEdit(head, { id: "left", role: "employee", is_active: false }, branch)).toBe(false);
    expect(canHeadEdit(head, { id: "e1", role: "director" }, branch)).toBe(false);
  });

  it("gives nothing to anyone but a head", () => {
    expect(headEditable(director, mine, branch)).toEqual([]);
    expect(headEditable(secretary, mine, branch)).toEqual([]);
    expect(headEditable(marat, mine, branch)).toEqual([]);
  });

  it("leaves the director's and the secretary's rules as they were", () => {
    expect(canEditPerson(director, mine)).toBe(true);
    expect(canEditPerson(secretary, mine)).toBe(true);
    expect(canEditPerson(head, mine)).toBe(false);
    expect(canChangeAccess(head, mine)).toBe(false);
    expect(canResetLogin(head, mine)).toBe(false);
  });
});
