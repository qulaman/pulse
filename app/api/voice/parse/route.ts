import { z } from "zod";

import { withAuth } from "@/lib/api/handler";
import { apiError, apiOk } from "@/lib/api/respond";
import { AI_BUDGET_MESSAGE, aiBudgetLeft, TRANSCRIPT_MAX } from "@/lib/ai/budget";
import { departmentNames } from "@/lib/ai/departments";
import { writeAiLog } from "@/lib/ai/log";
import { ParseError, parseOptionsOf, parseTranscript, providerOf } from "@/lib/ai/parse";
import { parseRefusal } from "@/lib/ai/refusal";
import { pinAssignee } from "@/lib/ai/pin";
import { postprocess, type PostprocessedEntity } from "@/lib/ai/postprocess";
import { matchErrand } from "@/lib/errands/matcher";
import { hasActiveSecretary, loadCompanySettings, loadRoster, loadSpeakerDepartments } from "@/lib/roster";
import { activeParserRules, parseCompanySettings } from "@/lib/settings";
import { createServiceSupabase } from "@/lib/supabase/service";
import type { Json } from "@/lib/supabase/types";

export const maxDuration = 60;

/** What a phrase past TRANSCRIPT_MAX is answered: the words stay, they become a task by hand. */
const TOO_LONG_MESSAGE = "Слишком длинно для разбора — разделите на несколько фраз или сделайте задачей вручную";

const BodySchema = z.strictObject({
  // TRANSCRIPT_MAX is answered in words by the handler, not as a bare «Неверный запрос»
  transcript: z.string().min(1),
  audio_path: z.string().nullable().optional(), // typed input has no recording
  source: z.enum(["voice", "typed", "shared"]),
  client_request_id: z.uuid(),
  /** Guard verdict from /transcribe: low speech density (AI.md §1 (ж)). */
  suspicious: z.boolean().optional(),
  /**
   * The person the director chose before speaking (a circle on the waiting screen, «Дать
   * задачу» on a card): the parser does not guess who, the id is stamped on (D-84). Seed ids
   * are not RFC 4122, hence `guid`, not `uuid`.
   */
  assignee_id: z.guid().optional(),
});

const SUSPICIOUS_CONFIDENCE_CAP = 0.5;

/**
 * A transcript the guard flagged may carry a hallucinated but perfectly valid
 * roster name — the matcher cannot catch that, so every assignee is forced to
 * the yellow "проверь" chip and blocked from silent send (AI.md §1 (ж)).
 */
function capSuspicious(entities: PostprocessedEntity[]): PostprocessedEntity[] {
  return entities.map((entity) => {
    if (!("assignee_confidence" in entity)) return entity;
    const capped = { ...entity } as PostprocessedEntity & { assignee_confidence: number };
    capped.assignee_confidence = Math.min(capped.assignee_confidence, SUSPICIOUS_CONFIDENCE_CAP);
    if (capped.assignee) capped.assignee = { ...capped.assignee, flag: "check" };
    return capped;
  });
}

