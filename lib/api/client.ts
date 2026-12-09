"use client";

import { NetworkError } from "@/lib/net";
import { dequeue, endCall, enqueue, noteTurnedDown, release, startCallInTurn, wasErased } from "@/lib/outbox";

import { fetchWithin, REQUEST_TIMEOUT_MS, RequestTimeout, SILENT_SERVER, SLOW_SERVER } from "./deadline";

/** What a failed call shows when the server said nothing a person can read. */
export const GENERIC_ERROR = "Не получилось. Попробую ещё раз по тапу";

export type ApiErrorBody = { error?: { code?: string; message_ru?: string } };

const SESSION_GONE = "Сессия истекла. Войдите заново";

export { fetchWithin, REQUEST_TIMEOUT_MS, RequestTimeout, SPEECH_TIMEOUT_MS } from "./deadline";

/** A refusal of a route: its message is what the person reads, the rest is for the caller to branch on. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    /** The route's `error.code`, null when it gave none. */
    readonly code: string | null,
    message: string,
    /** The whole answer — some routes ride extra fields beside `error` (docs/BACKEND.md §0). */
    readonly body: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** What a call says when «Стереть и выйти» erased its tap on this device. */
export const ERASED_WORDS = "Стёрто на этом устройстве — не отправил";

/**
 * A call whose tap «Стереть и выйти» erased while it was still on its way (D-266): it is not sent,
 * nor kept again. A refusal of the device itself — not a dead network, not a server failure — so no
 * caller tries it again, puts it back into a queue or keeps its words for «Повторить».
 */
export class ErasedCall extends ApiError {
  constructor() {
    super(410, "erased", ERASED_WORDS, null);
    this.name = "ErasedCall";
  }
}

export type PostOptions = {
  /**
   * Keep the call in the persisted outbox when the network is dead (default). Off for a call about
   * «now» that must not land later — a visitor at the desk, a voice phrase with its own keeping.
   */
  outbox?: boolean;
  /** The outbox key when the payload carries no `client_request_id`. */
  key?: string;
  /** The words of a dead network (thrown as NetworkError). */
  offline?: string;
  /** The words of a refusal the server gave none for. */
  fallback?: string;
  /** How long to wait for the answer (REQUEST_TIMEOUT_MS; SPEECH_TIMEOUT_MS for the speech routes). */
  timeoutMs?: number;
  /** A task's move: the status it was tapped from, kept with it in the outbox (`OutboxEntry.from`). */
  from?: string | null;
};

/** The JSON body of an answer; null when it has none or it is not JSON. */
export async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * POST a JSON body to a route of ours. The answer's JSON body on success (null when there is none);
 * a dead network — or no answer within `timeoutMs` (RequestTimeout) — throws NetworkError (and waits
 * in the outbox), a refusal throws ApiError, and a dead session goes to /login — the one 401 rule of
 * the client.
 */
export async function postJson(path: string, payload: unknown, options: PostOptions = {}): Promise<unknown> {
  const { outbox = true } = options;
  // the idempotency key doubles as the outbox key: a replay after a reload is the same call
  const key =
    options.key ?? (payload as { client_request_id?: string } | null)?.client_request_id ?? `${path}:${Date.now()}`;
  const offline = options.offline ?? "Нет связи. Отправлю, как появится";
  const from = options.from ? { from: options.from } : {};
  // a task's calls go in the order of the taps: not before an earlier one of the task is answered —
  // neither the first try nor a retry; a tap «Стереть и выйти» erased meanwhile does not go (D-266)
  if (outbox) {
    const turn = startCallInTurn({ id: key, path, payload, ...from });
    // free to go: on the wire in this very tick, nothing comes between
    if (!(typeof turn === "boolean" ? turn : await turn)) throw new ErasedCall();
  }
  let res: Response;
  try {
    res = await fetchWithin(
      path,
      {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      },
      options.timeoutMs ?? REQUEST_TIMEOUT_MS,
      // the network is there, the server is silent: «нет связи» would not be true (D-266)
      outbox ? SILENT_SERVER : SLOW_SERVER,
    );
  } catch (error) {
    // erased while this try was on its way: not kept again, not tried again
    if (outbox && wasErased(key)) {
      endCall(key);
      throw new ErasedCall();
    }
    const timedOut = error instanceof RequestTimeout;
    if (outbox) {
      // the mutation pauses and resumes when the network is back (QueryProvider, networkMode
      // offlineFirst); the persisted copy survives a closed tab and replays on the next start.
      // A tap fresh out of its «Отменить» window waited there unseen; now it really waits (D-139).
      // A call that timed out may still land on the server: its replay is the same key, a duplicate.
      // Which of the two it waits for is kept: the queue's line says «сервер не отвечает» for it
      enqueue({ id: key, path, payload, ...(timedOut ? { failed: "server" as const } : {}), ...from });
      release(key);
      // off the wire only once kept: a later call of its task never finds it gone unanswered (D-266)
      endCall(key);
    }
    if (timedOut) throw outbox ? new RequestTimeout(SILENT_SERVER, true) : error;
    throw new NetworkError(offline);
  }
  if (outbox) {
    endCall(key);
    // not taken (a refusal, a failure): said before the queue lets it go — no «Отправил» for it (D-266)
    if (!res.ok) noteTurnedDown();
    dequeue(key);
  }

  const body = await readJson(res);
  if (res.ok) return body;
  // …and a failure of it is nobody's to keep for «Повторить» any more
  if (outbox && wasErased(key)) throw new ErasedCall();
  const error = (body as ApiErrorBody | null)?.error;
  if (res.status === 401 && typeof window !== "undefined") {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload on purpose: drop every client cache of the dead session
    window.location.assign(`${window.location.origin}/login`);
    throw new ApiError(401, error?.code ?? "unauthorized", SESSION_GONE, body);
  }
  throw new ApiError(res.status, error?.code ?? null, error?.message_ru ?? options.fallback ?? GENERIC_ERROR, body);
}
