import { alreadyStored, timedOut, VoiceApiError, type VoiceApi } from "./api";
import { claimPhrase, dropPhrase, listPhrases, patchPhrase, releasePhrase, type KeptPhrase } from "./kept";
import { extForMime } from "./recorder";

/**
 * The replay of kept phrases (D-130): a phrase nobody is carrying — the app died on the way,
 * the network went at the release, the director threw the cards in a lift — is carried on
 * from the step it got to, under the keys minted at the tap (principle 7): the recording to
 * Storage, the words, the cards. The cards wait for the director's tap (D-36: nothing is sent
 * by itself); a batch he already threw goes to the server as it was thrown.
 *
 * A phrase is not carried for ever (D-266): every try the server failed (5xx, «долго думаю», «слишком
 * часто», no answer in time) counts, and after MAX_TRIES of them — or once the phrase is a day old —
 * it stops and waits for the director as «не разобрана», with the face's ways out (повторить,
 * написать, сделать задачей). A stuck phrase does not hold the ones after it: the round goes on.
 * Only a dead network ends the round, and it costs no try.
 */

/** Give up on a step the server keeps refusing (4xx) after this many tries: the director decides. */
export const MAX_ATTEMPTS = 3;
/** Every failed try counts, a refusal or a failure of the server: past this the director decides. */
export const MAX_TRIES = 8;
/** A phrase older than this is not carried any more: it waits for the director as it is. */
export const MAX_PHRASE_AGE_MS = 24 * 3_600_000;

/** What a phrase the replay gave up on says when it comes back to the face (an IngestErrorCode). */
const GAVE_UP = "unknown";
const GAVE_UP_WORDS = "Не разобрана: сервер долго не отвечал. Запись цела — повторите или напишите текстом";
const TOO_OLD_WORDS = "Не разобрана: пролежала на телефоне больше суток. Запись цела — повторите или напишите текстом";
const GAVE_UP_BATCH_WORDS = "Не отправлено: сервер долго не отвечал — проверьте и отправьте ещё раз";
/** A batch thrown a day ago: its deadlines may have passed — the cards come back to be looked at. */
const TOO_OLD_BATCH_WORDS = "Не отправлено: пролежало на телефоне больше суток — проверьте и отправьте ещё раз";

/** No network, or a server that did not answer this time: the phrase waits for the next round. */
export function isTransient(error: unknown): boolean {
  if (!(error instanceof VoiceApiError)) return true; // a throw we cannot read is not a verdict
  return (
    error.code === "network" ||
    error.status === 0 ||
    error.status >= 500 ||
    error.code === "rate_limited" ||
    error.code === "ai_timeout"
  );
}

/** A dead network — no try was made: the round ends and nothing is counted. */
export function isOffline(error: unknown): boolean {
  if (timedOut(error)) return false;
  if (!(error instanceof VoiceApiError)) return false;
  return error.code === "network" || error.status === 0;
}

/** Older than a day by the phone's clock (`createdAt`, the release). */
export function isTooOld(phrase: Pick<KeptPhrase, "createdAt">, now: number = Date.now()): boolean {
  const at = Date.parse(phrase.createdAt);
  return Number.isFinite(at) && now - at > MAX_PHRASE_AGE_MS;
}

export type ReplayDeps = {
  api: VoiceApi;
  patch: typeof patchPhrase;
  drop: typeof dropPhrase;
};

export type Outcome =
  /** The batch is on the server. */
  | "sent"
  /** The phrase waits for the director: its cards, or a failure. */
  | "ready";

/**
 * Carry one phrase as far as it can go without the director. Throws what the network or the
 * server threw; the round decides whether that is «later» or «ask the director».
 */
export async function advance(start: KeptPhrase, deps: ReplayDeps): Promise<Outcome> {
  let phrase = start;
  const step = async (patch: Parameters<typeof patchPhrase>[1]) => {
    phrase = (await deps.patch(phrase.id, patch)) ?? { ...phrase, ...patch };
  };

  if (phrase.stage === "recorded") {
    if (!phrase.audioPath) {
      if (!phrase.audio) {
        await step({ failure: { code: "upload_failed" } });
        return "ready";
      }
      // the release by the phone's clock: the server counts how long the phrase waited (D-130)
      const slot = await deps.api.uploadUrl({ ext: extForMime(phrase.audio.mime), context: "director_input", client_request_id: phrase.crid, recorded_at: phrase.createdAt });
      try {
        await deps.api.uploadAudio({ signed_url: slot.signed_url, blob: phrase.audio.blob, mime: phrase.audio.mime });
      } catch (error) {
        if (!alreadyStored(error)) throw error;
      }
      await step({ audioPath: slot.audio_path, inboxId: slot.inbox_id ?? phrase.inboxId });
    }
    const res = await deps.api.transcribe({
      audio_path: phrase.audioPath as string,
      context: "director_input",
      client_request_id: phrase.crid,
      ...(phrase.audio ? { duration_ms: phrase.audio.durationMs } : {}),
    });
    const words = typeof res.transcript === "string" ? res.transcript : "";
    if (res.code === "empty_transcript" || !words.trim()) {
      // nothing was said: the director learns it from the pill, the audio stays in Storage
      await step({ failure: { code: "empty_transcript" }, inboxId: res.inbox_id ?? phrase.inboxId });
      return "ready";
    }
    await step({
      transcript: phrase.address ? `${phrase.address}${words}` : words,
      inboxId: res.inbox_id ?? phrase.inboxId,
      suspicious: res.suspicious ?? false,
      stage: "heard",
    });
  }

  if (phrase.stage === "heard") {
    // said into the secretary's desk: the words are the request, no parser (D-99)
    if (phrase.toSecretary) {
      await step({ stage: "parsed" });
      return "ready";
    }
    let entities: KeptPhrase["entities"] = [];
    let errand: KeptPhrase["errand"] = null;
    try {
      const res = await deps.api.parse({
        transcript: phrase.transcript,
        audio_path: phrase.audioPath,
        source: phrase.source,
        client_request_id: phrase.crid,
        ...(phrase.suspicious ? { suspicious: true } : {}),
        ...(phrase.pinned ? { assignee_id: phrase.pinned.id } : {}),
      });
      entities = res.entities ?? [];
      errand = res.errand ?? null;
      if (res.inbox_id) await step({ inboxId: res.inbox_id });
    } catch (error) {
      // «не берусь разобрать» is the «nothing found» card, not a failure (as on the face)
      if (!(error instanceof VoiceApiError && error.code === "parse_refused")) throw error;
    }
    await step({ stage: "parsed", entities, parsedEntities: entities, errand });
    return "ready";
  }

  if (phrase.stage === "sending" && phrase.confirm) {
    await deps.api.confirm(phrase.confirm);
    await deps.drop(phrase.id);
    return "sent";
  }

  return "ready";
}

