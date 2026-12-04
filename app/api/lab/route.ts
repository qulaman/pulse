import { z } from "zod";

import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiOk, INVALID_SETTINGS, NO_ACCESS, rpcFailure } from "@/lib/api/respond";
import { MODEL_PRICES, STT_PRICE_PER_MINUTE } from "@/lib/ai/pricing";
import { buildLabRows, type LabResponse, type LogRow } from "@/lib/lab/rows";
import { loadCompanySettings } from "@/lib/roster";
import { parseCompanySettings, ParserSettingsSchema, SttSettingsSchema } from "@/lib/settings";
import { createServiceSupabase } from "@/lib/supabase/service";
import type { Json } from "@/lib/supabase/types";

/**
 * The lab (D-63): the model switches and the cost of every director recognition,
 * priced from ai_logs. The director and the secretary only — the same people who
 * run the instance's settings (ADMIN_ROLES).
 */

const LOG_LIMIT = 400;

export const GET = withAuth(["director", "secretary"], async ({ profile }) => {
  const supabase = createServiceSupabase();
  const [settings, logs] = await Promise.all([
    loadCompanySettings(profile.companyId).then(parseCompanySettings),
    supabase
      .from("ai_logs")
      .select(
        "id, kind, source, provider, model, transcript, raw_response, input_tokens, output_tokens, cache_read_tokens, stt_ms, parse_ms, status, client_request_id, created_at",
      )
      .eq("company_id", profile.companyId)
      .in("kind", ["stt", "parse"])
      .order("created_at", { ascending: false })
      .limit(LOG_LIMIT),
  ]);
  if (logs.error) throw new Error(`ai_logs read failed: ${logs.error.message}`);

  const body: LabResponse = {
    settings: { stt: settings.stt, parser: settings.parser },
    rows: buildLabRows(logs.data as LogRow[]),
    prices: { models: MODEL_PRICES, stt_per_minute: STT_PRICE_PER_MINUTE },
  };
  return apiOk(body);
});

const PatchSchema = z
  .object({
    stt: SttSettingsSchema.partial(),
    parser: ParserSettingsSchema.partial(),
  })
  .partial()
  .strict();

/**
 * The lab's two sections go through the settings merge (`update_company_settings`), each sent
 * whole (D-63). Only they are written: a copy of the whole row read a moment ago would carry the
 * other sections back over what another screen has just saved.
 */
export const PATCH = withAuth<z.infer<typeof PatchSchema>>(
  ["director", "secretary"],
  async ({ req, profile, body }) => {
    const supabase = await userSupabase(req);
    const current = parseCompanySettings(await loadCompanySettings(profile.companyId));
    const patch: Record<string, Json> = {};
    if (body.stt) patch.stt = { ...current.stt, ...body.stt } as Json;
    if (body.parser) patch.parser = { ...current.parser, ...body.parser } as Json;

    const { data, error } = await supabase.rpc("update_company_settings", { patch: patch as Json });
    if (error) return rpcFailure(error, { forbidden: NO_ACCESS, invalid_settings: INVALID_SETTINGS }, "update_company_settings");
    const saved = parseCompanySettings(data);
    return apiOk({ settings: { stt: saved.stt, parser: saved.parser } });
  },
  PatchSchema,
);
