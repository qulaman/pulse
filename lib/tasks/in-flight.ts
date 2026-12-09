"use client";

import { useMutationState, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { SILENT_SERVER, type CallState } from "@/lib/api/deadline";
import { stateOfCall, subscribeOutbox, turnsWaiting, waitingCalls } from "@/lib/outbox";
import type { TaskStatus } from "./status-text";

/** The key every move of a task (`useTransition`) runs under: the screens ask by it what is still on its way. */
export const TRANSITION_KEY = ["tasks", "transition"] as const;

type MoveVariables = { taskId?: string; toStatus?: TaskStatus; alsoMove?: { taskId?: string; status?: TaskStatus } };

/** A move of a task the server has not answered yet: where it goes, and how its way stands. */
export type MoveWay = { to: TaskStatus; state: CallState };

/**
 * …whose task it is, and where the server's read may still have the task while the move has not landed
 * (`HeldMove.from`, lib/tasks/task-cache.ts): where it was tapped from; null — not known.
 */
export type MoveOnTheWay = MoveWay & { taskId: string; from: readonly TaskStatus[] | null };

/** Where a move's tasks stood at the tap: its call's `onMutate` keeps it (useTransition, lib/tasks/mutations.ts). */
export type MoveStart = { from?: TaskStatus | null; alsoFrom?: TaskStatus | null };

/** A move's call of this session on its way, as the mutation cache holds it. */
export type CallOnTheWay = { variables: unknown; state: CallState; start?: MoveStart };

/** A call the outbox keeps (lib/outbox.ts): a move, when it is a task's transition; `from` — where it was tapped from. */
export type KeptCall = { path: string; payload: unknown; failed?: "server"; from?: string };

const TRANSITION_PATH = /^\/api\/tasks\/([^/]+)\/transition$/;

/** A move of a task put over an earlier one: the server's read may still show where either started. */
function put(moves: Map<string, MoveOnTheWay>, taskId: string, to: TaskStatus, state: CallState, from: TaskStatus | null | undefined) {
  const earlier = moves.get(taskId);
  const starts = !from ? null : !earlier ? [from] : earlier.from ? [...new Set([...earlier.from, from])] : null;
  moves.set(taskId, { taskId, to, state, from: starts });
}

/**
 * The moves of tasks the server has not answered yet, one a task, the later over the earlier (D-266):
 * what the outbox keeps — a call that outlived its tries, a tap of an earlier session — and over it the
 * calls of this session still on their way (in flight, waiting for the network, waiting out a silent
 * server). The one source of a move's words on the card (`useMoveWay`) and of where the task stands in
 * every list and on its screen meanwhile (`withOverlays`, lib/tasks/task-cache.ts): a fresh read of a
 * server that has not taken the move yet does not put the task back, nor its old keys under the finger.
 * Pure.
 */
export function movesOnTheWay(calls: readonly CallOnTheWay[], kept: readonly KeptCall[]): Map<string, MoveOnTheWay> {
  const moves = new Map<string, MoveOnTheWay>();
  for (const call of kept) {
    const taskId = TRANSITION_PATH.exec(call.path)?.[1];
    const to = (call.payload as { to_status?: unknown } | null)?.to_status;
    // a kept call waits for the network — or for the server it got no answer from
    if (taskId && typeof to === "string") put(moves, taskId, to as TaskStatus, call.failed === "server" ? "silent" : "offline", call.from as TaskStatus | undefined);
  }
  for (const call of calls) {
    const move = call.variables as MoveVariables | undefined;
    if (!move?.taskId || !move.toStatus) continue;
    put(moves, move.taskId, move.toStatus, call.state, call.start?.from);
    // the head's accept moves his own task up with it (D-223): the same call, the same way
    const also = move.alsoMove;
    if (also?.taskId && also.status) put(moves, also.taskId, also.status, call.state, call.start?.alsoFrom);
  }
  return moves;
}

/** The moves on their way now (`movesOnTheWay`), for the caches: this session's calls and the outbox's. */
export function movesNow(queryClient: QueryClient): MoveOnTheWay[] {
  const cache = queryClient.getMutationCache();
  const all = cache.getAll();
  const calls = cache
    .findAll({ mutationKey: TRANSITION_KEY, status: "pending" })
    // a move waiting for an earlier call of its task stands as that call does (`stateOfCall`, D-266)
    .map((mutation): CallOnTheWay => ({ variables: mutation.state.variables, state: stateOfCall(mutation, all), start: mutation.state.context as MoveStart | undefined }));
  return [...movesOnTheWay(calls, waitingCalls()).values()];
}

/** The move of this task the outbox keeps, as one word — `to|state`, "" for none: a plain string the screen compares. */
function keptMoveOf(taskId: string | null | undefined): string {
  const move = taskId ? movesOnTheWay([], waitingCalls()).get(taskId) : undefined;
  return move ? `${move.to}|${move.state}` : "";
}

/**
 * The move of this task still on its way — tapped, and the server has not answered yet; null when
 * none is. The lists show the move at the tap, and the words that say it happened («Отказ отправлен
 * директору», «На проверке у директора») wait for the answer: until then the screen says how the way
 * stands (`moveWords`): on its way, waiting for the network, or waiting for a silent server (D-266) —
 * a call of this session, else a tap the outbox keeps (`movesOnTheWay`). `shown` — the status the card
 * shows: not where the move goes, the read brought the base over it (revoked, moved on — `moveHolds`),
 * and the card speaks of that, not of the move still waiting for its answer.
 */
export function useMoveWay(taskId: string | null | undefined, shown?: TaskStatus | null): MoveWay | null {
  const queryClient = useQueryClient();
  const moves = useMutationState({
    filters: { mutationKey: TRANSITION_KEY, status: "pending" },
    select: (mutation) => ({ state: mutation.state }),
  });
  const kept = useSyncExternalStore(
    subscribeOutbox,
    () => keptMoveOf(taskId),
    () => "",
  );
  // a move waiting for an earlier call of its task says that call's state, as the queue's line does
  // (`stateOfCall`, D-266): drawn again when a call starts or stops waiting
  useSyncExternalStore(subscribeOutbox, turnsWaiting, () => 0);
  if (!taskId) return null;
  const all = queryClient.getMutationCache().getAll();
  const calls = moves.map((move): CallOnTheWay => ({ variables: move.state.variables, state: stateOfCall(move, all) }));
  const own = movesOnTheWay(calls, []).get(taskId);
  const [keptTo, keptState] = kept ? (kept.split("|") as [TaskStatus, CallState]) : [];
  const way: MoveWay | null = own ? { to: own.to, state: own.state } : keptTo && keptState ? { to: keptTo, state: keptState } : null;
  return way && (shown == null || shown === way.to) ? way : null;
}

/** The status a move of this task is on its way to; null when none is (`useMoveWay`). */
export function useMoveInFlight(taskId: string | null | undefined, shown?: TaskStatus | null): TaskStatus | null {
  return useMoveWay(taskId, shown)?.to ?? null;
}

/** What the screen says in place of a move's done-words while the server has not answered. */
export const SENDING_WORDS = "Отправляю…";
/** …while the move waits for the network (paused, or its last try found none). */
export const OFFLINE_WORDS = "Ждёт связи";
/** …while the server took the move and said nothing in time: it goes again under the same key. */
export const SILENT_WORDS = SILENT_SERVER;
/** The same in a card's one-line status place: «отправлю, как ответит» is the queue's line's to say. */
export const SILENT_SHORT_WORDS = "Сервер не отвечает";

/** The words of a move on its way, by how its way stands; `short` — for a card's one-line status place. */
export function moveWords(way: Pick<MoveWay, "state"> | null | undefined, short = false): string {
  if (way?.state === "silent") return short ? SILENT_SHORT_WORDS : SILENT_WORDS;
  if (way?.state === "offline") return OFFLINE_WORDS;
  return SENDING_WORDS;
}
