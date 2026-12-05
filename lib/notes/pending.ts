"use client";

import { useSyncExternalStore } from "react";

import { idbStore } from "@/lib/offline/idb";
import type { Json } from "@/lib/supabase/types";

/**
 * Notes that have not reached the server yet, kept on the phone (D-95, принцип 5): a
 * thought dictated or typed without network, and an edit made without it. IndexedDB,
 * not localStorage — a recording is a Blob. What lives here survives a closed tab and
 * a PWA the system killed; `lib/notes/replay.ts` sends it once the network is back,
 * under the keys minted at the tap, so a replay of something that did land is harmless.
 *
 * Every call degrades to «nothing kept» where IndexedDB is missing (private mode, an
 * old WebView): the caller then keeps the in-memory path it had before.
 */

export type PendingAudio = { blob: Blob; mime: string; durationMs: number };

/** A note born on the phone: the same id and key it will have on the server. */
export type PendingCreate = {
  id: string;
  userId: string;
  companyId: string;
  /** client_request_id of the row, and of the recording's storage object. */
  crid: string;
  text: string;
  createdAt: string;
  audio: PendingAudio | null;
  /** Set once the recording is in Storage — a retry does not upload it again. */
  audioPath: string | null;
  inboxId: string | null;
  /** A point of a board (D-102): the board and the place on it. Absent in entries kept before boards. */
  boardId?: string | null;
  position?: number | null;
  /** A sub-point (D-121): the point it hangs under; its position is among its siblings. */
  parentId?: string | null;
  /** A drawing of a board point (D-141): kept on the phone with the line until it lands. */
  sketch?: Json | null;
} & Refusals;

/**
 * How the server answered the replay of an entry that is not the network (D-255): the rounds it was
 * refused in, and — once given up after `MAX_NOTE_ATTEMPTS` — its words. A note given up stays on the
 * phone, the card says why and offers «Удалить»: the words or the recording are never dropped silently.
 * Absent in entries kept before attempts were counted.
 */
export type Refusals = { attempts?: number; failure?: string | null };

/** A refusal the server keeps giving is given up after this many rounds — and the person is told. */
export const MAX_NOTE_ATTEMPTS = 3;

/** The entry after one more refusal: counted, and given up with these words once the count is reached. */
export function afterRefusal(entry: Refusals, words: string): Required<Refusals> {
  const attempts = (entry.attempts ?? 0) + 1;
  return { attempts, failure: attempts >= MAX_NOTE_ATTEMPTS ? words : null };
}

/** A board born on the phone (D-102): it must reach the server before its points do. */
export type PendingBoard = {
  id: string;
  userId: string;
  companyId: string;
  crid: string;
  title: string;
  createdAt: string;
} & Refusals;

export type NoteFields = {
  text?: string;
  pinned?: boolean;
  remind_at?: string | null;
  done_at?: string | null;
  position?: number;
  /** A point moved under another one, or back to the top of its board (D-121). */
  parent_id?: string | null;
  /** «Дорисовать» (D-141): the drawing as a whole, the last one wins like the text. */
  sketch?: Json | null;
};

/** The fields of one note still owed to the server, merged — the latest value of each wins. */
export type PendingEdit = { id: string; userId: string; fields: NoteFields; at: number };

const CREATES = "creates";
const EDITS = "edits";
const BOARDS = "boards";
/** The phones' database — its name, version and stores never change (lib/offline/idb.ts). */
const db = idbStore("pulse-notes", 2, [CREATES, EDITS, BOARDS]);

const { run, changed } = db;

/** The screen redraws its «ждёт связи» cards when the store changes. */
export const subscribePending: (listener: () => void) => () => void = db.subscribe;

/* --------------------------------------------------------------- refusals */

/**
 * Notes the server refused for good, id → its words, as the last reads of the phone saw them: a card
 * says «Сервер не принял» without asking IndexedDB itself (`useKeptFailure`).
 */
let failed: ReadonlyMap<string, string> = new Map();
const failedListeners = new Set<() => void>();

function setFailed(next: ReadonlyMap<string, string>): void {
  failed = next;
  for (const listener of failedListeners) listener();
}

function learnFailures(entries: readonly { id: string; failure?: string | null }[]): void {
  let next: Map<string, string> | null = null;
  for (const entry of entries) {
    if (!entry.failure || failed.get(entry.id) === entry.failure) continue;
    next ??= new Map(failed);
    next.set(entry.id, entry.failure);
  }
  if (next) setFailed(next);
}

