"use client";

import { notifyManager, useQueryClient, type QueryClient } from "@tanstack/react-query";

import type { BoardTask } from "@/lib/pulse/board";
import { holdsId } from "@/lib/realtime/plan";

import { doerBelow } from "./department";
import { boundOwner, deadlineCeiling, type BoundOwner } from "./parent-deadline";
import { setChangedQueries, taskKeys, type TaskRow, type TaskWithPeople } from "./query-core";

/* -------------------------------------------------------------------------- */
/* Optimistic patching across every cached shape that holds tasks              */
/* -------------------------------------------------------------------------- */

export type TaskPatch = Partial<TaskRow>;

/** Every `tasks`-prefixed cache as it is now, so a failed call can be rolled back. */
export type TaskSnapshot = ReturnType<typeof snapshotTasks>;

function patchOne<T extends TaskWithPeople>(task: T, taskId: string, patch: TaskPatch): T {
  return task.id === taskId ? { ...task, ...patch } : task;
}

/** The task's row patched wherever a cache holds it: in a list, or as the task's own object. */
export function patchCached(old: unknown, taskId: string, patch: TaskPatch): unknown {
  if (Array.isArray(old)) {
    // a list without the task stays the very list: nothing in it changed (`setChangedQueries`)
    const list = old as TaskWithPeople[];
    return list.some((task) => task?.id === taskId) ? list.map((task) => patchOne(task, taskId, patch)) : old;
  }
  if (old && typeof old === "object") {
    const record = old as Record<string, unknown>;
    if (typeof record.id === "string") {
      return patchOne(old as TaskWithPeople, taskId, patch);
    }
  }
  return old;
}

/** One task as any cache on the phone holds it — a list, a board, the task's own read; undefined — none does. */
export function cachedTask(queryClient: QueryClient, taskId: string): TaskWithPeople | undefined {
  for (const [, data] of queryClient.getQueriesData<unknown>({ queryKey: taskKeys.root })) {
    if (Array.isArray(data)) {
      const hit = (data as TaskWithPeople[]).find((task) => task?.id === taskId);
      if (hit) return hit;
    } else if (data && typeof data === "object" && (data as { id?: unknown }).id === taskId) {
      return data as TaskWithPeople;
    }
  }
  return undefined;
}

/**
 * The task's status as the phone shows it now — the freshest cache that holds it (one left off screen
 * may be older); null — none does. Asked at a tap: where its move starts (`HeldMove.from`).
 */
export function shownStatus(queryClient: QueryClient, taskId: string): TaskRow["status"] | null {
  let status: TaskRow["status"] | null = null;
  let at = -1;
  for (const query of queryClient.getQueryCache().findAll({ queryKey: taskKeys.root })) {
    const data = query.state.data;
    const task = Array.isArray(data)
      ? (data as TaskWithPeople[]).find((row) => row?.id === taskId)
      : data && typeof data === "object" && (data as { id?: unknown }).id === taskId
        ? (data as TaskWithPeople)
        : undefined;
    if (task?.status && query.state.dataUpdatedAt > at) {
      status = task.status;
      at = query.state.dataUpdatedAt;
    }
  }
  return status;
}

/**
 * Who does the work of a task passed down, as the phone's caches know it (`doerBelow`, D-223): the
 * board, a department's list, the task's own subtasks. Null — no live subtask is held anywhere.
 */
export function cachedDoer(queryClient: QueryClient, taskId: string): TaskWithPeople | null {
  const rows: TaskWithPeople[] = [];
  for (const [, data] of queryClient.getQueriesData<unknown>({ queryKey: taskKeys.root })) {
    if (Array.isArray(data)) for (const task of data as TaskWithPeople[]) if (task?.delegated_from) rows.push(task);
  }
  return doerBelow(rows, taskId);
}

/**
 * The latest a subtask may be due — its order's date as the phone's caches hold the order (D-242);
 * null — not a subtask, an order with no date, or the order not on the phone (the server then says it).
 */
