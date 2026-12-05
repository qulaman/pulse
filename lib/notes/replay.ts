"use client";

import { onlineManager, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";

import { toast } from "@/components/ui/Toast";
import { isNetworkError } from "@/lib/net";
import { useReplayRounds } from "@/lib/offline/rounds";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { pluralRu } from "@/lib/tasks/status-text";
import { alreadyStored, voiceApi, VoiceApiError } from "@/lib/voice/api";
import { extForMime } from "@/lib/voice/recorder";

import { parentsFirst } from "@/lib/mindboard/branch";
import { insertBoard, upsertBoardCached } from "@/lib/mindboard/mutations";
import { withoutBranch } from "@/lib/mindboard/offline";

import { lowerFirst } from "@/lib/text/normalize";

import { BRANCH_AS_POINT, insertNote, lastPointPlace, NOTE_REFUSED, NoteRefusal, noteFailureOf, refusalWords, refusedBranch, REFUSED_LATER, upsertCached } from "./mutations";
import {
  claim,
  dropBoard,
  dropCreate,
  editHeld,
  hasCreate,
  listBoards,
  listCreates,
  listEdits,
  onReplayRequest,
  patchCreate,
  refuseBoard,
  refuseCreate,
  release,
  settleEdit,
  subscribePending,
  type PendingBoard,
  type PendingCreate,
  type PendingEdit,
} from "./pending";
import { noteKeys, type Note } from "./queries";

type Me = { userId: string; companyId: string };

/** No network, or a server that did not answer this time (a lost session, a rate limit): keep it for the next round. */
export function isTransient(error: unknown): boolean {
  if (isNetworkError(error)) return true;
  return (
    error instanceof VoiceApiError &&
    (error.code === "network" || error.code === "rate_limited" || error.status === 0 || error.status === 401 || error.status === 429 || error.status >= 500)
  );
}

/** The words a refusal is kept with, in Russian: ours for the database's refusals, the route's own for the recording's upload. */
export function refusalOf(error: unknown): string {
  if (error instanceof NoteRefusal) return error.words;
  if (error instanceof VoiceApiError) {
    const said = (error.body as { error?: { message_ru?: unknown } } | null)?.error?.message_ru;
    return typeof said === "string" && said ? said : "Сервер не принял запись";
  }
  return NOTE_REFUSED;
}

/**
 * Whether a board's insert was refused for good. `insertBoard` (lib/mindboard) turns every answer that
 * is the server not answering this time — no network, 5xx, a gateway, an expired session, a rate
 * limit — into `NetworkError`, so whatever else it throws is a refusal, in words the base chose or in
 * words nobody foresaw (a column the schema cache lacks, a value too long): counted, and given up after
 * a few rounds. Read as «no answer», an unknown refusal ended every round at that board and kept every
 * note behind it on the phone for good (D-255). `refusalWords` only picks the words.
 */
export function boardRefused(error: unknown): boolean {
  return !isTransient(error);
}

/** One round: what landed, and what the server refused for good in it, as «заметку — этой доски уже нет» (D-255). */
export type RoundResult = { sent: number; failed: string[] };

/** «заметку — этой доски уже нет», «доску «План»»: what was given up, with the reason when it is known. */
export function givenUp(what: string, words: string): string {
  return words === NOTE_REFUSED ? what : `${what} — ${lowerFirst(words)}`;
}

/**
 * Storage first, then the row (принцип 5). Every step is keyed by the capture, so a
 * retry resumes where the last one broke and a replay of what landed changes nothing.
 */
export async function deliverCreate(me: Me, entry: PendingCreate): Promise<Note> {
  let audioPath = entry.audioPath;
  let inboxId = entry.inboxId;
  if (entry.audio && !audioPath) {
    const slot = await voiceApi.uploadUrl({ ext: extForMime(entry.audio.mime), context: "director_input", client_request_id: entry.crid });
    try {
      await voiceApi.uploadAudio({ signed_url: slot.signed_url, blob: entry.audio.blob, mime: entry.audio.mime });
    } catch (error) {
      if (!alreadyStored(error)) throw error;
    }
    audioPath = slot.audio_path;
    inboxId = slot.inbox_id ?? null;
    entry.audioPath = audioPath;
    entry.inboxId = inboxId;
    await patchCreate(entry.id, { audioPath, inboxId });
  }
  const note = await insertNote(me, {
    id: entry.id,
    text: entry.text,
    client_request_id: entry.crid,
    audio_path: audioPath,
    inbox_item_id: inboxId,
    board_id: entry.boardId ?? null,
    position: entry.position ?? null,
    parent_id: entry.parentId ?? null,
    sketch: entry.sketch ?? null,
  });
  await dropCreate(entry.id);
  return note;
}

/** The words of a recorded note; the route writes them onto the row itself. Null — none heard, or no answer. */
export async function fetchWords(note: Note, durationMs?: number): Promise<string | null> {
  if (!note.audio_path) return null;
  try {
    const res = await voiceApi.transcribe({
      audio_path: note.audio_path,
      context: "director_input",
      client_request_id: note.client_request_id ?? crypto.randomUUID(),
      note_id: note.id,
      ...(durationMs ? { duration_ms: durationMs } : {}),
    });
    // the guard answers 200 with no transcript when the audio held no speech
    return typeof res.transcript === "string" && res.transcript.trim() ? res.transcript : null;
  } catch {
    return null;
  }
}

/** The cache learns the words at once (Realtime confirms) — unless the director typed into the empty note meanwhile. */
export function applyWords(queryClient: QueryClient, userId: string, noteId: string, words: string): void {
  const current = queryClient.getQueryData<Note[]>(noteKeys.mine(userId))?.find((row) => row.id === noteId);
  if (current && current.text.trim() === "") upsertCached(queryClient, userId, { ...current, text: words, raw_transcript: words });
}

/**
 * Notes whose words the replay is fetching right now: the card says «Распознаю…» for them,
 * as it does for the dictaphone's own — not «Не расслышал» for the three seconds of STT.
 */
let hearing: ReadonlySet<string> = new Set();
const hearingListeners = new Set<() => void>();
const NOBODY: ReadonlySet<string> = new Set();

function markHearing(id: string, on: boolean) {
  const next = new Set(hearing);
  if (on) next.add(id);
  else next.delete(id);
  hearing = next;
  for (const listener of hearingListeners) listener();
}

function subscribeHearing(listener: () => void) {
  hearingListeners.add(listener);
  return () => {
    hearingListeners.delete(listener);
  };
}

export function useReplayHearing(): ReadonlySet<string> {
  return useSyncExternalStore(
    subscribeHearing,
    () => hearing,
    () => NOBODY,
  );
}

/**
 * One round: the boards, then the notes, oldest first (a sub-point right after its point),
 * then the edits. The first dead network ends the round — the rest waits for the next one.
 */
async function sendRound(me: Me, queryClient: QueryClient): Promise<RoundResult> {
  let sent = 0;
  const failed: string[] = [];
  const done = () => ({ sent, failed });
  /** Boards still only on the phone after this round's try: their points wait for them. */
  const boardsBehind = new Set<string>();
  // boards first: a point cannot land on a board the server has not seen (D-102)
  for (const board of await listBoards(me.userId)) {
    try {
      const row = await insertBoard(me, { id: board.id, title: board.title, client_request_id: board.crid });
      upsertBoardCached(queryClient, me.userId, row);
      await dropBoard(board.id);
    } catch (error) {
      if (!boardRefused(error)) return done();
      // refused: counted; given up after a few rounds — the person is told, and its points, kept with
      // their words, then say themselves that the board is not there (D-255)
      const words = await refuseBoard(board.id, refusalWords(null, error instanceof Error ? error.message : String(error)));
      if (words) {
        await dropBoard(board.id);
        failed.push(givenUp(`доску «${board.title}»`, words === "Нет прав на эту заметку" ? "Нет прав на эту доску" : words));
      } else boardsBehind.add(board.id);
    }
  }
  // a sub-point goes after its point, whatever the clocks said (D-121)
  const creates = parentsFirst(await listCreates(me.userId));
  const behind = new Set<string>();
  let asPoints = 0;
  for (const entry of creates) {
    // its point did not land in this round (sent by someone else right now, or refused), its board
    // is still on the phone, or the server refused it for good and it waits for the person: the
    // server would refuse it now — it waits (a refusal is counted only for itself)
    if ((entry.parentId && behind.has(entry.parentId)) || (entry.boardId && boardsBehind.has(entry.boardId)) || entry.failure) {
      behind.add(entry.id);
      continue;
    }
    // the dictaphone or a create mutation is sending this one right now
    if (!claim(entry.id)) {
      behind.add(entry.id);
      continue;
    }
    const landed = async (note: Note) => {
      upsertCached(queryClient, me.userId, note);
      sent += 1;
      if (entry.audio && note.text.trim() === "") {
        markHearing(note.id, true);
        const words = await fetchWords(note, entry.audio.durationMs);
        markHearing(note.id, false);
        if (words) applyWords(queryClient, me.userId, note.id, words);
      }
    };
    /** Refused again: counted, and given up with the server's words after a few rounds. */
    const refused = async (error: unknown) => {
      behind.add(entry.id);
      const words = await refuseCreate(entry.id, refusalOf(error));
      if (words) failed.push(givenUp("заметку", words));
    };
    try {
      await landed(await deliverCreate(me, entry));
    } catch (error) {
      if (isTransient(error)) return done();
      if (entry.parentId && refusedBranch(error) && !(await hasCreate(entry.parentId))) {
        // its point is on the server but no point of this board any more (it became a
        // sub-point, or moved, on another device): asked again every round it would be
        // refused forever — the words land as a point instead (D-121)
        const position = lastPointPlace(queryClient, me.userId, entry.boardId);
        await patchCreate(entry.id, { parentId: null, position });
        try {
          await landed(await deliverCreate(me, { ...entry, parentId: null, position }));
          if (asPoints === 0) toast(BRANCH_AS_POINT);
          asPoints += 1;
        } catch (again) {
          if (isTransient(again)) return done();
          await refused(again);
        }
      } else {
        // the server refused this one: it stays on the phone — after a few rounds the card says why, with «Удалить»
        await refused(error);
      }
    } finally {
      release(entry.id);
    }
  }
  const supabase = createBrowserSupabase();
  let refused = false;
  for (const edit of await listEdits(me.userId)) {
    // this tab's own mutation is writing these fields right now: it answers for them
    if (editHeld(edit.id)) continue;
    const { data, error, status } = await supabase.from("notes").update(edit.fields).eq("id", edit.id).select("id");
    // no network, or a server that did not answer this time (D-255): the edit stays for the next round
    if (error && isTransient(noteFailureOf(error, status))) return done();
    // its row has not landed yet (refused this round, or sent by another tab right now): an
    // update of nothing is no answer — the edit waits for the next round
    if (!error && (data ?? []).length === 0 && (await hasCreate(edit.id))) continue;
    if (error && refusedBranch(error)) {
      // a move made without network met a board that changed meanwhile (D-121): the move is
      // refused, the text and the tick owed with it still go
      refused = true;
      const rest = withoutBranch(edit.fields);
      if (rest) {
        const again = await supabase.from("notes").update(rest).eq("id", edit.id);
        if (again.error && isTransient(noteFailureOf(again.error, again.status))) return done();
      }
    }
    // written, or refused for good (the note is gone): either way nothing is owed any more
    await settleEdit(edit.id, edit.fields);
  }
  if (refused) {
    // the screen drew the move at the tap: the board as the server has it, and a word why
    void queryClient.invalidateQueries({ queryKey: noteKeys.mine(me.userId) });
    toast(REFUSED_LATER);
  }
  return done();
}

let running: Promise<RoundResult> | null = null;
/** Somebody asked for a round while one was running: what they kept may be past its reading. */
let again = false;

/**
 * Send what the phone kept (`sendRound`). One round per tab at a time; a call during a round
 * gets that round's promise and one more round right after it — a sub-point kept a moment
 * after the round read the phone must not wait for the next beat.
 */
export function flushPendingNotes(me: Me, queryClient: QueryClient): Promise<RoundResult> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    const total: RoundResult = { sent: 0, failed: [] };
    try {
      do {
        again = false;
        const round = await sendRound(me, queryClient);
        total.sent += round.sent;
        total.failed.push(...round.failed);
      } while (again && onlineManager.isOnline());
      return total;
    } finally {
      running = null;
    }
  })();
  return running;
}