function forgetFailure(id: string): void {
  if (!failed.has(id)) return;
  const next = new Map(failed);
  next.delete(id);
  setFailed(next);
}

function subscribeFailed(listener: () => void): () => void {
  failedListeners.add(listener);
  return () => {
    failedListeners.delete(listener);
  };
}

/** The server's words for a note it refused for good (D-255); null — it is not refused (or not known to be). */
export function useKeptFailure(id: string): string | null {
  return useSyncExternalStore(
    subscribeFailed,
    () => failed.get(id) ?? null,
    () => null,
  );
}

/* ---------------------------------------------------------------- creates */

/** Keep a new note on the phone. False — nothing was kept (no IndexedDB here). */
export async function keepCreate(entry: PendingCreate): Promise<boolean> {
  const { ok } = await run(CREATES, "readwrite", (store) => store.put(entry));
  if (ok) changed();
  return ok;
}

export async function patchCreate(id: string, fields: Partial<Pick<PendingCreate, "audioPath" | "inboxId" | "text" | "parentId" | "position">>): Promise<void> {
  const current = await run<PendingCreate | undefined>(CREATES, "readonly", (store) => store.get(id));
  if (!current.value) return;
  await run(CREATES, "readwrite", (store) => store.put({ ...current.value, ...fields }));
}

/** The row is on the server (or the director gave the recording up): the phone forgets it. */
export async function dropCreate(id: string): Promise<void> {
  const { ok } = await run(CREATES, "readwrite", (store) => store.delete(id));
  if (ok) {
    forgetFailure(id);
    changed();
  }
}

/**
 * The server refused this note again (not the network): one more round counted; past
 * `MAX_NOTE_ATTEMPTS` it is given up with these words. Returns them once it is — null while it still goes.
 */
export async function refuseCreate(id: string, words: string): Promise<string | null> {
  const current = await run<PendingCreate | undefined>(CREATES, "readonly", (store) => store.get(id));
  if (!current.value) return null;
  const next = afterRefusal(current.value, words);
  const { ok } = await run(CREATES, "readwrite", (store) => store.put({ ...current.value, ...next }));
  if (!ok || !next.failure) return null;
  learnFailures([{ id, failure: next.failure }]);
  changed();
  return next.failure;
}

/** Deleting a note the server refused for good: its kept copy goes too — it can never land. */
export async function dropIfRefused(id: string): Promise<void> {
  const { value } = await run<PendingCreate | undefined>(CREATES, "readonly", (store) => store.get(id));
  if (value?.failure) await dropCreate(id);
}

/** Is this note still only on the phone — e.g. the point a sub-point waits for (D-121)? */
export async function hasCreate(id: string): Promise<boolean> {
  const { value } = await run<PendingCreate | undefined>(CREATES, "readonly", (store) => store.get(id));
  return value !== undefined;
}

