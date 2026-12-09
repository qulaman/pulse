import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/supabase/types";

import { cleanForDb, logStt, writeAiLog, type AiLogRow } from "./log";

const NUL = "\u0000";
const HIGH = "\uD83D"; // the first half of 😀 alone
const LOW = "\uDE00"; // the second half alone

/** What Postgres would refuse anywhere in the value: a NUL or a lone half of a pair. */
function refusedByPostgres(value: unknown): boolean {
  return /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(collect(value));
}
function collect(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(collect).join(" ");
  if (value && typeof value === "object") return Object.entries(value).map(([key, item]) => `${key} ${collect(item)}`).join(" ");
  return "";
}

function fakeService(answer: { error: { code?: string; message: string } | null } = { error: null }) {
  const inserted: unknown[] = [];
  const insert = vi.fn(async (row: unknown) => {
    inserted.push(row);
    return answer;
  });
  return { inserted, service: { from: vi.fn(() => ({ insert })) } as unknown as SupabaseClient<Database> };
}

describe("cleanForDb — nothing Postgres refuses reaches ai_logs (D-266)", () => {
  it("drops the NUL and a lone half of a pair, keeps a whole pair", () => {
    expect(cleanForDb(`Ерлан${NUL}, отчёт`)).toBe("Ерлан, отчёт");
    expect(cleanForDb(`а${HIGH}б`)).toBe("аб");
    expect(cleanForDb(`а${LOW}б`)).toBe("аб");
    expect(cleanForDb(`${LOW}${HIGH}`)).toBe("");
    expect(cleanForDb("к пятнице 😀")).toBe("к пятнице 😀");
  });

  it("goes down raw_response, arrays and keys; leaves numbers, booleans and null alone", () => {
    const row = {
      transcript: `x${NUL}`,
      raw_response: { reason: `a${HIGH}`, calls: [{ model: `m${NUL}`, ms: 12 }], [`k${NUL}`]: true, none: null },
    };
    const clean = cleanForDb(row);
    expect(clean).toEqual({ transcript: "x", raw_response: { reason: "a", calls: [{ model: "m", ms: 12 }], k: true, none: null } });
    expect(refusedByPostgres(clean)).toBe(false);
    // the caller's object is not changed
    expect(row.transcript).toBe(`x${NUL}`);
  });
});

describe("writeAiLog — the one place a log row is written", () => {
  afterEach(() => vi.restoreAllMocks());

  const row: AiLogRow = {
    company_id: "c",
    user_id: "u",
    kind: "parse",
    client_request_id: "k",
    provider: "deepseek",
    model: "m",
    status: "error:parse_failed",
    transcript: `Ерлан${NUL}${HIGH}`,
    raw_response: { failure: "parse_failed", http_status: 400, reason: `bad${NUL}`, called: true },
  };

  it("writes the row cleaned", async () => {
    const { inserted, service } = fakeService();
    expect(await writeAiLog(service, row)).toBe(true);
    expect(inserted).toHaveLength(1);
    expect(refusedByPostgres(inserted[0])).toBe(false);
    expect(inserted[0]).toMatchObject({ transcript: "Ерлан", raw_response: { reason: "bad", called: true } });
  });

  it("a failed write is said in the server log with its reason, never the phrase, and does not throw", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { service } = fakeService({ error: { code: "22P05", message: "unsupported Unicode escape sequence" } });
    expect(await writeAiLog(service, row)).toBe(false);
    expect(said).toHaveBeenCalledWith("ai_logs write failed:", "parse", "error:parse_failed", "22P05", "unsupported Unicode escape sequence");
    expect(JSON.stringify(said.mock.calls)).not.toContain("Ерлан");
  });

  it("recognitions go through it too", async () => {
    const { inserted, service } = fakeService();
    await logStt(service, { company_id: "c", user_id: "u", client_request_id: "k" }, { provider: "openai-4o", status: "ok", ms: 5, transcript: `да${NUL}` });
    expect(inserted[0]).toMatchObject({ kind: "stt", transcript: "да", stt_ms: 5, latency_ms: 5 });
  });
});
