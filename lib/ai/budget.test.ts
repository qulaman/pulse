import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/supabase/types";

import { AI_DAILY_CAP, AI_DAILY_FAILED_CAP, aiBudgetDayStart, aiBudgetLeft, clipTranscript, TRANSCRIPT_MAX } from "./budget";
import { writeAiLog } from "./log";
import { parseRefusal, sttRefusal } from "./refusal";
import { ParseError } from "./errors";
import { SttError } from "./stt";

type Row = { company_id: string; kind: string; status: string; created_at: string; raw_response: Record<string, unknown> | null };

/** PostgREST's `like` with `*` as the wildcard, the way the or-filter writes it. */
function like(value: string, pattern: string): boolean {
  const rx = new RegExp(`^${pattern.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
  return rx.test(value);
}

function read(row: Row, column: string): unknown {
  const [field, key] = column.split("->>");
  const value = (row as unknown as Record<string, unknown>)[field!];
  if (key === undefined) return value;
  const inner = value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
  return inner === undefined || inner === null ? null : String(inner);
}

/** Whether Postgres would refuse the value: a NUL or a lone half of a pair in any string or key of it. */
function refusedByPostgres(value: unknown): boolean {
  if (typeof value === "string") return /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value);
  if (Array.isArray(value)) return value.some(refusedByPostgres);
  if (value && typeof value === "object") return Object.entries(value).some(([key, item]) => refusedByPostgres(key) || refusedByPostgres(item));
  return false;
}

/**
 * The `ai_logs` table in memory, answering the count queries of aiBudgetLeft by the very filters
 * they send — eq, neq, gte and the or-string of `column.op.value` pairs — so a changed filter is
 * caught here, not on the director's day. `queries` keeps each query's filters.
 */
function memoryLog(rows: Row[] = [], failNext = false) {
  const queries: string[][] = [];
  const from = vi.fn(() => {
    const tests: ((row: Row) => boolean)[] = [];
    const said: string[] = [];
    const builder: Record<string, unknown> = {
      // a write lands as Postgres would take it: a NUL or a lone half of a pair anywhere fails the row
      insert: async (value: Row) => {
        if (refusedByPostgres(value)) return { error: { code: "22P05", message: "unsupported Unicode escape sequence" } };
        rows.push({ ...value, created_at: TODAY });
        return { error: null };
      },
      select: () => builder,
      eq: (column: string, value: unknown) => (said.push(`eq ${column} ${value}`), tests.push((row) => read(row, column) === value), builder),
      neq: (column: string, value: unknown) => (said.push(`neq ${column} ${value}`), tests.push((row) => read(row, column) !== null && read(row, column) !== value), builder),
      gte: (column: string, value: string) => (said.push(`gte ${column}`), tests.push((row) => String(read(row, column)) >= value), builder),
      or: (filter: string) => {
        said.push(`or ${filter}`);
        const parts = filter.split(",").map((part) => {
          const [column, op, ...rest] = part.split(".");
          return { column: column!, op: op!, value: rest.join(".") };
        });
        tests.push((row) => parts.some(({ column, op, value }) => (op === "eq" ? read(row, column) === value : like(String(read(row, column)), value))));
        return builder;
      },
      then: (resolve: (value: unknown) => unknown) => {
        queries.push(said);
        if (failNext) return resolve({ count: null, error: { message: "boom" } });
        return resolve({ count: rows.filter((row) => tests.every((test) => test(row))).length, error: null });
      },
    };
    return builder;
  });
  return { rows, queries, service: { from } as unknown as SupabaseClient<Database> };
}

const NOW = new Date("2026-12-05T04:00:00Z"); // 09:00 Aqtobe
const TODAY = "2026-12-05T03:00:00.000Z";
const YESTERDAY = "2026-12-04T10:00:00.000Z";

function row(kind: "stt" | "parse", status: string, raw: Record<string, unknown> | null = null, company = "c", at = TODAY): Row {
  return { company_id: company, kind, status, created_at: at, raw_response: raw };
}

function many(count: number, make: () => Row): Row[] {
  return Array.from({ length: count }, make);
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

describe("aiBudgetLeft — the calls that worked (D-266)", () => {
  it("counts the company's own rows of the kind since the Aqtobe midnight", async () => {
    const log = memoryLog([
      ...many(AI_DAILY_CAP.parse - 1, () => row("parse", "ok")),
      row("parse", "ok", null, "other-company"),
      row("parse", "ok", null, "c", YESTERDAY),
      row("stt", "ok"),
    ]);
    expect(await aiBudgetLeft(log.service, "c", "parse", NOW)).toBe(true);
    log.rows.push(row("parse", "ok"));
    expect(await aiBudgetLeft(log.service, "c", "parse", NOW)).toBe(false);
    expect(log.service.from).toHaveBeenCalledWith("ai_logs");
  });

  it("recognitions: ok and the guard's rows after a call count, the silent microphone does not", async () => {
    const half = AI_DAILY_CAP.stt / 2;
    const log = memoryLog([
      ...many(half, () => row("stt", "ok")),
      ...many(half - 1, () => row("stt", "error:stt_guard:too_short")),
      ...many(50, () => row("stt", "error:stt_guard:silent")),
    ]);
    expect(await aiBudgetLeft(log.service, "c", "stt", NOW)).toBe(true);
    log.rows.push(row("stt", "error:stt_guard:prompt_echo"));
    expect(await aiBudgetLeft(log.service, "c", "stt", NOW)).toBe(false);
  });

  it("a failed count lets the call through", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await aiBudgetLeft(memoryLog([], true).service, "c", "parse", NOW)).toBe(true);
    quiet.mockRestore();
  });
});

describe("aiBudgetLeft — the calls that failed after they went out: a ceiling of their own (D-266)", () => {
  const sttDown = () => sttRefusal(new SttError("stt_failed", "все попытки", { cause: new SttError("stt_http", "HTTP 503", { status: 503 }) }));
  const modelRefused = () => parseRefusal(new ParseError("parse_refused", "m: модель отказалась"));

  it("failures do not spend the day of the calls that work", async () => {
    const log = memoryLog(many(AI_DAILY_FAILED_CAP.parse - 1, () => row("parse", "error:parse_refused", modelRefused())));
    expect(await aiBudgetLeft(log.service, "c", "parse", NOW)).toBe(true);
    // and the calls that worked do not spend the failures' ceiling
    log.rows.push(...many(AI_DAILY_CAP.parse - 1, () => row("parse", "ok")));
    expect(await aiBudgetLeft(log.service, "c", "parse", NOW)).toBe(true);
  });

  it("the 300th failure closes the day for that kind only", async () => {
    const log = memoryLog(many(AI_DAILY_FAILED_CAP.stt, () => row("stt", "error:stt_failed", sttDown())));
    expect(await aiBudgetLeft(log.service, "c", "stt", NOW)).toBe(false);
    expect(await aiBudgetLeft(log.service, "c", "parse", NOW)).toBe(true);
  });

  it("our own stop before a call is not counted: a missing key, a stray error", async () => {
    const noKey = parseRefusal(new ParseError("parse_failed", "m: DEEPSEEK_API_KEY не задан", { cause: Object.assign(new Error("no key"), { reason: "no_api_key" }) }));
    expect(noKey.called).toBe(false);
    expect(parseRefusal(new Error("The ANTHROPIC_API_KEY environment variable is missing")).called).toBe(false);
    const log = memoryLog(many(AI_DAILY_FAILED_CAP.parse + 10, () => row("parse", "error:parse_failed", noKey)));
    expect(await aiBudgetLeft(log.service, "c", "parse", NOW)).toBe(true);
  });

  it("rows written before the ceiling existed (no `called`) are not counted", async () => {
    const log = memoryLog(many(AI_DAILY_FAILED_CAP.parse + 5, () => row("parse", "error:parse_failed")));
    expect(await aiBudgetLeft(log.service, "c", "parse", NOW)).toBe(true);
  });

  it("a client looping on a phrase that never goes through stops at the ceiling, with no call after it", async () => {
    for (const kind of ["parse", "stt"] as const) {
      const log = memoryLog();
      let calls = 0;
      // the loop: ask the budget, call the provider, the call fails and is logged — as the routes do
      for (let attempt = 0; attempt < 5_000; attempt += 1) {
        if (!(await aiBudgetLeft(log.service, "c", kind, NOW))) break;
        calls += 1;
        const refusal = kind === "parse" ? parseRefusal(new ParseError("parse_failed", "m: ответ не прошёл схему")) : sttDown();
        log.rows.push(row(kind, `error:${refusal.failure}`, refusal));
      }
      expect(calls, kind).toBe(AI_DAILY_FAILED_CAP[kind]);
      expect(await aiBudgetLeft(log.service, "c", kind, NOW), kind).toBe(false);
    }
  });

  it("a phrase Postgres would refuse still lands in the log, and the ceiling sees every such call", async () => {
    const phrase = "Ерлан\u0000, отчёт \uD83D к пятнице";
    const log = memoryLog();
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // written as it came, the row is refused and the call is in no count — the hole being closed
    expect(await log.service.from("ai_logs").insert({ company_id: "c", kind: "parse", status: "error:parse_failed", transcript: phrase } as never)).toMatchObject({
      error: { code: "22P05" },
    });
    expect(log.rows).toHaveLength(0);
    quiet.mockRestore();

    let calls = 0;
    for (let attempt = 0; attempt < 5_000; attempt += 1) {
      if (!(await aiBudgetLeft(log.service, "c", "parse", NOW))) break;
      calls += 1;
      const refusal = parseRefusal(new ParseError("parse_failed", "m: ответ не прошёл схему"));
      // the route's own write: through writeAiLog, cleaned
      expect(
        await writeAiLog(log.service, {
          company_id: "c",
          user_id: "u",
          kind: "parse",
          client_request_id: "k",
          provider: "deepseek",
          model: "m",
          transcript: phrase,
          status: `error:${refusal.failure}`,
          raw_response: refusal,
        }),
      ).toBe(true);
    }
    expect(calls).toBe(AI_DAILY_FAILED_CAP.parse);
    expect(log.rows[0]).toMatchObject({ transcript: "Ерлан, отчёт  к пятнице" });
  });

  it("asks both counts with the filters the database is sent", async () => {
    const log = memoryLog();
    await aiBudgetLeft(log.service, "company-a", "parse", NOW);
    await aiBudgetLeft(log.service, "company-a", "stt", NOW);
    expect(log.queries).toEqual([
      ["eq company_id company-a", "eq kind parse", "gte created_at", "eq status ok"],
      ["eq company_id company-a", "eq kind parse", "gte created_at", "neq status ok", "eq raw_response->>called true"],
      ["eq company_id company-a", "eq kind stt", "gte created_at", "or status.eq.ok,status.like.error:stt_guard:*", "neq status error:stt_guard:silent"],
      ["eq company_id company-a", "eq kind stt", "gte created_at", "neq status ok", "eq raw_response->>called true"],
    ]);
  });
});
