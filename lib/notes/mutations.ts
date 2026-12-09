"use client";

import { onlineManager, useMutation, useMutationState, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { toast } from "@/components/ui/Toast";
import { revertEdit, valuesBefore } from "@/lib/mindboard/offline";
import { nextPlaceIn } from "@/lib/mindboard/tree";
import { isNetworkError, NetworkError } from "@/lib/net";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { lowerFirst } from "@/lib/text/normalize";

import {
  claim,
  dropCreate,
  dropIfRefused,
  hasCreate,
  holdEdit,
  keepCreate,
  keepEdit,
  release,
  releaseEdit,
  requestReplay,
  settleEdit,
  type NoteFields,
} from "./pending";
import type { Json } from "@/lib/supabase/types";

import { noteKeys, type Note } from "./queries";

/**
 * Notes are soft-deleted (D-75 §7): «Отменить» in the toast must bring back the very
 * same row, audio and raw transcript included. Both helpers are plain functions, not
 * hooks — the toast that calls them lives in the ingest store, outside React. Both read the
 * database's answer (supabase-js hands an error back, it never throws one): a write that did
 * not land throws `noteFailureOf(...)` for the caller to take back what the screen shows (D-266).
 */

export async function softDeleteNotes(ids: string[], at: string = new Date().toISOString()): Promise<void> {
  if (ids.length === 0) return;
  const supabase = createBrowserSupabase();
  const { error, status } = await supabase.from("notes").update({ deleted_at: at }).in("id", ids);
  if (error) throw noteFailureOf(error, status);
}

export async function restoreNotes(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const supabase = createBrowserSupabase();
  const { error, status } = await supabase.from("notes").update({ deleted_at: null }).in("id", ids);
  if (error) throw noteFailureOf(error, status);
}

/**
 * Why a write that is not kept for later (the bin, its undo) did not land, in a few words: the
 * server's refusal, a server that did not answer, no network. Never «сохранил, отправлю сам» — these
 * writes are not kept on the phone.
 */
function whyNot(error: unknown): string {
  if (error instanceof NoteRefusal) return lowerFirst(error.words);
  if (error instanceof ServerHiccup) return "сервер не ответил";
  if (isNetworkError(error)) return "нет связи";
  return "не получилось";
}

/** «Не отменил: нет связи — заметки остались» — an undo the database did not take. */
export function undoFailedWords(error: unknown, rest = "заметки остались"): string {
  return `Не отменил: ${whyNot(error)} — ${rest}`;
}

/**
 * «Отменить» of «Записал 3 заметки» (the voice pipeline's toast, outside React): the notes go to the
 * bin; a write that did not land leaves them where they are and says so, with the same undo again.
 */
export async function undoRecordedNotes(ids: string[]): Promise<boolean> {
  try {
    await softDeleteNotes(ids);
    return true;
  } catch (error) {
    toast(undoFailedWords(error), { action: { label: "Повторить", onClick: () => void undoRecordedNotes(ids) }, lifetimeMs: 8000 });
    return false;
  }
}

type Me = { userId: string; companyId: string };

/**
 * The server did not answer this time (5xx, a gateway, an expired session the refresh did not cover,
 * a rate limit): not a refusal — like the network, the note stays on the phone and goes again (D-255).
 */
export class ServerHiccup extends NetworkError {
  constructor() {
    super("Сервер не ответил — сохранил, отправлю сам");
    this.name = "ServerHiccup";
  }
}

/**
 * The server refused a write for good. `message` keeps the server's own text — the branch rule is read
 * from it (`refusedBranch`); `words` is what the person reads, in Russian (principle 9).
 */
export class NoteRefusal extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    readonly words: string,
  ) {
    super(message);
    this.name = "NoteRefusal";
  }
}

/** A refusal in words; anything unknown is the generic line, never the database's English. */
export const NOTE_REFUSED = "Сервер не принял заметку";
const NOTE_REFUSALS: readonly [RegExp, string][] = [
  [/bad_parent/, "Доска изменилась — пункт не встал на место"],
  [/42501|row-level security|forbidden|permission denied/i, "Нет прав на эту заметку"],
  [/bad_board|23503|foreign key/i, "Этой доски уже нет"],
  [/23514|check constraint/i, "Заметка в таком виде не принимается"],
];

