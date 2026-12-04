import Anthropic from "@anthropic-ai/sdk";

import type { Convention } from "./conventions";
import { callDeepSeek, isDeepSeekModel, toChatMessages, type ChatMessage, type DeepSeekResult } from "./deepseek";
import { ParseError, type ParseErrorCode } from "./errors";
import { fewShotMessages } from "./examples";
import { buildSystemBlocks, buildUserMessage, type ParseSource } from "./prompt";
import { fromModelEntity } from "./postprocess";
import type { ParserKind } from "./kinds/names";
import { entitiesJsonSchema, modelParseResultSchema, type Entity } from "./schema";
import type { RosterUser } from "../matchName";

export { ParseError, type ParseErrorCode };

export interface ParseUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}

export type ParseProvider = "anthropic" | "deepseek";

/** One model call as it went, so an escalated parse can be priced per model (lab, D-63). */
export interface ParseCall {
  model: string;
  provider: ParseProvider;
  usage: ParseUsage;
  /** DeepSeek reasoner: thinking tokens inside output_tokens. */
  reasoning_tokens: number;
  latencyMs: number;
  ok: boolean;
}

export interface ParseOutcome {
  entities: Entity[];
  model: string;
  provider: ParseProvider;
  escalated: boolean;
  usage: ParseUsage;
  latencyMs: number;
  raw: unknown;
  calls: ParseCall[];
}

export interface ParseInput {
  transcript: string;
  source: ParseSource;
  now: Date;
  roster: RosterUser[];
  model?: string;
  client?: Anthropic;
  escalate?: boolean;
  /** Overrides PARSER_ESCALATION_MODEL (company.settings.parser.escalation_model). */
  escalationModel?: string;
  /** company.settings.conventions (D-15); the defaults when absent. */
  conventions?: Convention[];
  /** The company's own rules after the core prompt (D-138); none when absent. */
  rules?: string;
  /** settings.parser.kinds (task 026): the prompt, few-shot and schema of these kinds; all when absent. */
  kinds?: readonly ParserKind[];
  /** Names of the departments the speaker may give a task to (D-225); none — the prompt has no such section. */
  departments?: readonly string[];
}

/** The parser switches of company.settings, or the model the lab tries instead (`run`, D-138). */
type ParserSwitches = { model: string; escalate: boolean; escalation_model: string; kinds?: readonly ParserKind[] };

/** A company's parser switches as parse options: the model, the escalation, the kinds. */
export function parseOptionsOf(
  settings: { parser: ParserSwitches },
  run?: Omit<ParserSwitches, "kinds">,
): Required<Pick<ParseInput, "model" | "escalate" | "escalationModel">> & Pick<ParseInput, "kinds"> {
  const model = run ?? settings.parser;
  return { model: model.model, escalate: model.escalate, escalationModel: model.escalation_model, kinds: settings.parser.kinds };
}

const MAX_TOKENS = 4096;
const DEEPSEEK_TIMEOUT_MS: Record<string, number> = { "deepseek-chat": 25_000, "deepseek-reasoner": 55_000 };
const ESCALATION_TRANSCRIPT_CHARS = 400;
const ESCALATION_ENTITY_COUNT = 3;
const ESCALATION_ASSIGNEE_CONFIDENCE = 0.6;
// Conventions from the table legitimately carry 0.5–0.6 («на неделе» = 0.5), so only a
// deadline below the table's floor is a sign of a shaky parse.
const ESCALATION_DEADLINE_CONFIDENCE = 0.5;
// Enough for the model to see what to fix, short enough to stay one message.
const SCHEMA_ISSUES_SHOWN = 8;

export const DEFAULT_PARSER_MODEL = "claude-haiku-4-5";
export const DEFAULT_ESCALATION_MODEL = "claude-sonnet-5";

export function providerOf(model: string): ParseProvider {
  return isDeepSeekModel(model) ? "deepseek" : "anthropic";
}