/**
 * The replay of kept notes, for the whole director app (mounted in the layout): on
 * start, when the network is back, when the app comes to the front, and on a slow beat
 * while something still waits. A note dictated at a site without signal lands by
 * itself the moment the phone finds one — on whatever screen the director is.
 */
export function useNotesReplay(me: Me | undefined) {
  const queryClient = useQueryClient();
  const userId = me?.userId;
  const companyId = me?.companyId;

  useReplayRounds(
    async (alive) => {
      if (!userId || !companyId) return;
      // flushPendingNotes keeps its own lock: a round asked for while one runs makes it go again
      const { sent, failed } = await flushPendingNotes({ userId, companyId }, queryClient);
      if (!alive()) return;
      if (sent > 0) toast(`Отправил ${sent} ${pluralRu(sent, ["заметку", "заметки", "заметок"])}, что ждали связи`);
      // given up after a few refusals: said once, the card keeps saying it with «Удалить» (D-255)
      if (failed.length > 0) toast(`Сервер не принял ${failed[0]}${failed.length > 1 ? ` и ещё ${failed.length - 1}` : ""}`, { lifetimeMs: 8_000 });
    },
    // a sub-point waits for its point with the network up (D-121): both go now
    { on: userId && companyId ? `${userId}/${companyId}` : null, extra: onReplayRequest },
  );
}

export type PendingState = { creates: PendingCreate[]; edits: PendingEdit[]; boards: PendingBoard[] };

const NOTHING: PendingState = { creates: [], edits: [], boards: [] };

/** What waits on the phone for this author — the «ждёт связи» cards and the edits laid over the feed. */
export function usePendingNotes(userId: string | undefined): PendingState {
  const [state, setState] = useState<PendingState>(NOTHING);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    const read = async () => {
      const [creates, edits, boards] = await Promise.all([listCreates(userId), listEdits(userId), listBoards(userId)]);
      if (alive) setState(creates.length === 0 && edits.length === 0 && boards.length === 0 ? NOTHING : { creates, edits, boards });
    };
    void read();
    const off = subscribePending(() => void read());
    return () => {
      alive = false;
      off();
    };
  }, [userId]);
  return userId ? state : NOTHING;
}