export function refusalWords(code: string | null | undefined, message: string): string {
  const said = `${code ?? ""} ${message}`;
  return NOTE_REFUSALS.find(([pattern]) => pattern.test(said))?.[1] ?? NOTE_REFUSED;
}

/** What a card says of a note the server refused for good (D-255): «Сервер не принял: этой доски уже нет». */
export function refusedLine(failure: string): string {
  return failure === NOTE_REFUSED ? failure : `Сервер не принял: ${lowerFirst(failure)}`;
}

/**
 * What a PostgREST answer means for a note: no network (`NetworkError`), the server did not answer
 * this time (`ServerHiccup`), or a refusal (`NoteRefusal`). `status` — the HTTP status supabase-js gives.
 */
export function noteFailureOf(error: { message: string; code?: string | null }, status: number): Error {
  if (isNetworkError(error) || status === 0) return new NetworkError();
  if (status >= 500 || status === 401 || status === 408 || status === 429) return new ServerHiccup();
  return new NoteRefusal(error.message, error.code ?? null, refusalWords(error.code, error.message));
}

/** What the person reads for a failed write of a note. */
export function failureWords(error: unknown): string {
  if (error instanceof NoteRefusal) return error.words;
  // our own words: a dead network, a server that did not answer
  if (error instanceof NetworkError) return error.message;
  return GENERIC_ERROR;
}

type NewNote = {
  id: string;
  text: string;
  client_request_id: string;
  audio_path?: string | null;
  inbox_item_id?: string | null;
  /** A point of a board (D-102). */
  board_id?: string | null;
  position?: number | null;
  /** A sub-point of a board (D-121). */
  parent_id?: string | null;
  /** A drawing of a board point (D-141, `lib/mindboard/sketch.ts`). */
  sketch?: Json | null;
};

/**
 * One insert under RLS, keyed by `client_request_id` (principle 7). A replay after a lost
 * response hits the unique index — the row is already there, so it is read back
 * instead of failing the tap that created it.
 */
export async function insertNote(me: Me, row: NewNote): Promise<Note> {
  const supabase = createBrowserSupabase();
  const { data, error, status } = await supabase
    .from("notes")
    .insert({ ...row, company_id: me.companyId, user_id: me.userId })
    .select("*")
    .single();
  if (!error) return data;
  if (error.code === "23505") {
    const again = await supabase.from("notes").select("*").eq("client_request_id", row.client_request_id).single();
    if (!again.error) return again.data;
    // the row is there; reading it back failed — the network or the server this time, or a refusal
    throw noteFailureOf(again.error, again.status);
  }
  throw noteFailureOf(error, status);
}

const GENERIC_ERROR = "Не получилось. Попробую ещё раз по тапу";
/** The same words on the phone and on the desk (D-177). */
const KEPT_OFFLINE = "Нет связи — сохранил, отправлю сам";
/** The server did not answer (or failed in a way that is not a refusal): kept the same way. */
const SERVER_KEPT = "Сервер не ответил — сохранил, отправлю сам";
/** The server's branch rule said no (D-121): the move is undone on screen too. */
const REFUSED_BRANCH = "Не получилось сложить ветку — вернул как было";
/**
 * The same, for a move made without network and refused when it finally went (D-121): the
 * point above was deleted, became a sub-point or got sub-points meanwhile. The screen takes
 * the move back and reads the board again.
 */
export const REFUSED_LATER = "Доска изменилась, пока не было связи — вернул пункт на место";
/** A move that waited this long (or began without network) is answered with `REFUSED_LATER`. */
const WAITED_MS = 10_000;

/**
 * The server refused a branch (`bad_parent`, D-121): not a point of this board, or one level
 * too deep. An `Error`, or the plain error object supabase-js hands back.
 */
export function refusedBranch(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : error && typeof error === "object" && "message" in error
        ? String((error as { message: unknown }).message)
        : "";
  return /bad_parent/.test(message);
}

/**
 * A sub-point whose point is still only on the phone (D-121): the server refuses it until the
 * point lands. That is not a failure — it waits like a thought without network: retried on
 * the network's beat, then left to the replay, which always sends the point first.
 */