export function useDeadlineCeiling(task: { delegated_from?: string | null }): { at: string; owner: BoundOwner } | null {
  const queryClient = useQueryClient();
  return task.delegated_from ? cachedBound(queryClient, task) : null;
}

/** The same outside a component: the order's date and whose the order is (D-242); null — no bound known. */
export function cachedBound(queryClient: QueryClient, task: { delegated_from?: string | null }): { at: string; owner: BoundOwner } | null {
  const parent = task.delegated_from ? cachedTask(queryClient, task.delegated_from) : undefined;
  const at = deadlineCeiling(task, parent);
  return at ? { at, owner: boundOwner(parent) } : null;
}

export function snapshotTasks(queryClient: QueryClient) {
  return queryClient.getQueriesData({ queryKey: taskKeys.root });
}

/** Every task cache back to a snapshot — written only where it differs: an untouched list keeps its stamp (`setChangedQueries`). */
export function restoreTasks(queryClient: QueryClient, snapshot: TaskSnapshot) {
  notifyManager.batch(() => {
    for (const [key, data] of snapshot) if (queryClient.getQueryData(key) !== data) queryClient.setQueryData(key, data);
  });
}

/**
 * The head of every optimistic tap: the task reads in flight stop (their answer would land over
 * the patch), every task cache is kept for a rollback, and the patch — when there is one — goes
 * over all of them at once. Returns the snapshot taken before the patch.
 */
export async function optimistic(queryClient: QueryClient, patch?: (old: unknown) => unknown): Promise<TaskSnapshot> {
  // …but not the read cursor frozen at a task's opening (`useOwnReadSeq`): it is asked once and
  // never again — cancelled, the «новое» marks of that opening would not come at all
  await queryClient.cancelQueries({ queryKey: taskKeys.root, predicate: (query) => query.queryKey[1] !== "seen-at-open" });
  const snapshot = snapshotTasks(queryClient);
  if (patch) setChangedQueries(queryClient, { queryKey: taskKeys.root }, patch);
  return snapshot;
}

/**
 * Whether the server wrote the row since `was` was read: the base stamps `updated_at` on every update
 * of a task (`trg_tasks_updated_at`), and no optimistic patch touches it. A row without the stamp
 * (a board's own shape) is never taken for newer.
 */
function rewrittenSince(was: unknown, is: unknown): boolean {
  const a = (was as { updated_at?: unknown } | null | undefined)?.updated_at;
  const b = (is as { updated_at?: unknown } | null | undefined)?.updated_at;
  if (typeof a !== "string" || typeof b !== "string" || a === b) return false;
  // the same moment written another way (a socket's payload, a read) is the same row
  const then = Date.parse(a);
  const since = Date.parse(b);
  return Number.isNaN(then) || Number.isNaN(since) || then !== since;
}

/**
 * One row back to how a snapshot had it — in a list at its old place, the task's own object, or a list
 * inside an object of lists. Only a row still as the tap left it goes back: one the server rewrote since
 * (a revoke the socket brought while the refused move was on its way) stays as the server has it — the
 * tap-time row over it showed a revoked task as live (D-255).
 */
export function restoreOne(before: unknown, now: unknown, taskId: string): unknown {
  if (Array.isArray(before) && Array.isArray(now)) {
    const index = (before as TaskWithPeople[]).findIndex((task) => task?.id === taskId);
    if (index === -1) return now;
    const row = before[index];
    const at = (now as TaskWithPeople[]).findIndex((task) => task?.id === taskId);
    // the row is back already: the very list
    if (at >= 0 && now[at] === row) return now;
    if (at >= 0 && rewrittenSince(row, now[at])) return now;
    const copy = [...now];
    if (at >= 0) copy[at] = row;
    else copy.splice(Math.min(index, copy.length), 0, row);
    return copy;
  }
  if (before && typeof before === "object" && (before as { id?: unknown }).id === taskId) return rewrittenSince(before, now) ? now : before;
  // lanes kept as lists inside one object (`releaseCached` moves them too): each list on its own
  if (before && now && typeof before === "object" && typeof now === "object" && !Array.isArray(before) && !Array.isArray(now)) {
    const was = before as Record<string, unknown>;
    const is = now as Record<string, unknown>;
    let changed = false;
    const next: Record<string, unknown> = { ...is };
    for (const [key, value] of Object.entries(was)) {
      if (!Array.isArray(value) || !Array.isArray(is[key])) continue;
      const back = restoreOne(value, is[key], taskId);
      if (back !== is[key]) {
        next[key] = back;
        changed = true;
      }
    }
    return changed ? next : now;
  }
  return now;
}