function parserModel(override?: string): string {
  return override ?? process.env.PARSER_MODEL ?? DEFAULT_PARSER_MODEL;
}

function escalationModel(): string {
  return process.env.PARSER_ESCALATION_MODEL ?? DEFAULT_ESCALATION_MODEL;
}

function emptyUsage(): ParseUsage {
  return {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
  };
}

function readUsage(usage: Anthropic.Usage | undefined): ParseUsage {
  return {
    input_tokens: usage?.input_tokens ?? 0,
    output_tokens: usage?.output_tokens ?? 0,
    cache_read_input_tokens: usage?.cache_read_input_tokens ?? 0,
    cache_creation_input_tokens: usage?.cache_creation_input_tokens ?? 0,
  };
}

function addUsage(a: ParseUsage, b: ParseUsage): ParseUsage {
  return {
    input_tokens: a.input_tokens + b.input_tokens,
    output_tokens: a.output_tokens + b.output_tokens,
    cache_read_input_tokens: a.cache_read_input_tokens + b.cache_read_input_tokens,
    cache_creation_input_tokens: a.cache_creation_input_tokens + b.cache_creation_input_tokens,
  };
}

/**
 * Escalation triggers (docs/AI.md §8) — checked on the Haiku result before /confirm
 * is shown, so the director never sees the weaker parse.
 */
function needsEscalation(transcript: string, entities: Entity[]): boolean {
  if (transcript.length > ESCALATION_TRANSCRIPT_CHARS) return true;
  if (entities.length > ESCALATION_ENTITY_COUNT) return true;
  return entities.some((entity) => {
    // A task nobody was named for legitimately carries confidence 0 (prompt rule 1):
    // the stronger model has no name to resolve either, so a second call buys nothing.
    if (
      "assignee_confidence" in entity &&
      entity.assignee_queries.length > 0 &&
      entity.assignee_confidence < ESCALATION_ASSIGNEE_CONFIDENCE
    ) {
      return true;
    }
    return (
      "deadline_confidence" in entity &&
      entity.deadline_confidence !== null &&
      entity.deadline_confidence < ESCALATION_DEADLINE_CONFIDENCE
    );
  });
}

interface CallResult {
  entities: Entity[];
  usage: ParseUsage;
  reasoningTokens: number;
  raw: unknown;
}

/** An attempt that was paid for and did not count — recorded before the call that did. */
type PaidAttempt = (usage: ParseUsage, reasoningTokens: number) => void;

/** Extraction with eight few-shot pairs needs no reasoning; thinking only adds seconds (D-43). */
function thinkingFor(model: string): Anthropic.ThinkingConfigParam | undefined {
  return model.includes("haiku-4-5") ? undefined : { type: "disabled" };
}

type Answer = { ok: true; entities: Entity[] } | { ok: false; error: ParseError; issues: string };

/**
 * The typed boundary shared by both providers: the API (or JSON mode) gives text, zod gives
 * entities, and code turns the model's TimeRefs into instants (task 026). A miss says what
 * was wrong, in words the model can fix it by.
 */
function readAnswer(model: string, text: string, input: ParseInput): Answer {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    const error = new ParseError("parse_failed", `${model}: structured output не является JSON`, { cause });
    return { ok: false, error, issues: `ответ не является JSON (${(cause as Error).message})` };
  }
  const parsed = modelParseResultSchema(input.kinds).safeParse(json);
  if (!parsed.success) {
    const error = new ParseError(
      "parse_failed",
      `${model}: ответ не прошёл схему (${parsed.error.issues.length} issue(s))`,
      { cause: parsed.error },
    );
    const issues = parsed.error.issues
      .slice(0, SCHEMA_ISSUES_SHOWN)
      .map((issue) => `${issue.path.join(".") || "ответ"}: ${issue.message}`)
      .join("; ");
    return { ok: false, error, issues };
  }
  return { ok: true, entities: parsed.data.entities.map((entity) => fromModelEntity(entity, input.now, input.conventions)) };
}

