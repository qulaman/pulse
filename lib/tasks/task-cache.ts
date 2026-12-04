"use client";

import { notifyManager, useQueryClient, type QueryClient } from "@tanstack/react-query";

import type { BoardTask } from "@/lib/pulse/board";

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

/** One row back to how a snapshot had it — in a list at its old place, or the task's own object. */
export function restoreOne(before: unknown, now: unknown, taskId: string): unknown {
  if (Array.isArray(before) && Array.isArray(now)) {
    const index = (before as TaskWithPeople[]).findIndex((task) => task?.id === taskId);
    if (index === -1) return now;
    const row = before[index];
    const at = (now as TaskWithPeople[]).findIndex((task) => task?.id === taskId);
    // the row is back already: the very list
    if (at >= 0 && now[at] === row) return now;
    const copy = [...now];
    if (at >= 0) copy[at] = row;
    else copy.splice(Math.min(index, copy.length), 0, row);
    return copy;
  }
  if (before && typeof before === "object" && (before as { id?: unknown }).id === taskId) return before;
  return now;
}

/**
 * A tap taken back or refused inside its window (D-139): only that task goes back. The whole
 * snapshot would also take back a neighbour's tap still in its own window and whatever the
 * socket brought meanwhile.
 */
export function rollbackTask(queryClient: QueryClient, snapshot: TaskSnapshot, taskId: string) {
  notifyManager.batch(() => {
    for (const [key, before] of snapshot) {
      const now = queryClient.getQueryData(key);
      const back = restoreOne(before, now, taskId);
      // only a list the move changed is written: the others keep their stamp
      if (back !== now && back !== undefined) queryClient.setQueryData(key, back);
    }
  });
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
