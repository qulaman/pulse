import { describe, expect, it } from "vitest";

import { boundOwner, ceilingWords, deadlineCeiling, grantLabel, grantNote, handoverAsksDeadline, pastParentWords, sameAsWords, withinCeiling } from "./parent-deadline";

// Monday 2026-11-30, 12:00 Aqtobe; the director's order is due Friday 18:00
const NOW = new Date("2026-11-30T07:00:00Z");
const FRIDAY = "2026-12-04T13:00:00Z";

describe("a subtask is due no later than its order (D-242)", () => {
  it("the bound is the order's deadline, for a subtask only", () => {
    expect(deadlineCeiling({ delegated_from: "p" }, { deadline: FRIDAY })).toBe(FRIDAY);
    expect(deadlineCeiling({ delegated_from: null }, { deadline: FRIDAY })).toBeNull();
    expect(deadlineCeiling({ delegated_from: "p" }, { deadline: null })).toBeNull();
    expect(deadlineCeiling({ delegated_from: "p" }, undefined)).toBeNull();
  });

  it("earlier or the same — yes; later or none under a bound — no; no bound — anything", () => {
    expect(withinCeiling("2026-12-03T13:00:00Z", FRIDAY)).toBe(true);
    expect(withinCeiling(FRIDAY, FRIDAY)).toBe(true);
    expect(withinCeiling("2026-12-07T05:00:00Z", FRIDAY)).toBe(false);
    expect(withinCeiling(null, FRIDAY)).toBe(false);
    expect(withinCeiling(null, null)).toBe(true);
    expect(withinCeiling("2027-01-01T00:00:00Z", null)).toBe(true);
  });

  it("the words: the bound beside the choices, and the refusal", () => {
    expect(ceilingWords(FRIDAY, NOW)).toBe("Не позже срока директора: пт 18:00");
    expect(pastParentWords(FRIDAY, NOW)).toBe("Срок директора — пт 18:00. Позже нельзя: попросите директора перенести срок");
    expect(pastParentWords(null, NOW)).toBe("Срок директора. Позже нельзя: попросите директора перенести срок");
  });
});

describe("«Согласовать» on a subtask's request for time (D-242)", () => {
  const SOONER = "2026-12-03T05:00:00Z";
  const LATER = "2026-12-05T05:00:00Z";

  it("a date within the order's — one press with the date, nothing said beside it", () => {
    expect(grantLabel(SOONER, FRIDAY, NOW)).toBe("Согласовать · до чт 10:00");
    expect(grantNote(SOONER, FRIDAY, NOW)).toBeNull();
    // no bound (not a subtask, or an order with no date)
    expect(grantLabel(LATER, null, NOW)).toBe("Согласовать · до сб 10:00");
  });

  it("past the order's — the key promises no date, the date asked is said beside it", () => {
    expect(grantLabel(LATER, FRIDAY, NOW)).toBe("Согласовать срок…");
    expect(grantNote(LATER, FRIDAY, NOW)).toBe("просит сб 10:00 — позже срока директора");
  });
});

describe("whose the order is says the words (D-242)", () => {
  it("the director's order, a head's order in a chain, an order not on hand", () => {
    expect(boundOwner({ department_id: null })).toBe("director");
    expect(boundOwner({ department_id: "sales" })).toBe("head");
    expect(boundOwner(undefined)).toBe("order");
    expect(boundOwner({})).toBe("order");
  });

  it("the bound, the refusal and the note in each one's words", () => {
    expect(ceilingWords(FRIDAY, NOW, "director")).toBe("Не позже срока директора: пт 18:00");
    expect(ceilingWords(FRIDAY, NOW, "head")).toBe("Не позже срока руководителя: пт 18:00");
    expect(ceilingWords(FRIDAY, NOW, "order")).toBe("Не позже срока поручения: пт 18:00");
    expect(pastParentWords(FRIDAY, NOW, "head")).toBe("Срок руководителя — пт 18:00. Позже нельзя: попросите руководителя перенести срок");
    expect(pastParentWords(FRIDAY, NOW, "order")).toBe("Срок поручения — пт 18:00. Позже нельзя: попросите перенести срок поручения");
    expect(pastParentWords(null, NOW, "order")).toBe("Срок поручения. Позже нельзя: попросите перенести срок поручения");
    expect(grantNote("2026-12-05T05:00:00Z", FRIDAY, NOW, "head")).toBe("просит сб 10:00 — позже срока руководителя");
    expect(grantNote("2026-12-05T05:00:00Z", FRIDAY, NOW, "order")).toBe("просит сб 10:00 — позже срока поручения");
  });
});

describe("handing a subtask to another person (D-128, D-242)", () => {
  const HOUR = 3_600_000;
  const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

  it("a date well ahead: no step, under an order or not", () => {
    expect(handoverAsksDeadline(at(5 * HOUR), FRIDAY, NOW)).toBe(false);
    expect(handoverAsksDeadline(null, FRIDAY, NOW)).toBe(false);
    expect(handoverAsksDeadline(at(5 * HOUR), null, NOW)).toBe(false);
  });

  it("a date behind, the order's ahead: the step, its choice stops at the order's date", () => {
    expect(handoverAsksDeadline(at(-HOUR), FRIDAY, NOW)).toBe(true);
    expect(handoverAsksDeadline(at(-HOUR), null, NOW)).toBe(true);
  });

  it("the order is due itself (both were yesterday 18:00): no date can be chosen — the copy keeps its own", () => {
    expect(handoverAsksDeadline(at(-HOUR), at(-HOUR), NOW)).toBe(false);
    expect(handoverAsksDeadline(at(10 * 60_000), at(10 * 60_000 - 1), NOW)).toBe(true);
    expect(handoverAsksDeadline(at(-2 * HOUR), at(-HOUR), NOW)).toBe(false);
  });

  it("the director moves a subtask past his own order: he is told to move the order first", () => {
    expect(pastParentWords(FRIDAY, NOW, "director", true)).toBe("Срок поручения — пт 18:00. Сначала перенесите срок поручения");
  });

  it("the choice that keeps the order's date names whose it is", () => {
    expect(sameAsWords("director")).toBe("Как у директора");
    expect(sameAsWords("head")).toBe("Как у руководителя");
    expect(sameAsWords("order")).toBe("Как у поручения");
  });
});
