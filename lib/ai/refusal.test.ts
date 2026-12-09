import { APIConnectionError, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";

import { callDeepSeek } from "./deepseek";
import { ParseError } from "./errors";
import { transcribe, type SttProvider } from "./stt";
import { createProvider } from "./stt-providers";
import { parseRefusal, refusalCode, sttRefusal } from "./refusal";

const WORDS = "Ерлан, отвези документы в акимат";
const NO_PAUSE = { timeoutMs: 200, retryPauseMs: 0 };

describe("refusalCode — the provider's short code, never its message", () => {
  it("reads OpenAI's code and drops the message that quotes the key", () => {
    const body = JSON.stringify({
      error: { message: "Incorrect API key provided: sk-proj-****abcd. You can find…", type: "invalid_request_error", param: null, code: "invalid_api_key" },
    });
    expect(refusalCode(body)).toBe("invalid_api_key");
  });

  it("falls back to OpenAI's type when the code is empty", () => {
    expect(refusalCode(JSON.stringify({ error: { message: "You exceeded your current quota", type: "insufficient_quota", code: null } }))).toBe("insufficient_quota");
  });

  it("reads Deepgram and ElevenLabs", () => {
    expect(refusalCode(JSON.stringify({ err_code: "INVALID_AUTH", err_msg: "Invalid credentials.", request_id: "r-1" }))).toBe("INVALID_AUTH");
    expect(refusalCode(JSON.stringify({ detail: { status: "quota_exceeded", message: "This request exceeds your quota" } }))).toBe("quota_exceeded");
  });

  it("keeps nothing that is not one short machine word", () => {
    expect(refusalCode("<html>502 Bad Gateway</html>")).toBeUndefined();
    expect(refusalCode("")).toBeUndefined();
    expect(refusalCode(JSON.stringify({ error: { code: "the words were: " + WORDS } }))).toBeUndefined();
    expect(refusalCode(JSON.stringify({ code: "Ерлан" }))).toBeUndefined();
    expect(refusalCode(JSON.stringify({ code: "x".repeat(65) }))).toBeUndefined();
  });
});

/** A provider that fails the way an HTTP refusal does: status and code on the error, the words in its message. */
function refusing(status: number, reason: string | undefined): SttProvider {
  return {
    name: "openai-4o",
    transcribe: async () => {
      throw Object.assign(new Error(`openai-4o HTTP ${status}: {"echo":"${WORDS}"}`), { status, reason });
    },
  };
}

describe("sttRefusal — out of what transcribe() threw", () => {
  it("a retried 429 keeps the status and the provider's code, and nothing of the words", async () => {
    const error = await transcribe(Buffer.from("x"), "audio/webm", {}, { primary: refusing(429, "insufficient_quota") }, NO_PAUSE).catch((e: unknown) => e);
    const refusal = sttRefusal(error);
    expect(refusal).toEqual({ failure: "stt_http", http_status: 429, reason: "insufficient_quota", called: true });
    expect(JSON.stringify(refusal)).not.toContain("Ерлан");
  });

  it("a permanent 401 is thrown at once and read the same way", async () => {
    const error = await transcribe(Buffer.from("x"), "audio/webm", {}, { primary: refusing(401, "invalid_api_key") }, NO_PAUSE).catch((e: unknown) => e);
    expect(sttRefusal(error)).toEqual({ failure: "stt_http", http_status: 401, reason: "invalid_api_key", called: true });
  });

  it("a provider that never answers is a timeout with no status", async () => {
    const silent: SttProvider = {
      name: "openai-4o",
      transcribe: (_audio, _mime, opts) =>
        new Promise((_, reject) => opts.signal?.addEventListener("abort", () => reject(opts.signal?.reason))),
    };
    const error = await transcribe(Buffer.from("x"), "audio/webm", {}, { primary: silent }, { timeoutMs: 20, retryPauseMs: 0 }).catch((e: unknown) => e);
    expect(sttRefusal(error)).toEqual({ failure: "stt_timeout", http_status: null, reason: "timeout", called: true });
  });

  it("a dead network gives the network's code", async () => {
    const broken: SttProvider = {
      name: "openai-4o",
      transcribe: async () => {
        throw new TypeError("fetch failed", { cause: Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }) });
      },
    };
    const error = await transcribe(Buffer.from("x"), "audio/webm", {}, { primary: broken }, NO_PAUSE).catch((e: unknown) => e);
    expect(sttRefusal(error)).toEqual({ failure: "stt_failed", http_status: null, reason: "ECONNRESET", called: true });
  });

  it("anything else is a plain failure", () => {
    expect(sttRefusal(new Error("boom"))).toEqual({ failure: "stt_failed", http_status: null, reason: null, called: false });
    expect(sttRefusal(undefined)).toEqual({ failure: "stt_failed", http_status: null, reason: null, called: false });
  });
});

describe("the OpenAI provider hands the code over on a refusal", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("status and code from the answer, the key's echo left behind", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    const body = JSON.stringify({ error: { message: "Incorrect API key provided: sk-proj-****abcd.", type: "invalid_request_error", code: "invalid_api_key" } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 401 })));

    const error = await createProvider("openai-4o")
      .transcribe(Buffer.from("x"), "audio/webm", {})
      .catch((e: unknown) => e);
    const refusal = sttRefusal(error);
    expect(refusal).toEqual({ failure: "stt_failed", http_status: 401, reason: "invalid_api_key", called: true });
    expect(JSON.stringify(refusal)).not.toContain("sk-");
  });
});