export class WaitsForPoint extends NetworkError {
  constructor() {
    super("Подпункт ждёт свой пункт");
    this.name = "WaitsForPoint";
  }
}

/**
 * A sub-point the server will never take under its point: the point became a sub-point or
 * left the board on another device meanwhile. The words are not lost — they land as a point.
 */
export const BRANCH_AS_POINT = "Пункт изменился на другом устройстве — записал подпункт отдельным пунктом";

/** After the last point of the board as the cache has it: where a refused sub-point lands. */
export function lastPointPlace(queryClient: QueryClient, userId: string, boardId: string | null | undefined): number {
  const rows = (queryClient.getQueryData<Note[]>(noteKeys.mine(userId)) ?? []).filter((note) => note.board_id === (boardId ?? null) && note.deleted_at === null);
  return nextPlaceIn(rows, null);
}

/**
 * An edit of a row the server does not have yet: its create was handed to the replay (a dead
 * network after the retries). The update touches no row and says nothing — the edit must not
 * settle then, or the replay lands the old words. It stays on the phone and the replay, which
 * sends creates before edits, writes it right after the row lands.
 */
export class WaitsForRow extends Error {
  constructor() {
    super("Правка ждёт свою строку");
    this.name = "WaitsForRow";
  }
}

/**
 * One update of one row; a row that is still only in the replay's hands answers `WaitsForRow`.
 * Written — or refused for good (the row is gone and nothing waits to create it).
 */
export async function writeNoteFields(id: string, fields: NoteFields): Promise<void> {
  const supabase = createBrowserSupabase();
  const { data, error, status } = await supabase.from("notes").update(fields).eq("id", id).select("id");
  if (error) throw noteFailureOf(error, status);
  if ((data ?? []).length === 0 && (await hasCreate(id))) throw new WaitsForRow();
}

/**
 * Creates and edits of notes run one after another (TanStack `scope`): an edit made
 * while its note is still on its way must not reach the server before the note does.
 */
const SERIAL = { id: "notes" };

function keyOf(userId: string) {
  return noteKeys.mine(userId);
}

/** A row the cache has not seen goes on top; a known one is replaced in place. */
export function upsertCached(queryClient: QueryClient, userId: string, row: Note) {
  queryClient.setQueryData<Note[]>(keyOf(userId), (rows) => {
    const list = rows ?? [];
    return list.some((note) => note.id === row.id)
      ? list.map((note) => (note.id === row.id ? row : note))
      : [row, ...list];
  });
}

/** Optimistic edit of one row; what the row held before is the way back on a refusal. */
function patch(queryClient: QueryClient, userId: string, id: string, fields: Partial<Note>): Partial<Note> {
  const key = keyOf(userId);
  const was = valuesBefore(queryClient.getQueryData<Note[]>(key)?.find((note) => note.id === id), fields);
  queryClient.setQueryData<Note[]>(key, (rows) =>
    (rows ?? []).map((note) => (note.id === id ? { ...note, ...fields } : note)),
  );
  return was;
}

function rollback(queryClient: QueryClient, userId: string, snapshot: Note[] | undefined) {
  if (snapshot) queryClient.setQueryData<Note[]>(keyOf(userId), snapshot);
}

function fail(error: unknown) {
  toast(refusedBranch(error) ? REFUSED_BRANCH : failureWords(error));
}

/**
 * Kept on the phone rather than dropped: no network, a server that did not answer, or a failure that
 * is not the server's refusal — the replay sends it again and counts real refusals (D-255).
 */
function keptThrough(error: unknown): boolean {
  return isNetworkError(error) || !(error instanceof NoteRefusal);
}

/**
 * Typing on the notes screen is already a note: the parser has nothing to decide here,
 * so the row goes straight through PostgREST. It is on screen from the tap — id and
 * idempotency key are minted on the client, a tap without network lands once later.
 */
