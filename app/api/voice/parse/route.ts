import { z } from "zod";

import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiError, apiOk } from "@/lib/api/respond";
import { departmentNames } from "@/lib/ai/departments";
import { MANAGER_TASKS_ONLY, scopeForSpeaker } from "@/lib/ai/manager-scope";
import { ParseError, parseOptionsOf, parseTranscript, providerOf } from "@/lib/ai/parse";
import { pinAssignee } from "@/lib/ai/pin";
import { postprocess, type PostprocessedEntity } from "@/lib/ai/postprocess";
import { matchErrand } from "@/lib/errands/matcher";
import { hasActiveSecretary, loadCompanySettings, loadSpeakerDepartments, loadSpeakerRoster } from "@/lib/roster";
import { activeParserRules, parseCompanySettings } from "@/lib/settings";
import { createServiceSupabase } from "@/lib/supabase/service";
import type { Json } from "@/lib/supabase/types";

export const maxDuration = 60;

const BodySchema = z.strictObject({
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

/**
 * What the speaker gets back (D-222): the director — every entity; a head of a department — the
 * tasks only. A phrase that held nothing a head may give is answered as a refusal in words, not
 * as an empty parse; a phrase that held a task besides keeps it and says what was left out.
 */
function answer(
  role: string,
  entities: PostprocessedEntity[],
  rest: { model: unknown; escalated: boolean; latency_ms: number },
  transcript: string,
): Response {
  const scoped = scopeForSpeaker(role, entities);
  if (scoped.dropped > 0 && scoped.entities.length === 0) {
    return apiError(422, "manager_tasks_only", MANAGER_TASKS_ONLY, { transcript });
  }
  return apiOk({
    entities: scoped.entities,
    ...rest,
    ...(scoped.dropped > 0 ? { notice: { code: "manager_tasks_only", message_ru: MANAGER_TASKS_ONLY, dropped: scoped.dropped } } : {}),
  });
}

export const POST = withAuth<z.infer<typeof BodySchema>>(
  ["director", "manager"],
  async ({ req, profile, body }) => {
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
    // director three round trips (D-126). A head hears names of the branch only, and asks no
    // secretary: errands are the director's (D-222).
    const head = profile.role === "manager";
    // the departments the speaker may address — «отделу продаж — …» goes to its head (D-225)
    const [previous, roster, rawSettings, secretaryOnDuty, departments] = await Promise.all([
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
      loadSpeakerRoster(profile, () => userSupabase(req)),
      loadCompanySettings(profile.companyId),
      head ? Promise.resolve(false) : hasActiveSecretary(profile.companyId),
      loadSpeakerDepartments(profile),
    ]);

    if (previous.data?.parsed_entities) {
      // the log keeps what the model said; the speaker gets the same trimmed answer as the first time
      const stored = Array.isArray(previous.data.parsed_entities)
        ? (previous.data.parsed_entities as unknown as PostprocessedEntity[])
        : [];
      return answer(profile.role, stored, { model: previous.data.model, escalated: false, latency_ms: 0 }, body.transcript);
    }

    const settings = parseCompanySettings(rawSettings);
    const rules = activeParserRules(settings.parser_rules);

    // «Кофе» before the model (D-79): a short phrase with no roster name that matched a catalogue
    // button is an errand, not an order. No tokens, no confirm screen.
    const errand = matchErrand(body.transcript, settings.secretary.actions, roster, secretaryOnDuty);
    if (errand) {
      return apiOk({ entities: [], errand, model: "matcher", escalated: false, latency_ms: 0 });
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
      await supabase.from("ai_logs").insert({
        ...logRow,
        provider: providerOf(settings.parser.model),
        model: settings.parser.model,
        status: `error:${code}`,
      });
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
    await supabase.from("ai_logs").insert({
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

    // the log above keeps the whole parse; the draft holds what the speaker may confirm (D-222)
    const offered = scopeForSpeaker(profile.role, entities).entities;
    if (offered.length > 0) {
      await supabase
        .from("inbox_items")
        .update({ status: "parsed", entities: offered })
        .eq("company_id", profile.companyId)
        .eq("user_id", profile.userId)
        .eq("client_request_id", body.client_request_id);
    }

    // entities: [] is not an error — the frontend shows the raw transcript (parse_empty).
    return answer(
      profile.role,
      entities,
      { model: outcome.model, escalated: outcome.escalated, latency_ms: outcome.latencyMs },
      body.transcript,
    );
  },
  BodySchema,
);