/**
 * The patches of the «Отменить» windows open right now (D-139), by call. The server has not heard
 * of these taps yet, so any list that arrives meanwhile — a refetch, a resubscribe, a row patched
 * from a socket's payload — shows the task as it was; the patch goes over it again at once.
 */
export const overlays = new Map<string, (old: unknown) => unknown>();

/**
 * A task's move the server has not answered yet: the status it puts the task at, and the statuses the
 * server's read may still show while it has not taken the move — where the move was tapped from (a later
 * move over an earlier one adds where that one was). Null — not known: a call kept by an earlier build.
 */
export type HeldMove = { taskId: string; to: TaskRow["status"]; from: readonly TaskRow["status"][] | null };

/** Where nothing moves on from: a move started elsewhere and not known where yields to these. */
const ENDED: readonly TaskRow["status"][] = ["revoked", "done", "declined"];

/**
 * Whether a move still holds its task over what the server's read shows (D-266): only while the read has
 * the task where the move started — the server has not taken the move yet. Anything else (revoked,
 * closed, declined, moved on from another device) is the base speaking: the card shows it, and the move
 * waits for the server's own answer to it. A move not known where it started yields to the ends only.
 */
export function moveHolds(from: HeldMove["from"], shown: unknown): boolean {
  if (from) return from.includes(shown as TaskRow["status"]);
  return !ENDED.includes(shown as TaskRow["status"]);
}

/**
 * The moves on their way (`movesOnTheWay`, lib/tasks/in-flight.ts), bound where the task actions live
 * (`keepOverlays`, lib/tasks/mutations.ts): a plain module cannot read the mutation cache itself.
 */
let movesOnTheWay: () => Iterable<HeldMove> = () => [];

export function bindMovesOnTheWay(source: () => Iterable<HeldMove>): void {
  movesOnTheWay = source;
}

/**
 * The task at the status its move put it at, wherever this data holds it where the move started (`from`,
 * `moveHolds`) — a list, the task's own read; the very data when nothing changes (a cache written for
 * nothing passes for fresh, `setChangedQueries`). Pure.
 */
export function holdStatus(data: unknown, taskId: string, status: TaskRow["status"], from: HeldMove["from"] = null): unknown {
  const held = (task: { id?: unknown; status?: unknown } | null | undefined) => task?.id === taskId && task.status !== status && moveHolds(from, task.status);
  if (Array.isArray(data)) {
    const list = data as TaskWithPeople[];
    return list.some(held) ? list.map((task) => (held(task) ? { ...task, status } : task)) : data;
  }
  if (data && typeof data === "object" && held(data as { id?: unknown; status?: unknown })) return { ...(data as TaskWithPeople), status };
  return data;
}

/**
 * Data from the server — a fetch, a row patched from a socket's payload — with every open window's
 * patch laid over it, and every task whose move is still on its way at the status the move put it at
 * (D-266): in flight, waiting for the network, waiting out a silent server, kept by the outbox. The
 * server has not taken the move, so its read still has the task where it was; shown so, the card went
 * back to «Новые» with a live «Принял», and a second tap went under a new key. Only where it was
 * (`moveHolds`): a read that brings the task revoked or moved on is shown as it is, though the move
 * still waits. Once the move is answered — taken, refused, given up — the next read shows the base as
 * it is. The very data when nothing touches it.
 */
export function withOverlays(data: unknown): unknown {
  let next = data;
  for (const apply of overlays.values()) next = apply(next);
  for (const move of movesOnTheWay()) next = holdStatus(next, move.taskId, move.to, move.from);
  return next;
}