export function useCreateNote(me: Me | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: ["notes", "create"],
    scope: SERIAL,
    mutationFn: async (row: NewNote) => {
      try {
        return await insertNote(me as Me, row);
      } catch (error) {
        // a sub-point typed under a point that has not left the phone yet (D-121): with the
        // network up the replay sends the point now, and the next retry lands this one
        if (row.parent_id && refusedBranch(error) && (await hasCreate(row.parent_id))) {
          if (onlineManager.isOnline()) requestReplay();
          throw new WaitsForPoint();
        }
        if (row.parent_id && refusedBranch(error) && me) {
          const note = await insertNote(me, { ...row, parent_id: null, position: lastPointPlace(queryClient, me.userId, row.board_id) });
          toast(BRANCH_AS_POINT);
          return note;
        }
        throw error;
      }
    },
    onMutate: async (row) => {
      if (!me) return;
      const now = new Date().toISOString();
      // on the phone first: a tab closed before the insert lands must not lose the thought (D-95);
      // while this mutation owns it (even paused offline), the replay leaves it alone
      claim(row.id);
      void keepCreate({
        id: row.id,
        userId: me.userId,
        companyId: me.companyId,
        crid: row.client_request_id,
        text: row.text,
        createdAt: now,
        audio: null,
        audioPath: null,
        inboxId: null,
        boardId: row.board_id ?? null,
        position: row.position ?? null,
        parentId: row.parent_id ?? null,
        sketch: row.sketch ?? null,
      });
      await queryClient.cancelQueries({ queryKey: keyOf(me.userId) });
      upsertCached(queryClient, me.userId, {
        company_id: me.companyId,
        user_id: me.userId,
        raw_transcript: null,
        audio_path: null,
        inbox_item_id: null,
        pinned: false,
        board_id: null,
        position: null,
        parent_id: null,
        done_at: null,
        converted_task_id: null,
        converted_announcement_id: null,
        converted_at: null,
        deleted_at: null,
        remind_at: null,
        reminded_at: null,
        sketch: null,
        created_at: now,
        updated_at: now,
        ...row,
      });
    },
    onSuccess: (row) => {
      void dropCreate(row.id);
      if (me) upsertCached(queryClient, me.userId, row);
    },
    onError: (error, row) => {
      // a dead network after all retries, or a server that did not answer: the note stays on
      // screen and on the phone, the replay sends it later (a sub-point — right after its point)
      if (keptThrough(error)) {
        if (!(error instanceof WaitsForPoint)) toast(isNetworkError(error) && !(error instanceof ServerHiccup) ? KEPT_OFFLINE : SERVER_KEPT);
        return;
      }
      void dropCreate(row.id);
      if (me) queryClient.setQueryData<Note[]>(keyOf(me.userId), (rows) => (rows ?? []).filter((note) => note.id !== row.id));
      fail(error);
    },
    onSettled: (_data, _error, row) => {
      release(row.id);
    },
  });
}

const UPDATE_KEY = ["notes", "update"] as const;

/**
 * Text (autosave), «Закрепить» and «Напомнить», a tick, a place, a branch — the last writer
 * wins, as on any note app. The fields are kept on the phone until the server has them
 * (D-95). A refusal takes back this edit only — the fields of this row that still show it —
 * and reads the notes again: a move made without network may meet a board that changed
 * meanwhile (D-121), and the screen must show the board as it is, not as it was at the tap.
 */
export function useUpdateNote(me: { userId: string } | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: UPDATE_KEY,
    scope: SERIAL,
    mutationFn: ({ id, ...fields }: { id: string } & NoteFields) => writeNoteFields(id, fields),
    onMutate: async ({ id, ...fields }) => {
      // this mutation answers for these fields until it settles: the replay leaves them alone
      holdEdit(id);
      if (!me) return undefined;
      void keepEdit(me.userId, id, fields);
      await queryClient.cancelQueries({ queryKey: keyOf(me.userId) });
      // a new time rings again: the cache says so before the trigger does
      const shown: Partial<Note> = "remind_at" in fields ? { ...fields, reminded_at: null } : fields;
      return { shown, was: patch(queryClient, me.userId, id, shown), at: Date.now(), offline: !onlineManager.isOnline() };
    },
    onSuccess: (_data, { id, ...fields }) => {
      void settleEdit(id, fields);
    },
    onError: (error, { id, ...fields }, context) => {
      // the edit stays on screen and on the phone; the replay writes it later
      if (isNetworkError(error) && !(error instanceof ServerHiccup)) {
        toast(KEPT_OFFLINE);
        return;
      }
      // the row is still on its way: the edit waits on the phone and goes right after it
      if (error instanceof WaitsForRow) {
        if (onlineManager.isOnline()) requestReplay();
        return;
      }
      // a server that did not answer is not a refusal: the typed words stay, the replay writes them
      if (keptThrough(error)) {
        toast(SERVER_KEPT);
        return;
      }
      void settleEdit(id, fields);
      if (me && context) {
        queryClient.setQueryData<Note[]>(keyOf(me.userId), (rows) => (rows ? revertEdit(rows, id, context.shown, context.was) : rows));
        void queryClient.invalidateQueries({ queryKey: keyOf(me.userId) });
      }
      const waited = context !== undefined && (context.offline || Date.now() - context.at > WAITED_MS);
      if (refusedBranch(error) && waited) toast(REFUSED_LATER);
      else fail(error);
    },
    onSettled: (_data, _error, { id }) => {
      releaseEdit(id);
    },
  });
}

