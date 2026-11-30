import { describe, expect, it } from "vitest";

import { branchTodayWords, readsTeamReports, reminderWho, reportsHand } from "./hand";

describe("who reads the team's reports, and with which hand (Q6b)", () => {
  it("the director reads the team and has every move", () => {
    expect(reportsHand("director")).toEqual({ scope: "team", review: true, settle: true, remind: true, settings: true });
  });

  it("a head reads his branch and reminds; the marks, the excuse and the settings stay the director's", () => {
    expect(reportsHand("manager")).toEqual({ scope: "branch", review: false, settle: false, remind: true, settings: false });
  });

  it("everybody else reads only their own reports", () => {
    for (const role of ["employee", "secretary", "shopkeeper", "tv", null, undefined] as const) {
      expect(reportsHand(role)).toBeNull();
      expect(readsTeamReports(role)).toBe(false);
    }
    expect(readsTeamReports("director")).toBe(true);
    expect(readsTeamReports("manager")).toBe(true);
  });
});

describe("the head's way into his branch's reports says today's count (Q6b)", () => {
  const totals = (submitted: number, pending: number, missed = 0, excused = 0) => ({ submitted, pending, missed, excused });

  it("says how many of those who owed today's report handed it in", () => {
    expect(branchTodayWords({ workday: true, totals: totals(6, 2) })).toBe("сдали 6 из 8");
    expect(branchTodayWords({ workday: true, totals: totals(0, 1) })).toBe("сдали 0 из 1");
    expect(branchTodayWords({ workday: true, totals: totals(3, 0, 1, 1) })).toBe("сдали 3 из 5");
  });

  it("says a day off as such, and nothing when nobody owed a report or the day is not read", () => {
    expect(branchTodayWords({ workday: false, totals: totals(0, 0) })).toBe("сегодня выходной");
    expect(branchTodayWords({ workday: false, totals: totals(2, 0) })).toBe("сдали 2 · выходной");
    expect(branchTodayWords({ workday: true, totals: totals(0, 0) })).toBeNull();
    expect(branchTodayWords(undefined)).toBeNull();
  });
});

describe("who reminded, as the reader says it (principle 8)", () => {
  const director = { role: "director" as const, userId: "boss" };
  const marat = { role: "manager" as const, userId: "marat" };

  it("the evening sweep is «авто» for everybody", () => {
    expect(reminderWho({ by: "auto" }, director)).toBe("авто");
    expect(reminderWho({ by: "auto", by_id: null }, marat)).toBe("авто");
  });

  it("the director reads a director's reminder as before, a head names the director", () => {
    expect(reminderWho({ by: "director", by_id: "boss" }, director)).toBe("напомнил");
    expect(reminderWho({ by: "director" }, marat)).toBe("директор напомнил");
  });

  it("a head's own reminder is «напомнил» to him, «руководитель напомнил» to anybody else", () => {
    expect(reminderWho({ by: "manager", by_id: "marat" }, marat)).toBe("напомнил");
    expect(reminderWho({ by: "manager", by_id: "marat" }, director)).toBe("руководитель напомнил");
    expect(reminderWho({ by: "manager", by_id: "madi" }, marat)).toBe("руководитель напомнил");
    expect(reminderWho({ by: "manager" }, marat)).toBe("руководитель напомнил");
  });

  it("names the head who reminded when the reader knows his name", () => {
    const nameOf = (id: string) => (id === "marat" ? "Марат" : null);
    expect(reminderWho({ by: "manager", by_id: "marat" }, { ...director, nameOf })).toBe("Марат напомнил");
    // not in the roster the reader holds: the role
    expect(reminderWho({ by: "manager", by_id: "madi" }, { ...director, nameOf })).toBe("руководитель напомнил");
    // his own is still «напомнил»
    expect(reminderWho({ by: "manager", by_id: "marat" }, { ...marat, nameOf })).toBe("напомнил");
  });
});
