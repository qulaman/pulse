"use client";

import { notifyManager, useQueryClient, type QueryClient, type QueryFilters, type QueryKey } from "@tanstack/react-query";

import { holdsId } from "@/lib/realtime/plan";
import { registerDeleteJudge, registerUpdateFold, useRealtimeListener } from "@/lib/realtime/useRealtimeQuery";
import type { Database } from "@/lib/supabase/types";

/**
 * What every task query shares: the row shapes, the joined selects and the cache keys, and the
 * one unfiltered DELETE channel. The hooks live by area — queries.ts (the person's lists),
 * archive-queries.ts, thread-queries.ts, board-queries.ts — and queries.ts re-exports them all.
 */

export type TaskRow = Database["public"]["Tables"]["tasks"]["Row"];
export type TaskMessageRow = Database["public"]["Tables"]["task_messages"]["Row"];
export type Role = Database["public"]["Enums"]["user_role"];

type Person = { full_name: string } | null;

/** `passed` — who took over a reassigned task (D-128); absent on rows fetched without the join. */
export type TaskWithPeople = TaskRow & { assignee: Person; author: Person; passed?: Person };
export type TaskMessage = TaskMessageRow & { sender: Person };

export type Me = {
  userId: string;
  companyId: string;
  role: Role;
  isActive: boolean;
  fullName: string;
};

export const TASK_SELECT =
  "*, assignee:profiles!tasks_assignee_id_fkey(full_name), author:profiles!tasks_author_id_fkey(full_name), passed:profiles!tasks_passed_to_fkey(full_name)";
export const MESSAGE_SELECT = "*, sender:profiles!task_messages_sender_id_fkey(full_name)";

export const taskKeys = {
  root: ["tasks"] as const,
  mine: (userId: string) => ["tasks", "mine", userId] as const,
  sent: (userId: string) => ["tasks", "sent", userId] as const,
  board: () => ["tasks", "board"] as const,
  detail: (taskId: string) => ["tasks", "detail", taskId] as const,
  thread: (taskId: string) => ["task-thread", taskId] as const,
  me: () => ["me"] as const,
  fresh: (userId: string) => ["tasks", "fresh", userId] as const,
  // plain lists under the root: every optimistic patch and every delete reaches them as it does the others
  archive: (scope: string) => ["tasks", "archive", scope] as const,
  search: (scope: string) => ["tasks", "search", scope] as const,
};

/** Closed tasks come a page at a time (D-130); the open ones always all of them. */
export const CLOSED_PAGE = 100;

/**
 * `setQueriesData` for the lists a change really touches. TanStack stamps every query it sets as read
 * «now» even when the updater hands back the very same data, so a patch for one task made every task
 * list on the phone pass for fresh — a list an hour old, kept (D-127) and restored, then asked the
 * network nothing for `staleTime`. Here an updater that returns its input leaves that query alone.
 */
export function setChangedQueries(queryClient: QueryClient, filters: QueryFilters, updater: (old: unknown) => unknown): void {
  notifyManager.batch(() => {
    for (const [queryKey, old] of queryClient.getQueriesData<unknown>(filters)) {
      const next = updater(old);
      if (next !== old && next !== undefined) queryClient.setQueryData(queryKey, next);
    }
  });
}

/** Bursts of task events (a batch confirmed, a cascade) ask for one read, not one each. */
const COALESCE_MS = 200;
const pending = new Map<string, ReturnType<typeof setTimeout>>();

/** One read of exactly this key for a burst of events: the first starts a short wait, the rest join it. */
export function refetchSoon(client: QueryClient, key: QueryKey) {
  const name = JSON.stringify(key);
  if (pending.has(name)) return;
  pending.set(
    name,
    setTimeout(() => {
      pending.delete(name);
      void client.invalidateQueries({ queryKey: key, exact: true });
    }, COALESCE_MS),
  );
}

/**
 * Where the phone keeps task rows: the lists under the tasks' root, a person's figures
 * (`["people", id, …]`) and a head's rows waiting for a decision (`["head-decisions", …]`, D-255).
 * The departments' figures hold no rows to tell by: they hear every delete (`everyDelete`,
 * lib/tasks/department-queries.ts).
 */
const TASK_HOMES = [taskKeys.root, ["people"], ["head-decisions"]] as const;

/**
 * Whether a deleted task is one this phone holds (D-255): a delete of any company reaches every
 * unfiltered DELETE channel, and only a held one may move a list, a badge or a figure here. Judged by
 * lib/realtime before any listener runs — the listener that drops the row would hide it from the rest.
 */
export function holdsTask(queryClient: QueryClient, id: string): boolean {
  return TASK_HOMES.some((home) => queryClient.getQueriesData<unknown>({ queryKey: home }).some(([, data]) => holdsId(data, id) === true));
}

registerDeleteJudge("tasks", holdsTask);

/**
 * A task row one transaction writes twice — «Выполнено» after a return walks rework → accepted →
 * pending_review, the chain's cascade stamps `above_*` (D-269) — reaches every task list on the phone
 * once, as it ended up: the board, «Мои дела», a head's lists, the badge (lib/realtime/fold.ts, М-3).
 * An order passed down and its new subtask (`delegate_task`, D-223) reach them together, as one change.
 */
registerUpdateFold("tasks");

/**
 * A deleted task leaves every cached list at once, the way «Удалить» on the author's own phone
 * does it. Realtime delivers no DELETE to a filtered channel, and the employee's lists listen on
 * `assignee_id=eq.<me>` — so without this channel an order deleted on the director's phone stays
 * in Лента and «Мои дела» until the next snapshot (a return to the tab), and the face never plays
 * its «рассыпалась» (tasks/020). This channel has no filter and takes DELETE only: the event
 * carries the id and nothing else, RLS has no row to check, and an id that is in no list changes
 * nothing. Every hook that mounts it shares one socket join (the registry keys the topic).
 */
export function useTaskDeletes(enabled: boolean) {
  const queryClient = useQueryClient();
  useRealtimeListener<TaskRow>(
    { table: "tasks", event: "DELETE" },
    (payload) => {
      const id = (payload.old as Partial<TaskRow> | undefined)?.id;
      if (!id) return;
      setChangedQueries(queryClient, { queryKey: taskKeys.root }, (old: unknown) =>
        Array.isArray(old) && old.some((row) => (row as { id?: string } | null)?.id === id)
          ? old.filter((row) => (row as { id?: string } | null)?.id !== id)
          : old,
      );
    },
    // nothing to catch up on: a delete missed while the socket was down is dropped by the
    // snapshot every list takes on resubscribe
    () => {},
    "task-deletes",
    enabled,
  );
}