/**
 * A tap taken back or refused inside its window (D-139): only that task goes back. The whole
 * snapshot would also take back a neighbour's tap still in its own window and whatever the
 * socket brought meanwhile.
 *
 * `reread` — the server refused the move (D-255): every list that holds the task and is on a screen
 * now is read anew, not only marked stale — the rollback puts back what the phone knew at the tap,
 * and the server may know more (a row it took out of the list meanwhile comes back here until the
 * read lands). A move taken back by «Отменить» never reached the server: nothing to read.
 */
export function rollbackTask(queryClient: QueryClient, snapshot: TaskSnapshot, taskId: string, { reread = true }: { reread?: boolean } = {}) {
  const held: (typeof snapshot)[number][0][] = [];
  notifyManager.batch(() => {
    for (const [key, before] of snapshot) {
      const now = queryClient.getQueryData(key);
      const back = restoreOne(before, now, taskId);
      // only a list the move changed is written: the others keep their stamp
      if (back !== now && back !== undefined) queryClient.setQueryData(key, back);
      if (holdsId(before, taskId) === true || holdsId(now, taskId) === true) held.push(key);
    }
  });
  if (!reread) return;
  // only the mounted ones read (TanStack's `refetchType: "active"`); the rest are read when opened
  for (const key of held) void queryClient.invalidateQueries({ queryKey: key, exact: true });
}

/** The board row carries what the task row does not — a request for time, a reminder (D-128). */
export function patchBoard(queryClient: QueryClient, taskId: string, patch: Partial<BoardTask>) {
  setChangedQueries(queryClient, { queryKey: taskKeys.board(), exact: true }, (old) =>
    Array.isArray(old) && old.some((row) => (row as BoardTask | null)?.id === taskId)
      ? (old as BoardTask[]).map((row) => (row.id === taskId ? { ...row, ...patch } : row))
      : old,
  );
}

/** A task gone from every list that holds it (`delete_task`); a list without it stays the very list. */
export function dropCached(old: unknown, taskId: string): unknown {
  if (Array.isArray(old) && old.some((task) => (task as TaskWithPeople | null)?.id === taskId)) {
    return (old as TaskWithPeople[]).filter((task) => task?.id !== taskId);
  }
  return old;
}

/** Only a held task changes its status; a task already out only lets its held words go. A cache without it stays as it is. */
export function releaseCached(old: unknown, taskId: string, at: string): unknown {
  const held = (task: unknown) => (task as TaskWithPeople | null)?.id === taskId && (task as TaskWithPeople).status === "scheduled";
  const release = (task: TaskWithPeople): TaskWithPeople => (held(task) ? { ...task, status: "sent", scheduled_send_at: at } : task);
  if (Array.isArray(old)) return old.some(held) ? (old as TaskWithPeople[]).map(release) : old;
  if (!old || typeof old !== "object") return old;
  if (typeof (old as { id?: unknown }).id === "string") return held(old) ? release(old as TaskWithPeople) : old;
  // the board keeps its lanes as arrays inside one object — the task's screen shows it from
  // there (placeholderData) until its own fetch lands, so it must move there too
  const entries = Object.entries(old as Record<string, unknown>);
  const holds = (value: unknown) => Array.isArray(value) && value.some(held);
  if (!entries.some(([, value]) => holds(value))) return old;
  return Object.fromEntries(entries.map(([key, value]) => [key, holds(value) ? (value as TaskWithPeople[]).map(release) : value]));
}

/**
 * After a change to one task: the task and its thread read anew at once; the lists are only
 * marked stale. The Realtime echo of this very change patches or refetches the lists on screen,
 * and a list opened later reads anew — refetching them all here (the board, «Отправленные» with
 * 200 rows, «Мои дела», the loads) would be eight requests per tap (D-126).
 */
export function invalidateTasks(queryClient: QueryClient, taskId: string) {
  void queryClient.invalidateQueries({ queryKey: taskKeys.root, refetchType: "none" });
  void queryClient.invalidateQueries({ queryKey: taskKeys.detail(taskId) });
  void queryClient.invalidateQueries({ queryKey: taskKeys.thread(taskId) });
}
