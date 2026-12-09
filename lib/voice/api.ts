import { ApiError, fetchWithin, postJson, readJson, RequestTimeout, SPEECH_TIMEOUT_MS } from "@/lib/api/client";

import type { PostprocessedEntity } from "../ai/postprocess";
import type { Entity } from "../ai/schema";

/**
 * Typed client for the four voice-pipeline routes (docs/BACKEND.md §2).
 * Every failure — HTTP, malformed body or a dead network — surfaces as VoiceApiError
 * with a code from docs/AI.md §11, so the store never has to inspect a Response.
 */

export type IngestSource = "voice" | "typed" | "shared";
export type AudioExt = "webm" | "m4a" | "mp4";
export type UploadContext = "director_input" | "task_message";

export type UploadUrlResponse = {
  audio_path: string;
  /** Empty when `stored`: there is nothing left to upload. */
  signed_url: string;
  token: string;
  /** Staging row of the director's recording (docs/DATABASE.md inbox_items). */
  inbox_id?: string | null;
  /** The object of this key is in Storage already — an earlier upload landed, its answer was lost. */
  stored?: boolean;
};

export type TranscribeResponse = {
  /**
   * null when the guard threw the words away (silence the model filled in, noise): the route
   * answers 200 with `code: "empty_transcript"`, so the audio is kept and nothing is parsed.
   */
  transcript: string | null;
  code?: "empty_transcript";
  /** which guard rule threw the words away (docs/AI.md §1) */
  guard?: string;
  audio_path: string;
  stt_provider: string;
  latency_ms: number;
  /** inbox_items row that carries the recording through the pipeline (DATABASE.md). */
  inbox_id?: string | null;
  /** Guard verdict: transcript is usable but smells off (docs/AI.md §1). */
  suspicious?: boolean;
};

export type ParseResponse = {
  entities: PostprocessedEntity[];
  transcript?: string;
  inbox_id?: string | null;
  suspicious?: boolean;
  /** The matcher caught «Кофе» before the model (D-79): an errand for the secretary, not an entity. */
  errand?: { code: string; label: string; note: string | null } | null;
};

export type TranscribeRequest = {
  audio_path: string;
  /** Only the director's dictation is transcribed; a thread's voice is kept as audio (D-66). */
  context: "director_input";
  client_request_id: string;
  /** Real recording length — the STT guard's density checks need it (docs/AI.md §1). */
  duration_ms?: number;
  /** The note dictated on «Заметки»: the route writes the transcript onto it (D-81). */
  note_id?: string;
};

export type ConfirmRequest = {
  client_request_id: string;
  source: IngestSource;
  audio_path: string | null;
  transcript: string;
  parsed_entities: Entity[];
  confirmed_entities: Entity[];
  /** D-38: override of the 08:00–21:00 delivery window, set by an explicit tap. */
  force_now?: boolean;
  inbox_id?: string;
  /** The note this batch grew out of: the RPC marks it converted (D-75 §5). */
  note_id?: string;
};

export type ConfirmResponse = {
  result: Record<string, unknown>;
  duplicate: boolean;
  /** No network at the tap: the batch waits on the phone and goes by itself (D-130). */
  queued?: boolean;
};

export class VoiceApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly body: unknown;

  constructor(code: string, status: number, body: unknown) {
    super(`voice api ${code} (${status})`);
    this.name = "VoiceApiError";
    this.code = code;
    this.status = status;
    this.body = body;
  }
}

/** The object of this key is in Storage already: an earlier attempt landed, its answer was lost. */
export function alreadyStored(error: unknown): boolean {
  if (!(error instanceof VoiceApiError) || error.code !== "upload_failed") return false;
  return error.status === 409 || /duplicate|already exists/i.test(JSON.stringify(error.body ?? ""));
}

function errorCodeOf(body: unknown, status: number): string {
  const error = (body as { error?: { code?: unknown } } | null)?.error;
  if (error && typeof error.code === "string") return error.code;
  if (status === 504) return "ai_timeout";
  if (status === 429) return "rate_limited";
  return "unknown";
}

/**
 * A step that got no answer in time (D-266): to the face it is a dead network — the phrase waits on
 * the phone (`code` «network») — but the replay counts it as a try, or a step the server hangs on
 * would be carried for ever.
 */
export function timedOut(error: unknown): boolean {
  return error instanceof VoiceApiError && error.body instanceof RequestTimeout;
}

/** No outbox: a phrase keeps itself on the phone (lib/voice/kept.ts) and comes back by its own replay. */
async function post<T>(path: string, payload: unknown, timeoutMs?: number): Promise<T> {
  try {
    return (await postJson(path, payload, { outbox: false, timeoutMs })) as T;
  } catch (error) {
    if (error instanceof ApiError) throw new VoiceApiError(errorCodeOf(error.body, error.status), error.status, error.body);
    // what is left is a dead network (NetworkError) or no answer in time (RequestTimeout)
    throw new VoiceApiError("network", 0, error);
  }
}

export interface VoiceApi {
  uploadUrl(input: {
    ext: AudioExt;
    context: UploadContext;
    client_request_id: string;
    /** The director's release, by the phone's clock (D-130): how long a kept phrase waited. */
    recorded_at?: string;
  }): Promise<UploadUrlResponse>;
  uploadAudio(input: { signed_url: string; blob: Blob; mime: string }): Promise<void>;
  transcribe(input: TranscribeRequest): Promise<TranscribeResponse>;
  parse(input: {
    transcript: string;
    audio_path: string | null;
    source: IngestSource;
    client_request_id: string;
    suspicious?: boolean;
    /** Chosen before speaking — stamped on the entities instead of guessed (D-84). */
    assignee_id?: string;
  }): Promise<ParseResponse>;
  confirm(input: ConfirmRequest): Promise<ConfirmResponse>;
}

export const voiceApi: VoiceApi = {
  uploadUrl: (input) => post<UploadUrlResponse>("/api/voice/upload-url", input),

  /** Straight to Storage by signed URL — the 4.5 MB Vercel body limit never applies (G.8). */
  async uploadAudio({ signed_url, blob, mime }) {
    // `stored` slot: the recording of this key is in Storage already (D-95)
    if (!signed_url) return;
    let res: Response;
    try {
      // a recording on a weak network takes a while; past this it is waited for on the phone
      res = await fetchWithin(signed_url, { method: "PUT", headers: { "content-type": mime, "x-upsert": "false" }, body: blob }, SPEECH_TIMEOUT_MS);
    } catch (cause) {
      throw new VoiceApiError("network", 0, cause);
    }
    if (!res.ok) throw new VoiceApiError("upload_failed", res.status, await readJson(res));
  },

  transcribe: (input) => post<TranscribeResponse>("/api/voice/transcribe", input, SPEECH_TIMEOUT_MS),
  parse: (input) => post<ParseResponse>("/api/voice/parse", input, SPEECH_TIMEOUT_MS),
  confirm: (input) => post<ConfirmResponse>("/api/voice/confirm", input),
};
