import { describe, expect, it } from "vitest";

import { ceilingWords } from "@/lib/tasks/parent-deadline";

import { beyondCap, capKeys, deadlineCap, deadlineProblem, grantBlocked, timeWithinCap } from "./deadline-cap";

// Monday 1 Dec 2026, 10:00 in Aqtobe
const NOW = new Date("2026-12-01T05:00:00Z");
const FRIDAY_18 = "2026-12-04T13:00:00Z";

describe("a subtask's deadline is capped by its parent's (D-242)", () => {
  it("a subtask of the director's order: not past his deadline, in the phone's words", () => {
    // the director's order: his lane (`department_id` null)
    const cap = deadlineCap({ delegated_from: "p" }, { deadline: FRIDAY_18, department_id: null }, NOW);
    expect(cap?.latest).toBe(FRIDAY_18);
    expect(cap?.words).toBe(ceilingWords(FRIDAY_18, NOW));
    expect(cap?.words).toMatch(/^Не позже срока директора: /);
    expect(cap?.words).toContain("18:00");
  });

  it("a head's order in a chain says «руководителя»; a parent whose lane is not read — «поручения»", () => {
    expect(deadlineCap({ delegated_from: "p" }, { deadline: FRIDAY_18, department_id: "sales" }, NOW)?.words).toMatch(/^Не позже срока руководителя: /);
    expect(deadlineCap({ delegated_from: "p" }, { deadline: FRIDAY_18 }, NOW)?.words).toMatch(/^Не позже срока поручения: /);
  });

  it("no cap without a parent, without the parent's deadline, or with the parent not read", () => {
    expect(deadlineCap({ delegated_from: null }, { deadline: FRIDAY_18 }, NOW)).toBeNull();
    expect(deadlineCap({}, { deadline: FRIDAY_18 }, NOW)).toBeNull();
    expect(deadlineCap({ delegated_from: "p" }, { deadline: null }, NOW)).toBeNull();
    expect(deadlineCap({ delegated_from: "p" }, undefined, NOW)).toBeNull();
  });

  it("a later deadline, and no deadline at all, are past the cap; the cap itself and earlier are not", () => {
    const cap = deadlineCap({ delegated_from: "p" }, { deadline: FRIDAY_18 }, NOW);
    expect(beyondCap("2026-12-04T13:00:01Z", cap)).toBe(true);
    expect(beyondCap(null, cap)).toBe(true);
    expect(beyondCap(FRIDAY_18, cap)).toBe(false);
    expect(beyondCap("2026-12-03T13:00:00Z", cap)).toBe(false);
    // no cap — anything goes
    expect(beyondCap(null, null)).toBe(false);
    expect(beyondCap("2027-01-01T00:00:00Z", null)).toBe(false);
  });

  it("«Да» to a request for time past the cap is no answer the database takes", () => {
    const cap = deadlineCap({ delegated_from: "p" }, { deadline: FRIDAY_18 }, NOW);
    expect(grantBlocked({ proposed: "2026-12-07T13:00:00Z" }, cap)).toBe(true);
    expect(grantBlocked({ proposed: "2026-12-04T10:00:00Z" }, cap)).toBe(false);
    expect(grantBlocked(null, cap)).toBe(false);
    expect(grantBlocked({ proposed: "2026-12-07T13:00:00Z" }, null)).toBe(false);
  });

  it("gives «Согласовать» up for «Другой срок» first when the request is past the cap", () => {
    expect(capKeys(["grant", "retime", "keep", "reassign"], true)).toEqual(["retime", "keep", "reassign"]);
    expect(capKeys(["grant", "retime", "keep"], false)).toEqual(["grant", "retime", "keep"]);
    // no request to answer — nothing to give up
    expect(capKeys(["extend", "nudge"], true)).toEqual(["extend", "nudge"]);
  });
});

describe("every way of picking a deadline passes one check (D-242)", () => {
  // the order is due Friday 15:00 in Aqtobe
  const FRIDAY_15 = "2026-12-04T10:00:00Z";
  const cap = deadlineCap({ delegated_from: "p" }, { deadline: FRIDAY_15, department_id: null }, NOW);

  it("refuses a moment gone, one past the cap, and the deadline the task already has", () => {
    expect(deadlineProblem("2026-12-01T04:00:00Z", { now: NOW, currentIso: null, cap })).toBe("past");
    // the double click on Friday with the default 18:00 — past the order's 15:00
    expect(deadlineProblem("2026-12-04T13:00:00Z", { now: NOW, currentIso: null, cap })).toBe("late");
    expect(deadlineProblem("2026-12-03T13:00:00Z", { now: NOW, currentIso: "2026-12-03T13:00:00Z", cap })).toBe("same");
    expect(deadlineProblem(FRIDAY_15, { now: NOW, currentIso: null, cap })).toBeNull();
    expect(deadlineProblem("2026-12-09T13:00:00Z", { now: NOW, currentIso: null, cap: null })).toBeNull();
  });

  it("the cap's own day keeps no later hour than the cap's; other days keep theirs", () => {
    expect(timeWithinCap("2026-12-04", "18:00", cap)).toBe("15:00");
    expect(timeWithinCap("2026-12-04", "12:00", cap)).toBe("12:00");
    expect(timeWithinCap("2026-12-03", "18:00", cap)).toBe("18:00");
    expect(timeWithinCap("2026-12-04", "18:00", null)).toBe("18:00");
    expect(timeWithinCap("2026-12-04", null, cap)).toBeNull();
  });
});
