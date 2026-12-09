/**
 * Why a paid AI provider said no, for the call log (`ai_logs.raw_response`) and the server log
 * (D-266): the HTTP status and the provider's own short code — `insufficient_quota`,
 * `invalid_api_key`, `overloaded_error`, `INVALID_AUTH` — enough to tell «пополнить счёт» from
 * «подождать пять минут» without the provider's dashboard. Never the provider's message: it may
 * quote the key («Incorrect API key provided: sk-…») or the words that were said.
 */

/** A code fit to keep: one short machine word, nothing a sentence or a key fragment could be. */
const TOKEN = /^[A-Za-z0-9_.-]{1,64}$/;

function token(value: unknown): string | null {
  return typeof value === "string" && TOKEN.test(value) ? value : null;
}

function at(value: unknown, path: string[]): unknown {
  let node = value;
  for (const key of path) {
    if (!node || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return node;
}

/**
 * Where each provider keeps its code in an error body: OpenAI and DeepSeek `error.code` /
 * `error.type`, Anthropic `error.type` (inside `{ type: "error", error: { type } }`), Deepgram
 * `err_code`, ElevenLabs `detail.status`.
 */
const CODE_PATHS = [["error", "code"], ["error", "type"], ["err_code"], ["detail", "status"], ["code"], ["type"]];

/** The provider's machine code out of an already parsed error body; null when none is fit to keep. */
function codeIn(json: unknown): string | null {
  for (const path of CODE_PATHS) {
    const code = token(at(json, path));
    if (code) return code;
  }
  return null;
}

/** The provider's machine code out of its error body text; undefined when there is none fit to keep. */
export function refusalCode(body: string): string | undefined {
  try {
    return codeIn(JSON.parse(body)) ?? undefined;
  } catch {
    return undefined;
  }
}

export type ProviderRefusal = {
  /** Our code: `stt_http`, `stt_timeout`, `stt_failed`, `parse_failed`, `parse_refused`. */
  failure: string;
  /** The provider's HTTP status; null when no answer came (a timeout, a dead network). */
  http_status: number | null;
  /** The provider's short code, else the network's (`ECONNRESET`), else `timeout`; null — none known. */
  reason: string | null;
  /**
   * The call left our server for the provider: what the separate ceiling of failed calls counts
   * (lib/ai/budget.ts). False when our server stopped before it — a missing key, a connection that
   * never opened (no network to the provider), an error of ours that never reached a provider.
   */
  called: boolean;
};

/** Our own refusal before any call: the provider's key is not set. */
export const NO_API_KEY = "no_api_key";

/**
 * Network codes of a connection that never opened (no name, no route, refused): the provider got
 * nothing and bills nothing. A reset or a timeout may come after the request went out, so they count.
 */
const NOT_REACHED = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "ENETDOWN", "UND_ERR_CONNECT_TIMEOUT"]);

/**
 * The refusal out of what a call threw. Our errors wrap the provider's (SttError → SttError →
 * the provider's error → the network's; ParseError → the SDK's APIError), so the chain of
 * `cause` is walked down; the deepest of our codes wins, the first status and code found win.
 */
function providerRefusal(error: unknown, ours: string, fallback: string): ProviderRefusal {
  let failure = fallback;
  let httpStatus: number | null = null;
  let reason: string | null = null;
  let networkCode: string | null = null;
  let timedOut = false;
  let oursSeen = false;
  let notReached = false;
  let node: unknown = error;
  for (let depth = 0; depth < 8 && node && typeof node === "object"; depth += 1) {
    const link = node as { code?: unknown; status?: unknown; reason?: unknown; type?: unknown; error?: unknown; name?: unknown; message?: unknown; cause?: unknown };
    if (typeof link.code === "string" && link.code.startsWith(ours)) {
      failure = link.code;
      oursSeen = true;
    } else networkCode ??= token(link.code);
    if (typeof link.code === "string" && NOT_REACHED.has(link.code)) notReached = true;
    if (httpStatus === null && typeof link.status === "number") httpStatus = link.status;
    // our own `reason`, an SDK error's `type`, or the code inside the body it carries
    reason ??= token(link.reason) ?? token(link.type) ?? (link.error && typeof link.error === "object" && !(link.error instanceof Error) ? codeIn(link.error) : null);
    // a fetch cut by AbortSignal.timeout, or the Anthropic SDK's own «Request timed out.»
    if (link.name === "TimeoutError" || (typeof link.message === "string" && /^Request timed out/.test(link.message))) timedOut = true;
    node = link.cause;
  }
  const said = reason ?? networkCode ?? (timedOut ? "timeout" : null);
  // our error around the call (a model's refusal, an answer off the schema) or any trace of the
  // provider or the network means the call went out; a missing key, a connection that never
  // opened (the provider got nothing) or a stray error did not
  const called = said !== NO_API_KEY && !(notReached && httpStatus === null) && (oursSeen || httpStatus !== null || networkCode !== null || timedOut);
  return { failure, http_status: httpStatus, reason: said, called };
}

/** Out of what `transcribe()` threw (lib/ai/stt.ts). */
export function sttRefusal(error: unknown): ProviderRefusal {
  return providerRefusal(error, "stt_", "stt_failed");
}

/** Out of what `parseTranscript()` threw (lib/ai/parse.ts). */
export function parseRefusal(error: unknown): ProviderRefusal {
  return providerRefusal(error, "parse_", "parse_failed");
}
