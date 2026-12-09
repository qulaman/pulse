import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/supabase/types";

import { sttModelOf } from "./stt-providers";

export type AiLogRow = Database["public"]["Tables"]["ai_logs"]["Insert"];

/** What Postgres refuses in text and jsonb: the NUL character and a UTF-16 half without its pair. */
const REFUSED_BY_POSTGRES = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * A value fit for the database (D-266): every string in it — nested in raw_response, keys
 * included — without the characters Postgres refuses. One such character in a phrase would make
 * the whole row fail, and a call missing from the log is a call no daily count sees.
 */
export function cleanForDb<T>(value: T): T {
  if (typeof value === "string") return value.replace(REFUSED_BY_POSTGRES, "") as T;
  if (Array.isArray(value)) return value.map((item: unknown) => cleanForDb(item)) as T;
  if (value && typeof value === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [cleanForDb(key), cleanForDb(item)])) as T;
  }
  return value;
}

/**
 * The one place a row of ai_logs is written, for recognitions and parses alike: cleaned, and a
 * failed write said in the server log with its reason (never the row: it holds the phrase). The
 * person's answer does not depend on it.
 */
export async function writeAiLog(service: SupabaseClient<Database>, row: AiLogRow): Promise<boolean> {
  const { error } = await service.from("ai_logs").insert(cleanForDb(row));
  if (error) console.error("ai_logs write failed:", row.kind, row.status ?? "-", error.code ?? "-", error.message.slice(0, 200));
  return !error;
}

/** Whose recording it was: the row's company, its author and the phrase's key. */
export type SttLogWho = { company_id: string; user_id: string; client_request_id: string };

export type SttLogEntry = {
  provider: string;
  /** ai_logs.model is not null; by default the provider's own model (`sttModelOf`). */
  model?: string;
  /** `ok`, or `error:<code>` — `error:stt_guard:<rule>` when the guard threw the words away. */
  status: string;
  /** The time STT took: both `stt_ms` and `latency_ms` of the row. */
  ms: number;
  transcript?: string;
  raw_response?: Json;
};

/** One STT attempt in ai_logs (kind `stt`) under the service role; a failed write is not the caller's failure. */
export async function logStt(service: SupabaseClient<Database>, who: SttLogWho, entry: SttLogEntry): Promise<void> {
  const { ms, model, ...rest } = entry;
  await writeAiLog(service, {
    ...who,
    kind: "stt",
    ...rest,
    model: model ?? sttModelOf(entry.provider),
    stt_ms: ms,
    latency_ms: ms,
  });
}