describe("parseRefusal — out of what the parser threw (D-266)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  /** What callModel throws around an Anthropic SDK failure. */
  const wrapped = (cause: unknown) => new ParseError("parse_failed", "claude-haiku-4-5: вызов парсера не удался", { cause });

  it("an Anthropic overload keeps the status and the SDK's type, not the message", () => {
    const body = { type: "error", error: { type: "overloaded_error", message: `Overloaded while reading «${WORDS}»` } };
    const refusal = parseRefusal(wrapped(APIError.generate(529, body, undefined, new Headers())));
    expect(refusal).toEqual({ failure: "parse_failed", http_status: 529, reason: "overloaded_error", called: true });
    expect(JSON.stringify(refusal)).not.toContain("Ерлан");
  });

  it("an Anthropic credit or key refusal says which", () => {
    const low = { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low" } };
    expect(parseRefusal(wrapped(APIError.generate(400, low, undefined, new Headers())))).toEqual({ failure: "parse_failed", http_status: 400, reason: "invalid_request_error", called: true });
    const key = { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } };
    expect(parseRefusal(wrapped(APIError.generate(401, key, undefined, new Headers())))).toEqual({ failure: "parse_failed", http_status: 401, reason: "authentication_error", called: true });
  });

  it("the SDK's timeout and a dead network", () => {
    expect(parseRefusal(wrapped(new APIConnectionTimeoutError()))).toEqual({ failure: "parse_failed", http_status: null, reason: "timeout", called: true });
    const network = new APIConnectionError({ cause: new TypeError("fetch failed", { cause: Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }) }) });
    expect(parseRefusal(wrapped(network))).toEqual({ failure: "parse_failed", http_status: null, reason: "ECONNRESET", called: true });
  });

  it("the model's own refusal and an answer off the schema carry no status and nothing of the words", () => {
    expect(parseRefusal(new ParseError("parse_refused", "m: модель отказалась разбирать транскрипт"))).toEqual({ failure: "parse_refused", http_status: null, reason: null, called: true });
    let syntax: unknown;
    try {
      JSON.parse(`{"title": "${WORDS}`);
    } catch (error) {
      syntax = error;
    }
    const refusal = parseRefusal(new ParseError("parse_failed", "m: structured output не является JSON", { cause: syntax }));
    expect(refusal).toEqual({ failure: "parse_failed", http_status: null, reason: null, called: true });
    expect(JSON.stringify(refusal)).not.toContain("Ерлан");
  });

  it("DeepSeek: status and code from its answer, the body left behind", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "test-key");
    const body = JSON.stringify({ error: { message: `Insufficient Balance for «${WORDS}»`, type: "unknown_error", param: null, code: "invalid_request_error" } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 402 })));
    const error = await callDeepSeek({ model: "deepseek-chat", messages: [{ role: "user", content: WORDS }], maxTokens: 10, timeoutMs: 1000 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ParseError);
    expect((error as Error).message).toBe("deepseek-chat: HTTP 402");
    const refusal = parseRefusal(error);
    expect(refusal).toEqual({ failure: "parse_failed", http_status: 402, reason: "invalid_request_error", called: true });
    expect(JSON.stringify(refusal)).not.toContain("Ерлан");
  });

  it("DeepSeek without its key says so", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    const error = await callDeepSeek({ model: "deepseek-chat", messages: [], maxTokens: 10, timeoutMs: 1000 }).catch((e: unknown) => e);
    expect(parseRefusal(error)).toEqual({ failure: "parse_failed", http_status: null, reason: "no_api_key", called: false });
  });
});

describe("called — whether the call left our server (the ceiling of failed calls counts these)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("a missing OpenAI key is our own stop, not a call", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const error = await transcribe(Buffer.from("x"), "audio/webm", {}, { primary: createProvider("openai-4o") }, NO_PAUSE).catch((e: unknown) => e);
    expect(sttRefusal(error)).toEqual({ failure: "stt_failed", http_status: null, reason: "no_api_key", called: false });
  });

  it("an answer the parser could not use was a call", () => {
    expect(parseRefusal(new ParseError("parse_failed", "m: ответ не уместился в max_tokens")).called).toBe(true);
  });

  it("no network to the provider — a connection that never opened — is not a call", async () => {
    const unreachable = (code: string) => new TypeError("fetch failed", { cause: Object.assign(new Error(`getaddrinfo ${code}`), { code }) });
    const offline: SttProvider = {
      name: "openai-4o",
      transcribe: async () => {
        throw unreachable("ENOTFOUND");
      },
    };
    const error = await transcribe(Buffer.from("x"), "audio/webm", {}, { primary: offline }, NO_PAUSE).catch((e: unknown) => e);
    // the reason still says what happened, for the log
    expect(sttRefusal(error)).toEqual({ failure: "stt_failed", http_status: null, reason: "ENOTFOUND", called: false });
    for (const code of ["ECONNREFUSED", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"]) {
      expect(parseRefusal(new ParseError("parse_failed", "m: вызов парсера не удался", { cause: new APIConnectionError({ cause: unreachable(code) }) })).called, code).toBe(false);
    }
    // a reset may come after the request went out: it still counts
    expect(parseRefusal(new ParseError("parse_failed", "m", { cause: new APIConnectionError({ cause: unreachable("ECONNRESET") }) })).called).toBe(true);
  });
});
