import { describe, expect, it } from "vitest";

import { deadlineAhead, MANUAL_TASK_MAX_PEOPLE, manualTaskPayload, manualTaskResult, ManualTaskSchema } from "./manual-issue";

const KEY = "5b0f3c1e-8a52-4d4e-9b7f-2f9d6a1c0e11";
const AIGUL = "00000000-0000-0000-0000-000000000003"; // a seed id: not RFC 4122
const STAS = "00000000-0000-0000-0000-000000000004";

const valid = { assignee_ids: [AIGUL], title: "Сверить остатки", client_request_id: KEY };

describe("ManualTaskSchema — the head's form as the route takes it (D-227)", () => {
  it("the least: one person, the words, the key", () => {
    const parsed = ManualTaskSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
  });

  it("the words are trimmed; blank words or more than 300 signs are refused", () => {
    expect(ManualTaskSchema.parse({ ...valid, title: "  Сверить остатки  " }).title).toBe("Сверить остатки");
    expect(ManualTaskSchema.safeParse({ ...valid, title: "   " }).success).toBe(false);
    expect(ManualTaskSchema.safeParse({ ...valid, title: "я".repeat(300) }).success).toBe(true);
    expect(ManualTaskSchema.safeParse({ ...valid, title: "я".repeat(301) }).success).toBe(false);
  });

  it("people: 1 to 20, each once, ids only", () => {
    expect(ManualTaskSchema.safeParse({ ...valid, assignee_ids: [] }).success).toBe(false);
    expect(ManualTaskSchema.safeParse({ ...valid, assignee_ids: [AIGUL, AIGUL] }).success).toBe(false);
    expect(ManualTaskSchema.safeParse({ ...valid, assignee_ids: ["Айгуль"] }).success).toBe(false);
    const many = Array.from({ length: MANUAL_TASK_MAX_PEOPLE + 1 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`);
    expect(ManualTaskSchema.safeParse({ ...valid, assignee_ids: many.slice(0, MANUAL_TASK_MAX_PEOPLE) }).success).toBe(true);
    expect(ManualTaskSchema.safeParse({ ...valid, assignee_ids: many }).success).toBe(false);
  });

  it("details up to 2000 signs, a deadline with its offset or null, «срочно» or not", () => {
    expect(ManualTaskSchema.safeParse({ ...valid, body: "д".repeat(2000) }).success).toBe(true);
    expect(ManualTaskSchema.safeParse({ ...valid, body: "д".repeat(2001) }).success).toBe(false);
    expect(ManualTaskSchema.safeParse({ ...valid, deadline_iso: "2026-12-01T18:00:00+05:00" }).success).toBe(true);
    expect(ManualTaskSchema.safeParse({ ...valid, deadline_iso: null }).success).toBe(true);
    expect(ManualTaskSchema.safeParse({ ...valid, deadline_iso: "завтра" }).success).toBe(false);
    expect(ManualTaskSchema.safeParse({ ...valid, priority: "high" }).success).toBe(true);
    expect(ManualTaskSchema.safeParse({ ...valid, priority: "low" }).success).toBe(false);
  });

  it("no key, a stray field — refused", () => {
    expect(ManualTaskSchema.safeParse({ assignee_ids: [AIGUL], title: "x" }).success).toBe(false);
    expect(ManualTaskSchema.safeParse({ ...valid, kind: "announcement" }).success).toBe(false);
  });
});

describe("deadlineAhead", () => {
  const now = Date.parse("2026-11-30T10:00:00Z");
  it("no deadline is no objection", () => {
    expect(deadlineAhead(null, now)).toBe(true);
    expect(deadlineAhead(undefined, now)).toBe(true);
  });
  it("a time behind us or this very moment is refused, a time ahead passes", () => {
    expect(deadlineAhead("2026-11-30T14:59:00+05:00", now)).toBe(false);
    expect(deadlineAhead("2026-11-30T15:00:00+05:00", now)).toBe(false);
    expect(deadlineAhead("2026-11-30T15:01:00+05:00", now)).toBe(true);
  });
});

describe("manualTaskPayload — the batch confirm_voice_batch takes", () => {
  it("one person: one task card, no group, nothing said", () => {
    const payload = manualTaskPayload(ManualTaskSchema.parse({ ...valid, body: "  ", deadline_iso: "2026-12-01T18:00:00+05:00" }));
    expect(payload).toEqual({
      source: "",
      audio_path: "",
      transcript: "",
      force_now: false,
      confirmed_entities: [
        {
          kind: "task",
          assignee_id: AIGUL,
          group_id: null,
          title: "Сверить остатки",
          body: null,
          deadline_iso: "2026-12-01T18:00:00+05:00",
          priority: "normal",
        },
      ],
    });
  });

  it("several people: a card each, one group, the same words (D-02)", () => {
    const payload = manualTaskPayload(
      ManualTaskSchema.parse({ ...valid, assignee_ids: [AIGUL, STAS], body: " Склад на Абая ", priority: "high" }),
    );
    expect(payload.confirmed_entities.map((e) => e.assignee_id)).toEqual([AIGUL, STAS]);
    const groups = new Set(payload.confirmed_entities.map((e) => e.group_id));
    expect(groups.size).toBe(1);
    expect([...groups][0]).toBeTruthy();
    for (const entity of payload.confirmed_entities) {
      expect(entity).toMatchObject({ kind: "task", title: "Сверить остатки", body: "Склад на Абая", deadline_iso: null, priority: "high" });
    }
  });
});

describe("manualTaskResult — what the form gets back", () => {
  it("the task ids and whether they wait for the window; the rest of the batch stays out", () => {
    expect(
      manualTaskResult({ task_ids: ["t1", "t2"], announcement_ids: [], skipped: [], scheduled: true }),
    ).toEqual({ task_ids: ["t1", "t2"], scheduled: true });
    expect(manualTaskResult({})).toEqual({ task_ids: [], scheduled: false });
  });
});