function entitiesFromText(model: string, text: string, input: ParseInput): Entity[] {
  const answer = readAnswer(model, text, input);
  if (!answer.ok) throw answer.error;
  return answer.entities;
}

function requestMessages(input: ParseInput): Anthropic.MessageParam[] {
  return [
    ...fewShotMessages(input.kinds),
    {
      role: "user",
      content: buildUserMessage({
        transcript: input.transcript,
        source: input.source,
        now: input.now,
      }),
    },
  ];
}

/** One JSON-mode request; a cut-off answer is asked again with twice the room. */
async function deepSeekAnswer(model: string, messages: ChatMessage[], maxTokens: number): Promise<DeepSeekResult> {
  const result = await callDeepSeek({ model, messages, maxTokens, timeoutMs: DEEPSEEK_TIMEOUT_MS[model] ?? 25_000 });
  if (result.finishReason === "length") {
    if (maxTokens >= MAX_TOKENS * 4) {
      throw new ParseError("parse_failed", `${model}: ответ не уместился в max_tokens`);
    }
    return deepSeekAnswer(model, messages, maxTokens * 2);
  }
  if (result.finishReason === "content_filter") {
    throw new ParseError("parse_refused", `${model}: модель отказалась разбирать транскрипт`);
  }
  return result;
}

/**
 * JSON mode promises JSON, not the schema (task 026): an answer off the schema goes back to
 * the model once, as its own turn, with what was wrong — then a second miss is a failure.
 * The first, paid attempt is recorded on its own (`paid`), so the lab prices both calls.
 */
async function callDeepSeekModel(model: string, input: ParseInput, maxTokens: number, paid: PaidAttempt): Promise<CallResult> {
  const messages = toChatMessages(
    buildSystemBlocks(input.roster, input.conventions, input.rules, input.kinds, input.departments),
    requestMessages(input),
    entitiesJsonSchema(input.kinds),
  );
  const first = await deepSeekAnswer(model, messages, maxTokens);
  const answer = readAnswer(model, first.text, input);
  if (answer.ok) return { entities: answer.entities, usage: first.usage, reasoningTokens: first.reasoningTokens, raw: first.raw };

  paid(first.usage, first.reasoningTokens);
  const repair = await deepSeekAnswer(
    model,
    [
      ...messages,
      { role: "assistant", content: first.text },
      { role: "user", content: `Ответ не прошёл схему: ${answer.issues}. Верни исправленный JSON по той же схеме.` },
    ],
    maxTokens,
  );
  return {
    entities: entitiesFromText(model, repair.text, input),
    usage: repair.usage,
    reasoningTokens: repair.reasoningTokens,
    raw: repair.raw,
  };
}

async function callModel(
  client: Anthropic,
  model: string,
  input: ParseInput,
  maxTokens: number,
  paid: PaidAttempt,
): Promise<CallResult> {
  // The reasoner thinks before it answers, so its budget must cover both.
  if (isDeepSeekModel(model)) {
    return callDeepSeekModel(model, input, model === "deepseek-reasoner" ? maxTokens * 4 : maxTokens, paid);
  }

  let message: Anthropic.Message;
  try {
    message = await client.messages.create({
      model,
      max_tokens: maxTokens,
      thinking: thinkingFor(model),
      system: buildSystemBlocks(input.roster, input.conventions, input.rules, input.kinds, input.departments),
      messages: requestMessages(input),
      output_config: { format: { type: "json_schema", schema: entitiesJsonSchema(input.kinds) } },
    });
  } catch (cause) {
    throw new ParseError("parse_failed", `${model}: вызов парсера не удался`, { cause });
  }

  if (message.stop_reason === "refusal") {
    throw new ParseError("parse_refused", `${model}: модель отказалась разбирать транскрипт`);
  }
  if (message.stop_reason === "max_tokens") {
    if (maxTokens >= MAX_TOKENS * 2) {
      throw new ParseError("parse_failed", `${model}: ответ не уместился в max_tokens`);
    }
    return callModel(client, model, input, maxTokens * 2, paid);
  }
  const text = message.content.find((block) => block.type === "text")?.text ?? "";
  return {
    entities: entitiesFromText(model, text, input),
    usage: readUsage(message.usage),
    reasoningTokens: 0,
    raw: message,
  };
}

