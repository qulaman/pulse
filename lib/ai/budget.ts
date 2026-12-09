import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/types";

import { atAqtobe } from "./time";

/**
 * The ceilings of the paid AI calls (speech recognition and the parser). The parse key only
 * dedupes a repeat of one phrase, so the product's keys are guarded by size and by a day's count:
 * far above any working day of a company, a stop for a runaway loop.
 */

/** The longest text the parser takes, in characters — about four minutes of speech. */
export const TRANSCRIPT_MAX = 4000;

/**
 * A transcript kept as a record (the batch's `source_transcript`), cut to TRANSCRIPT_MAX
 * characters — whole characters, never half an emoji: the database refuses a lone surrogate.
 */
export function clipTranscript(text: string): string {
  if (text.length <= TRANSCRIPT_MAX) return text;
  let out = text.slice(0, TRANSCRIPT_MAX);
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
  return out;
}

/** Paid calls that worked, one company in one Asia/Aqtobe day, per kind (rows of `ai_logs`). */
export const AI_DAILY_CAP = { parse: 1500, stt: 1500 } as const;

/**
 * Calls that failed after they went out, one company in one Aqtobe day, per kind — a ceiling of
 * their own (D-266). A provider takes money for a model's refusal, an answer off the schema, an
 * answer cut at max_tokens; a client looping on a phrase that never goes through stops here, and a
 * provider down all day spends this ceiling, never the day of the calls that work. Our own answer
 * before any call (the day spent, a phrase too long, no key) and a phone without network never
 * reach the log as a call.
 */
export const AI_DAILY_FAILED_CAP = { parse: 300, stt: 300 } as const;

export type AiBudgetKind = keyof typeof AI_DAILY_CAP;

/** What a caller answers, with 429, once the day's calls are spent. */
export const AI_BUDGET_MESSAGE = "Лимит распознаваний на сегодня исчерпан — завтра снова";

/** The instant the budget's day began: the last midnight on the Aqtobe clock. */
export function aiBudgetDayStart(now: Date): Date {
  return atAqtobe(now, 0, 0, 0);
}

/**
 * The recognitions that worked (D-266): the provider came back with words — `ok`, or thrown away
 * by the guard after the call (paid all the same). The silent-microphone guard
 * (`error:stt_guard:silent`) never called anybody.
 */
export const STT_SPENT = { or: "status.eq.ok,status.like.error:stt_guard:*", not: "error:stt_guard:silent" } as const;

/**
 * A failed call that went out: the routes write the refusal into `raw_response` with `called`
 * (lib/ai/refusal.ts) — only on a failure, so the guard's rows and the successes never carry it.
 */
export const FAILED_CALLED = { column: "raw_response->>called", value: "true" } as const;

type Count = { count: number | null; error: { message: string } | null };

/**
 * True while the company has calls of `kind` left today — both ceilings: the calls that worked
 * (AI_DAILY_CAP: for `stt` STT_SPENT, for `parse` the `ok` rows) and the calls that failed after
 * they went out (AI_DAILY_FAILED_CAP: FAILED_CALLED). Rows since the Aqtobe midnight, counted
 * without reading them (`ai_logs_company_created_idx`). A failed count lets the call through — a
 * hiccup of the log must not stop the director's order.
 */
export async function aiBudgetLeft(
  service: SupabaseClient<Database>,
  companyId: string,
  kind: AiBudgetKind,
  now: Date = new Date(),
): Promise<boolean> {
  const today = () =>
    service
      .from("ai_logs")
      .select("id", { count: "exact", head: true })
      .eq("company_id", companyId)
      .eq("kind", kind)
      .gte("created_at", aiBudgetDayStart(now).toISOString());
  const worked = kind === "stt" ? today().or(STT_SPENT.or).neq("status", STT_SPENT.not) : today().eq("status", "ok");
  const failed = today().neq("status", "ok").eq(FAILED_CALLED.column, FAILED_CALLED.value);
  const [spent, refused] = (await Promise.all([worked, failed])) as [Count, Count];
  return under(spent, AI_DAILY_CAP[kind]) && under(refused, AI_DAILY_FAILED_CAP[kind]);
}

function under(answer: Count, cap: number): boolean {
  if (answer.error) {
    console.error("ai budget count failed:", answer.error.message);
    return true;
  }
  return (answer.count ?? 0) < cap;
}
