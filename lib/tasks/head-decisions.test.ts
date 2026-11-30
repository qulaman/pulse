import { describe, expect, it } from "vitest";

import { DECISION_STATUSES, decisionDepartments } from "./head-decisions";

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