export type SaveState = "idle" | "saving" | "offline";

/** How the text of one note is doing on its way to the server — the receipt under the editor. */
export function useNoteSaveState(id: string): SaveState {
  const states = useMutationState({
    filters: { mutationKey: UPDATE_KEY, status: "pending" },
    select: (mutation) => ({
      id: (mutation.state.variables as { id?: string } | undefined)?.id,
      paused: mutation.state.isPaused,
    }),
  });
  const mine = states.filter((state) => state.id === id);
  if (mine.length === 0) return "idle";
  return mine.some((state) => state.paused) ? "offline" : "saving";
}

/** The toast of a delete: what happened, and the way back. */
export type DeleteWords = { done: string; undo: string };

const DELETE_WORDS: DeleteWords = { done: "Удалил · в корзине", undo: "Отменить" };

const instant = (iso: string | null) => (iso ? Date.parse(iso) : Number.NaN);

/**
 * Soft delete (D-75 §7): the row moves to the bin at once, «Отменить» in the toast
 * brings it back. The bin keeps it after the toast is gone (D-81). A point of a board takes
 * its live sub-points along — one UPDATE, the server's trigger stamps the branch with the
 * same time (D-121); the cache hides them at once instead of waiting for Realtime. `at` —
 * the time to stamp, so the phone and the server agree on it to the millisecond; `words` —
 * this delete's own toast («Пункт и 2 подпункта в корзине»).
 */
export function useDeleteNote(me: { userId: string } | undefined, words: DeleteWords = DELETE_WORDS) {
  const queryClient = useQueryClient();
  const restore = useRestoreNote(me);

  return useMutation({
    mutationFn: async ({ id, at }: { id: string; at?: string; words?: DeleteWords }) => {
      const supabase = createBrowserSupabase();
      const { error, status } = await supabase.from("notes").update({ deleted_at: at ?? new Date().toISOString() }).eq("id", id);
      if (error) throw noteFailureOf(error, status);
    },
    onMutate: async ({ id, at }) => {
      // a note the server refused for good is given up with it: its kept copy would never land (D-255)
      void dropIfRefused(id);
      if (!me) return undefined;
      const key = keyOf(me.userId);
      await queryClient.cancelQueries({ queryKey: key });
      const snapshot = queryClient.getQueryData<Note[]>(key);
      const stamp = at ?? new Date().toISOString();
      queryClient.setQueryData<Note[]>(key, (rows) =>
        (rows ?? []).map((note) =>
          note.id === id || (note.parent_id === id && note.deleted_at === null) ? { ...note, deleted_at: stamp } : note,
        ),
      );
      return { snapshot };
    },
    onSuccess: (_data, { id, words: said = words }) => {
      toast(said.done, {
        action: { label: said.undo, onClick: () => restore.mutate({ id }) },
      });
    },
    onError: (error, _input, context) => {
      if (me && context) rollback(queryClient, me.userId, context.snapshot);
      fail(error);
    },
  });
}

/**
 * «Вернуть» from the bin, and «Отменить» of a delete: the same row, audio included. A point
 * brings back exactly the sub-points that went with it (the same `deleted_at`); a sub-point
 * back without its point comes back as a point where its point stood — the server's rules
 * (D-121), drawn by the cache before Realtime confirms them.
 */
