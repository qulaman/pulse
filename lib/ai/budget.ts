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

/** Paid calls one company may make in one Asia/Aqtobe day, per kind (rows of `ai_logs`). */
export const AI_DAILY_CAP = { parse: 1500, stt: 1500 } as const;

export type AiBudgetKind = keyof typeof AI_DAILY_CAP;

/** What a caller answers, with 429, once the day's calls are spent. */
export const AI_BUDGET_MESSAGE = "Лимит распознаваний на сегодня исчерпан — завтра снова";

/** The instant the budget's day began: the last midnight on the Aqtobe clock. */
export function aiBudgetDayStart(now: Date): Date {
  return atAqtobe(now, 0, 0, 0);
}

/**
 * True while the company has calls of `kind` left today: its `ai_logs` rows of that kind since the
 * Aqtobe midnight, counted without reading them (`ai_logs_company_created_idx`). A failed count
 * lets the call through — a hiccup of the log must not stop the director's order.
 */
export async function aiBudgetLeft(
  service: SupabaseClient<Database>,
  companyId: string,
  kind: AiBudgetKind,
  now: Date = new Date(),
): Promise<boolean> {
  const { count, error } = await service
    .from("ai_logs")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .eq("kind", kind)
    .gte("created_at", aiBudgetDayStart(now).toISOString());
  if (error) {
    console.error("ai budget count failed:", error.message);
    return true;
  }
  return (count ?? 0) < AI_DAILY_CAP[kind];
}