/**
 * Runs one call and records it, so the lab sees every model that was paid for — and every
 * attempt: a JSON-mode answer the model had to repair is its own entry (task 026).
 */
async function tracked(
  calls: ParseCall[],
  client: Anthropic,
  model: string,
  input: ParseInput,
): Promise<CallResult> {
  let startedAt = Date.now();
  const record = (entry: Omit<ParseCall, "model" | "provider">) => {
    calls.push({ model, provider: providerOf(model), ...entry });
    startedAt = Date.now();
  };
  const paid: PaidAttempt = (usage, reasoningTokens) =>
    record({ usage, reasoning_tokens: reasoningTokens, latencyMs: Date.now() - startedAt, ok: false });
  try {
    const result = await callModel(client, model, input, MAX_TOKENS, paid);
    record({ usage: result.usage, reasoning_tokens: result.reasoningTokens, latencyMs: Date.now() - startedAt, ok: true });
    return result;
  } catch (error) {
    record({ usage: emptyUsage(), reasoning_tokens: 0, latencyMs: Date.now() - startedAt, ok: false });
    throw error;
  }
}

/**
 * Structured outputs guarantee the response shape on Claude, so there is no repair turn
 * there: only refusal, max_tokens and transport failures are handled (docs/AI.md §3, §11).
 * JSON mode (DeepSeek, any OpenAI-compatible provider) gets one repair turn (task 026).
 */
export async function parseTranscript(input: ParseInput): Promise<ParseOutcome> {
  const client = input.client ?? new Anthropic({ timeout: 20_000, maxRetries: 2 });
  const model = parserModel(input.model);
  const startedAt = Date.now();
  const calls: ParseCall[] = [];

  const escalate = input.escalate ?? true;
  const target = input.escalationModel ?? escalationModel();

  // A long transcript escalates no matter what Haiku says, so both calls start at once
  // and the director waits for the slower one only, not for the sum (backlog, D-43).
  const longTranscript = input.transcript.length > ESCALATION_TRANSCRIPT_CHARS;
  const eager = escalate && longTranscript ? tracked(calls, client, target, input) : null;
  // its failure is read below, after the first call: until then a rejection must not stand unhandled
  eager?.catch(() => undefined);
  // Haiku's failure is irrelevant once Sonnet is already running; its success feeds usage.
  const first = await tracked(calls, client, model, input).catch((error: unknown) => {
    if (eager) return null;
    throw error;
  });
  let usage = addUsage(emptyUsage(), first?.usage ?? emptyUsage());

  if (eager || (escalate && first && needsEscalation(input.transcript, first.entities))) {
    // The stronger model failing is not fatal while the weaker parse is in hand.
    const second = await (eager ?? tracked(calls, client, target, input)).catch(
      (error: unknown) => {
        if (first) return null;
        throw error;
      },
    );
    if (!second) {
      return {
        entities: first!.entities,
        model,
        provider: providerOf(model),
        escalated: false,
        usage,
        latencyMs: Date.now() - startedAt,
        raw: first!.raw,
        calls,
      };
    }
    usage = addUsage(usage, second.usage);
    return {
      entities: second.entities,
      model: target,
      provider: providerOf(target),
      escalated: true,
      usage,
      latencyMs: Date.now() - startedAt,
      raw: second.raw,
      calls,
    };
  }

  if (!first) throw new ParseError("parse_failed", `${model}: вызов парсера не удался`);
  return {
    entities: first.entities,
    model,
    provider: providerOf(model),
    escalated: false,
    usage,
    latencyMs: Date.now() - startedAt,
    raw: first.raw,
    calls,
  };
}