/** What this author still owes the server, oldest first. */
export async function listCreates(userId: string): Promise<PendingCreate[]> {
  const { value } = await run<PendingCreate[]>(CREATES, "readonly", (store) => store.getAll());
  const list = (value ?? []).filter((entry) => entry.userId === userId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  learnFailures(list);
  return list;
}

/* ----------------------------------------------------------------- boards */

/** Keep a new board on the phone until the server has it. False — nothing was kept. */
export async function keepBoard(entry: PendingBoard): Promise<boolean> {
  const { ok } = await run(BOARDS, "readwrite", (store) => store.put(entry));
  if (ok) changed();
  return ok;
}

export async function dropBoard(id: string): Promise<void> {
  const { ok } = await run(BOARDS, "readwrite", (store) => store.delete(id));
  if (ok) changed();
}

/** The server refused this board again: one more round counted. Returns its words once it is given up. */
export async function refuseBoard(id: string, words: string): Promise<string | null> {
  const current = await run<PendingBoard | undefined>(BOARDS, "readonly", (store) => store.get(id));
  if (!current.value) return null;
  const next = afterRefusal(current.value, words);
  await run(BOARDS, "readwrite", (store) => store.put({ ...current.value, ...next }));
  return next.failure;
}

/** Boards this author still owes the server, oldest first. */
export async function listBoards(userId: string): Promise<PendingBoard[]> {
  const { value } = await run<PendingBoard[]>(BOARDS, "readonly", (store) => store.getAll());
  return (value ?? []).filter((entry) => entry.userId === userId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/* ------------------------------------------------------------------ edits */

/** Remember fields of a note that are on their way; merged over what was already owed. */
export async function keepEdit(userId: string, id: string, fields: NoteFields): Promise<void> {
  const current = await run<PendingEdit | undefined>(EDITS, "readonly", (store) => store.get(id));
  const merged: PendingEdit = { id, userId, fields: { ...current.value?.fields, ...fields }, at: Date.now() };
  const { ok } = await run(EDITS, "readwrite", (store) => store.put(merged));
  if (ok) changed();
}

/**
 * A write of these values landed: each field is settled only if it still holds the value
 * that was written — a newer edit of the same field stays owed.
 */
/**
 * A field written is the field owed: by value — a drawing (D-141) comes back from IndexedDB as
 * a copy, never the same object.
 */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return typeof a === "object" && a !== null && typeof b === "object" && b !== null && JSON.stringify(a) === JSON.stringify(b);
}

export async function settleEdit(id: string, written: NoteFields): Promise<void> {
  const current = await run<PendingEdit | undefined>(EDITS, "readonly", (store) => store.get(id));
  if (!current.value) return;
  const rest: NoteFields = { ...current.value.fields };
  for (const key of Object.keys(written) as (keyof NoteFields)[]) {
    if (sameValue(rest[key], written[key])) delete rest[key];
  }
  const { ok } = Object.keys(rest).length === 0
    ? await run(EDITS, "readwrite", (store) => store.delete(id))
    : await run(EDITS, "readwrite", (store) => store.put({ ...current.value, fields: rest }));
  if (ok) changed();
}

export async function listEdits(userId: string): Promise<PendingEdit[]> {
  const { value } = await run<PendingEdit[]>(EDITS, "readonly", (store) => store.getAll());
  return (value ?? []).filter((entry) => entry.userId === userId).sort((a, b) => a.at - b.at);
}

/* ------------------------------------------------------------- the person */

/** How many notes and boards this person still owes the server — the sign-out question counts them (D-130). */
export async function countKeptNotes(userId: string): Promise<number> {
  const [creates, edits, boards] = await Promise.all([listCreates(userId), listEdits(userId), listBoards(userId)]);
  return new Set([...creates.map((entry) => entry.id), ...edits.map((entry) => entry.id), ...boards.map((entry) => entry.id)]).size;
}

/** «Стереть и выйти» (D-130 §9): nothing of the person's notes stays on this device — words, recordings, boards. */
export async function forgetKeptNotes(userId: string): Promise<void> {
  const [creates, edits, boards] = await Promise.all([listCreates(userId), listEdits(userId), listBoards(userId)]);
  await Promise.all([
    ...creates.map((entry) => run(CREATES, "readwrite", (store) => store.delete(entry.id))),
    ...edits.map((entry) => run(EDITS, "readwrite", (store) => store.delete(entry.id))),
    ...boards.map((entry) => run(BOARDS, "readwrite", (store) => store.delete(entry.id))),
  ]);
  for (const entry of creates) forgetFailure(entry.id);
  changed();
}

/* ----------------------------------------------------------------- claims */

/**
 * One sender per note at a time inside this tab: the dictaphone delivering a recording
 * and the replay must not both upload and transcribe it (the server would dedupe the
 * row, but STT would be paid twice).
 */
export function claim(id: string): boolean {
  return db.claim(id);
}

export function release(id: string): void {
  db.release(id);
}

/**
 * Edits of a note this tab's own mutation is writing right now (even paused without
 * network): the replay leaves them to it — the same fields must not be sent twice, and a
 * refusal must be answered once, by the one who knows what the screen showed before.
 */
const writing = new Map<string, number>();

export function holdEdit(id: string): void {
  writing.set(id, (writing.get(id) ?? 0) + 1);
}

export function releaseEdit(id: string): void {
  const left = (writing.get(id) ?? 1) - 1;
  if (left > 0) writing.set(id, left);
  else writing.delete(id);
}

export function editHeld(id: string): boolean {
  return writing.has(id);
}

/* ----------------------------------------------------------------- replay */

const replayAsks = new Set<() => void>();

/** The replay of the app (lib/notes/replay.ts) listens: something on the phone can go right now. */
export function onReplayRequest(listener: () => void): () => void {
  replayAsks.add(listener);
  return () => {
    replayAsks.delete(listener);
  };
}

/**
 * «Send what waits, now» — a sub-point said under a point that is still on the phone, with
 * the network up (D-121): the replay sends the point and the sub-point right after it,
 * instead of leaving both to the next beat.
 */
export function requestReplay(): void {
  for (const listener of replayAsks) listener();
}
