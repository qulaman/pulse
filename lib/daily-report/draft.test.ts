import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bindDraftReader, clearDraft, DRAFT_KEY, readDraft, writeDraft, type Draft } from "./draft";

/** The phone's localStorage, enough for the draft. */
function stubStorage() {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    },
  });
  return data;
}

const draft = (patch: Partial<Draft> = {}): Draft => ({ date: "2026-10-28", summary: "Склад, приёмка", ...patch });

let data: Map<string, string>;
beforeEach(() => {
  data = stubStorage();
});
afterEach(() => vi.unstubAllGlobals());

describe("the daily report draft (tasks/032)", () => {
  it("keeps the form of a day and gives it back for that day only", () => {
    writeDraft(draft());
    expect(readDraft("2026-10-28")).toEqual(draft());
    expect(readDraft("2026-10-29")).toBeNull();
    expect(JSON.parse(data.get(DRAFT_KEY) ?? "null")).toEqual(draft());
  });

  it("null forgets it", () => {
    writeDraft(draft());
    writeDraft(null);
    expect(readDraft("2026-10-28")).toBeNull();
    expect(data.has(DRAFT_KEY)).toBe(false);
  });

  it("a report handed in clears its own day's draft, not another day's", () => {
    writeDraft(draft());
    clearDraft("2026-10-29");
    expect(readDraft("2026-10-28")).toEqual(draft());
    clearDraft("2026-10-28");
    expect(data.has(DRAFT_KEY)).toBe(false);
  });

  it("nothing readable is no draft", () => {
    data.set(DRAFT_KEY, "{not json");
    expect(readDraft("2026-10-28")).toBeNull();
    data.set(DRAFT_KEY, "null");
    expect(readDraft("2026-10-28")).toBeNull();
  });

  it("a draft of an older build keeps its words; its «Пришёл / Ушёл» are not read (D-198)", () => {
    data.set(DRAFT_KEY, JSON.stringify({ date: "2026-10-28", arrived: "08:40", left: "17:15", summary: "Объект" }));
    expect(readDraft("2026-10-28")).toEqual({ date: "2026-10-28", summary: "Объект" });
    data.set(DRAFT_KEY, JSON.stringify({ date: "2026-10-28", arrived: "08:40" }));
    expect(readDraft("2026-10-28")).toEqual({ date: "2026-10-28", summary: "" });
  });

  it("writes the words alone", () => {
    writeDraft({ ...draft(), arrived: "09:00" } as Draft);
    expect(JSON.parse(data.get(DRAFT_KEY) ?? "null")).toEqual(draft());
  });

  it("keeps the day's load beside the words (D-270)", () => {
    writeDraft(draft({ day_load: "hard" }));
    expect(readDraft("2026-10-28")).toEqual(draft({ day_load: "hard" }));
    expect(JSON.parse(data.get(DRAFT_KEY) ?? "null")).toEqual({ date: "2026-10-28", summary: "Склад, приёмка", day_load: "hard" });
  });

  it("a load taken off is said as null — not the same as a draft that says nothing", () => {
    writeDraft(draft({ day_load: null }));
    expect(readDraft("2026-10-28")).toEqual(draft({ day_load: null }));
    writeDraft(draft());
    expect(readDraft("2026-10-28")).not.toHaveProperty("day_load");
  });

  it("a draft of an older build has no load and reads as before; a code this build does not know is not read", () => {
    data.set(DRAFT_KEY, JSON.stringify({ date: "2026-10-28", summary: "Объект" }));
    expect(readDraft("2026-10-28")).toEqual({ date: "2026-10-28", summary: "Объект" });
    data.set(DRAFT_KEY, JSON.stringify({ date: "2026-10-28", summary: "Объект", day_load: "chill" }));
    expect(readDraft("2026-10-28")).toEqual({ date: "2026-10-28", summary: "Объект" });
  });

  describe("one phone, a whole office (D-270)", () => {
    const signed = draft({ summary: "Слова Айгуль", day_load: "rush", user_id: "u-a" });

    it("the author gets the draft back, with the author kept", () => {
      writeDraft(signed);
      expect(readDraft("2026-10-28", "u-a")).toEqual(signed);
    });

    it("another person neither gets it nor leaves it lying: the draft is wiped", () => {
      writeDraft(signed);
      expect(readDraft("2026-10-28", "u-b")).toBeNull();
      expect(data.has(DRAFT_KEY)).toBe(false);
    });

    it("while nobody is known yet, a signed draft is not given — and kept for its author", () => {
      writeDraft(signed);
      expect(readDraft("2026-10-28", null)).toBeNull();
      expect(readDraft("2026-10-28", "u-a")).toEqual(signed);
    });

    it("an unsigned draft (an older build's) reads as before, for whoever is in", () => {
      writeDraft(draft());
      expect(readDraft("2026-10-28", "u-b")).toEqual(draft());
    });

    it("without a reader named, the bound one reads — the way «Сдать» on the home screen calls it", () => {
      writeDraft(signed);
      expect(readDraft("2026-10-28")).toBeNull();
      const unbindA = bindDraftReader("u-a");
      expect(readDraft("2026-10-28")).toEqual(signed);
      // a second row of the same person comes and goes: the first still holds
      const unbindRow = bindDraftReader("u-a");
      unbindRow();
      expect(readDraft("2026-10-28")).toEqual(signed);
      unbindA();
      // the next person on the phone: Айгуль's words are not his to hand in
      const unbindB = bindDraftReader("u-b");
      expect(readDraft("2026-10-28")).toBeNull();
      expect(data.has(DRAFT_KEY)).toBe(false);
      unbindB();
    });

    it("clearDraft after a hand-in takes only a draft its reader may read", () => {
      writeDraft(signed);
      clearDraft("2026-10-28", null);
      expect(data.has(DRAFT_KEY)).toBe(true);
      clearDraft("2026-10-28", "u-a");
      expect(data.has(DRAFT_KEY)).toBe(false);
    });
  });

  it("a store that refuses (private mode) loses nothing but the draft", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("SecurityError");
        },
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
        removeItem: () => {
          throw new Error("SecurityError");
        },
      },
    });
    expect(() => writeDraft(draft())).not.toThrow();
    expect(readDraft("2026-10-28")).toBeNull();
    expect(() => clearDraft("2026-10-28")).not.toThrow();
  });
});