/**
 * A try that did not get through: counted; the director decides once the server has refused it a
 * few times (4xx, MAX_ATTEMPTS), or failed it MAX_TRIES times in all. A refused batch goes back at
 * once. True — the phrase now waits for the director.
 */
async function failedTry(phrase: KeptPhrase, error: unknown, deps: ReplayDeps): Promise<boolean> {
  const attempts = phrase.attempts + 1;
  const body = error instanceof VoiceApiError ? (error.body as { error?: { message_ru?: unknown } } | null) : null;
  const message = typeof body?.error?.message_ru === "string" ? body.error.message_ru : undefined;
  if (isTransient(error)) {
    // the server failed or kept quiet, it did not say no: only the count of tries ends it
    if (attempts < MAX_TRIES) {
      await deps.patch(phrase.id, { attempts });
      return false;
    }
    // its own words when it gave some (the day's limit of recognitions), else «сервер долго не отвечал»
    await deps.patch(phrase.id, { attempts, failure: { code: GAVE_UP, message: message ?? (phrase.stage === "sending" ? GAVE_UP_BATCH_WORDS : GAVE_UP_WORDS) } });
    return true;
  }
  const code = error instanceof VoiceApiError ? error.code : "unknown";
  // a refused batch does not get better by itself: its cards go back to the director at once
  const final = phrase.stage === "sending" || attempts >= MAX_ATTEMPTS || attempts >= MAX_TRIES;
  await deps.patch(phrase.id, final ? { attempts, failure: { code, ...(message ? { message } : {}) } } : { attempts });
  return final;
}

export type RoundResult = { sent: number; ready: KeptPhrase[] };

/**
 * One round over the phone's phrases, oldest first. A dead network ends the round — the rest waits
 * for the next one; any other failure counts a try on its phrase and the round goes on to the next.
 * A phrase a day old is not carried: it waits for the director. `skip` — phrases somebody else
 * carries (the face, another tab).
 */
export async function replayRound(
  userId: string,
  deps: ReplayDeps,
  options: { lock?: <T>(id: string, work: () => Promise<T>) => Promise<T | "busy">; now?: number } = {},
): Promise<RoundResult> {
  const result: RoundResult = { sent: 0, ready: [] };
  const lock = options.lock ?? (async (_id, work) => work());
  const readyNow = async (id: string) => {
    const now = (await listPhrases(userId)).find((p) => p.id === id);
    if (now) result.ready.push(now);
  };
  for (const phrase of await listPhrases(userId)) {
    // waits for the director: nothing to carry
    if (phrase.failure || phrase.stage === "parsed") continue;
    // the face holds it right now (the live pipeline), or this tab's last round still does
    if (!claimPhrase(phrase.id)) continue;
    try {
      // a day on the phone: what it says may be stale — the director looks at it, nothing goes by itself
      if (isTooOld(phrase, options.now)) {
        await deps.patch(phrase.id, { failure: { code: GAVE_UP, message: phrase.stage === "sending" ? TOO_OLD_BATCH_WORDS : TOO_OLD_WORDS } });
        await readyNow(phrase.id);
        continue;
      }
      const outcome = await lock(phrase.id, () => advance(phrase, deps));
      if (outcome === "sent") result.sent += 1;
      else if (outcome === "ready") await readyNow(phrase.id);
    } catch (error) {
      if (isOffline(error)) return result;
      if (await failedTry(phrase, error, deps)) await readyNow(phrase.id);
    } finally {
      releasePhrase(phrase.id);
    }
  }
  return result;
}

/**
 * Two tabs of the app must not carry one phrase at once (STT and the parser would be paid
 * twice): a Web Lock per phrase where the browser has them, nothing where it does not — the
 * server still dedupes the batch by its key.
 */
export async function withPhraseLock<T>(id: string, work: () => Promise<T>): Promise<T | "busy"> {
  const locks = typeof navigator !== "undefined" ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (!locks?.request) return work();
  return locks.request(`pulse-phrase-${id}`, { ifAvailable: true }, async (held) => (held ? work() : "busy"));
}
