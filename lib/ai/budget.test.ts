import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/supabase/types";

import { AI_DAILY_CAP, aiBudgetDayStart, aiBudgetLeft, clipTranscript, TRANSCRIPT_MAX } from "./budget";

/** A query builder that records its filters and answers a count. */
function fakeService(answer: { count: number | null; error: { message: string } | null }) {
  const calls: { method: string; args: unknown[] }[] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "gte"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  builder.then = (resolve: (value: unknown) => unknown) => resolve(answer);
  const service = { from: vi.fn(() => builder) } as unknown as SupabaseClient<Database>;
  return { service, calls };
}

describe("aiBudgetDayStart — the day turns at midnight in Aqtobe (UTC+5)", () => {
  it("late evening UTC is already the next Aqtobe day", () => {
    // 19:30 UTC = 00:30 Aqtobe on the 5th
    expect(aiBudgetDayStart(new Date("2026-12-04T19:30:00Z")).toISOString()).toBe("2026-12-04T19:00:00.000Z");
  });

  it("just before the Aqtobe midnight still counts the day that is ending", () => {
    // 18:59:59 UTC = 23:59:59 Aqtobe on the 4th
    expect(aiBudgetDayStart(new Date("2026-12-04T18:59:59Z")).toISOString()).toBe("2026-12-03T19:00:00.000Z");
  });

  it("exactly at the Aqtobe midnight a new day starts", () => {
    expect(aiBudgetDayStart(new Date("2026-12-04T19:00:00Z")).toISOString()).toBe("2026-12-04T19:00:00.000Z");
  });

  it("morning in Aqtobe", () => {
    expect(aiBudgetDayStart(new Date("2026-12-05T03:00:00Z")).toISOString()).toBe("2026-12-04T19:00:00.000Z");
  });
});

describe("clipTranscript — a kept transcript is at most TRANSCRIPT_MAX characters", () => {
  it("leaves a short one as it is", () => {
    expect(clipTranscript("Ерлан, отчёт к пятнице")).toBe("Ерлан, отчёт к пятнице");
    const exact = "а".repeat(TRANSCRIPT_MAX);
    expect(clipTranscript(exact)).toBe(exact);
  });

  it("cuts a long one to the cap", () => {
    expect(clipTranscript("б".repeat(TRANSCRIPT_MAX + 500))).toHaveLength(TRANSCRIPT_MAX);
  });

  it("never leaves half an emoji at the cut", () => {
    const text = `${"в".repeat(TRANSCRIPT_MAX - 1)}😀 и дальше`;
    const clipped = clipTranscript(text);
    expect(clipped).toBe("в".repeat(TRANSCRIPT_MAX - 1));
    expect(() => encodeURIComponent(clipped)).not.toThrow();
  });
});

describe("aiBudgetLeft — the company's rows of the kind since the Aqtobe midnight", () => {
  const NOW = new Date("2026-12-05T04:00:00Z"); // 09:00 Aqtobe

  it("counts the company's own rows of that kind since the day began, without reading them", async () => {
    const { service, calls } = fakeService({ count: 3, error: null });
    expect(await aiBudgetLeft(service, "company-a", "parse", NOW)).toBe(true);
    expect(service.from).toHaveBeenCalledWith("ai_logs");
    expect(calls).toEqual([
      { method: "select", args: ["id", { count: "exact", head: true }] },
      { method: "eq", args: ["company_id", "company-a"] },
      { method: "eq", args: ["kind", "parse"] },
      { method: "gte", args: ["created_at", "2026-12-04T19:00:00.000Z"] },
    ]);
  });

  it("refuses at the cap, lets through one below it", async () => {
    expect(await aiBudgetLeft(fakeService({ count: AI_DAILY_CAP.stt - 1, error: null }).service, "c", "stt", NOW)).toBe(true);
    expect(await aiBudgetLeft(fakeService({ count: AI_DAILY_CAP.stt, error: null }).service, "c", "stt", NOW)).toBe(false);
    expect(await aiBudgetLeft(fakeService({ count: AI_DAILY_CAP.parse + 40, error: null }).service, "c", "parse", NOW)).toBe(false);
  });

  it("a failed count lets the call through", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await aiBudgetLeft(fakeService({ count: null, error: { message: "boom" } }).service, "c", "parse", NOW)).toBe(true);
    quiet.mockRestore();
  });
});