// Voice and the parser are the director's alone (D-227): a head of a department gives a task by
// hand, through POST /api/tasks.
export const POST = withAuth<z.infer<typeof BodySchema>>(
  ["director"],
  async ({ profile, body }) => {
    if (body.transcript.length > TRANSCRIPT_MAX) {
      // the same family as a refused parse: the words come back, the way out is «Сделать задачей».
      // These two answers also carry `message_ru` beside the error: the phrase's screens show the
      // body's own words in place of their stock line for the code (lib/store/ingest.ts)
      return apiError(422, "parse_refused", TOO_LONG_MESSAGE, {
        transcript: body.transcript,
        message_ru: TOO_LONG_MESSAGE,
      });
    }

    const supabase = createServiceSupabase();
    const logRow = {
      company_id: profile.companyId,
      user_id: profile.userId,
      kind: "parse" as const,
      source: body.source,
      client_request_id: body.client_request_id,
      transcript: body.transcript,
    };

    // Idempotency (AI.md §10): a double FAB tap must not buy tokens twice. What the parse needs
    // is read alongside that check — a retry wastes three cheap reads, a first try saves the
    // director three round trips (D-126). The departments go along: «отделу продаж — …» goes to
    // its head (D-225).
    const [previous, roster, rawSettings, secretaryOnDuty, departments, budgetLeft] = await Promise.all([
      supabase
        .from("ai_logs")
        .select("parsed_entities, model")
        .eq("company_id", profile.companyId)
        // the key is the caller's own: a colleague's key is no replay of his parse (D-222)
        .eq("user_id", profile.userId)
        .eq("client_request_id", body.client_request_id)
        .eq("kind", "parse")
        .eq("status", "ok")
        .maybeSingle(),
      loadRoster(profile.companyId),
      loadCompanySettings(profile.companyId),
      hasActiveSecretary(profile.companyId),
      loadSpeakerDepartments(profile.companyId),
      // the company's paid parses today (lib/ai/budget.ts) — read alongside, checked before the model
      aiBudgetLeft(supabase, profile.companyId, "parse"),
    ]);

    if (previous.data?.parsed_entities) {
      return apiOk({
        entities: previous.data.parsed_entities,
        model: previous.data.model,
        escalated: false,
        latency_ms: 0,
      });
    }

    const settings = parseCompanySettings(rawSettings);
    const rules = activeParserRules(settings.parser_rules);

    // «Кофе» before the model (D-79): a short phrase with no roster name that matched a catalogue
    // button is an errand, not an order. No tokens, no confirm screen.
    const errand = matchErrand(body.transcript, settings.secretary.actions, roster, secretaryOnDuty);
    if (errand) {
      return apiOk({ entities: [], errand, model: "matcher", escalated: false, latency_ms: 0 });
    }

    // the day's paid parses are spent: the words stay with the director (and on the phone, D-130),
    // the same phrase goes through tomorrow
    if (!budgetLeft) {
      return apiError(429, "rate_limited", AI_BUDGET_MESSAGE, {
        transcript: body.transcript,
        message_ru: AI_BUDGET_MESSAGE,
      });
    }

    let outcome;
    try {
      outcome = await parseTranscript({
        transcript: body.transcript,
        source: body.source,
        now: new Date(),
        roster,
        ...parseOptionsOf(settings),
        conventions: settings.conventions,
        rules: rules.text,
        departments: departmentNames(departments),
      });
    } catch (error) {
      const code = error instanceof ParseError ? error.code : "parse_failed";
      // why the model said no — its status and short code, never its message (lib/ai/refusal.ts);
      // a failed parse is not charged to the day's budget (lib/ai/budget.ts)
      const refusal = parseRefusal(error);
      await writeAiLog(supabase, {
        ...logRow,
        provider: providerOf(settings.parser.model),
        model: settings.parser.model,
        status: `error:${code}`,
        raw_response: refusal,
      });
      console.error("parse failed:", settings.parser.model, refusal.failure, refusal.http_status ?? "-", refusal.reason ?? "-");
      if (code === "parse_refused") {
        return apiError(422, "parse_refused", "Не разобрал, что нужно сделать", {
          transcript: body.transcript,
        });
      }
      return apiError(502, "parse_failed", "Распознал текст, но не разобрал", {
        transcript: body.transcript,
      });
    }

    const processed = postprocess(outcome.entities, roster, body.source, settings.matching, departments);
    // a name the guard doubts turns yellow; a person the director tapped is not a name heard
    const entities = pinAssignee(body.suspicious ? capSuspicious(processed) : processed, roster, body.assignee_id);

    const raw = outcome.raw as { usage?: Json; stop_reason?: Json } | null;
    // cleaned of what Postgres refuses: a phrase with a NUL still lands in the log and the counts
    await writeAiLog(supabase, {
      ...logRow,
      provider: outcome.provider,
      model: outcome.model,
      parsed_entities: entities,
      input_tokens: outcome.usage.input_tokens,
      output_tokens: outcome.usage.output_tokens,
      cache_read_tokens: outcome.usage.cache_read_input_tokens,
      parse_ms: outcome.latencyMs,
      latency_ms: outcome.latencyMs,
      status: "ok",
      // Never the whole answer: the entities are already stored above. The per-call
      // list is what the lab prices — an escalated parse paid two models (D-63).
      raw_response: {
        usage: raw?.usage ?? null,
        stop_reason: raw?.stop_reason ?? null,
        escalated: outcome.escalated,
        calls: outcome.calls as unknown as Json,
        // which «Правила компании» the parse ran with, 0 — none (D-138): before/after in the lab
        rules_version: rules.version,
      },
    });

    if (entities.length > 0) {
      await supabase
        .from("inbox_items")
        .update({ status: "parsed", entities })
        .eq("company_id", profile.companyId)
        // the caller's own draft: a key a colleague used names nothing of his (D-222)
        .eq("user_id", profile.userId)
        .eq("client_request_id", body.client_request_id);
    }

    // entities: [] is not an error — the frontend shows the raw transcript (parse_empty).
    return apiOk({
      entities,
      model: outcome.model,
      escalated: outcome.escalated,
      latency_ms: outcome.latencyMs,
    });
  },
  BodySchema,
);