export function useRestoreNote(me: { userId: string } | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      const supabase = createBrowserSupabase();
      const { error, status } = await supabase.from("notes").update({ deleted_at: null }).eq("id", id);
      if (error) throw noteFailureOf(error, status);
    },
    onMutate: async ({ id }) => {
      if (!me) return undefined;
      const key = keyOf(me.userId);
      await queryClient.cancelQueries({ queryKey: key });
      const snapshot = queryClient.getQueryData<Note[]>(key);
      const rows = snapshot ?? [];
      const row = rows.find((note) => note.id === id);
      const went = instant(row?.deleted_at ?? null);
      const point = row?.parent_id ? rows.find((note) => note.id === row.parent_id) : undefined;
      const alone = Boolean(row?.parent_id) && (!point || point.deleted_at !== null || point.parent_id !== null);
      queryClient.setQueryData<Note[]>(key, (list) =>
        (list ?? []).map((note) => {
          if (note.id === id) return { ...note, deleted_at: null, ...(alone ? { parent_id: null, position: point?.position ?? note.position } : {}) };
          if (note.parent_id === id && note.deleted_at !== null && instant(note.deleted_at) === went) return { ...note, deleted_at: null };
          return note;
        }),
      );
      return { snapshot };
    },
    onError: (error, _input, context) => {
      if (me && context) rollback(queryClient, me.userId, context.snapshot);
      fail(error);
    },
  });
}

/** A bin the database did not take: the notes are back on screen and the person hears why. */
export function binFailedWords(error: unknown): string {
  return `Не убрал в корзину: ${whyNot(error)}`;
}

/**
 * Several notes to the bin as one write, not one per note (the desk's «В корзину · N», a note laid
 * out on a board): the cache shows it at once; a write the database did not take puts the notes back
 * on screen, says why and reads the notes again (D-266). Returns their way back — «Отменить» of the
 * toast, the same rows again — which waits for the bin's own write, so the two never land in the
 * wrong order; an undo that did not land puts them back in the bin on screen and says so.
 */
export function useBinNotes(me: { userId: string } | undefined): (ids: ReadonlySet<string>) => () => void {
  const queryClient = useQueryClient();
  const userId = me?.userId;
  return useCallback(
    (ids: ReadonlySet<string>) => {
      if (!userId || ids.size === 0) return () => {};
      const key = keyOf(userId);
      const mark = (deleted_at: string | null) => queryClient.setQueryData<Note[]>(key, (rows) => (rows ?? []).map((note) => (ids.has(note.id) ? { ...note, deleted_at } : note)));
      const refetch = () => void queryClient.invalidateQueries({ queryKey: key });
      const stamp = new Date().toISOString();
      mark(stamp);
      const binned = softDeleteNotes([...ids], stamp).then(
        () => true,
        (error: unknown) => {
          mark(null);
          refetch();
          toast(binFailedWords(error));
          return false;
        },
      );
      return () => {
        mark(null);
        void binned.then(async (landed) => {
          // nothing went to the bin: nothing to bring back
          if (!landed) return;
          try {
            await restoreNotes([...ids]);
          } catch (error) {
            mark(stamp);
            refetch();
            toast(undoFailedWords(error, "заметки в корзине"));
          }
        });
      };
    },
    [userId, queryClient],
  );
}

/**
 * «Удалить навсегда» and «Очистить корзину» — the only hard delete of a note, and only
 * from the bin. The recording stays in the voice bucket: storage retention is D-18's.
 */
export function usePurgeNotes(me: { userId: string } | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ ids }: { ids: string[] }) => {
      if (ids.length === 0) return;
      const supabase = createBrowserSupabase();
      const { error, status } = await supabase.from("notes").delete().in("id", ids).not("deleted_at", "is", null);
      if (error) throw noteFailureOf(error, status);
    },
    onMutate: async ({ ids }) => {
      if (!me) return undefined;
      const key = keyOf(me.userId);
      await queryClient.cancelQueries({ queryKey: key });
      const snapshot = queryClient.getQueryData<Note[]>(key);
      const gone = new Set(ids);
      queryClient.setQueryData<Note[]>(key, (rows) => (rows ?? []).filter((note) => !gone.has(note.id)));
      return { snapshot };
    },
    onError: (error, _input, context) => {
      if (me && context) rollback(queryClient, me.userId, context.snapshot);
      fail(error);
    },
  });
}
