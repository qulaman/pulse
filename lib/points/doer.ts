"use client";

import { useQuery } from "@tanstack/react-query";

import { shortName } from "@/lib/people/names";
import { createBrowserSupabase } from "@/lib/supabase/client";

import type { ReactionCode } from "@/lib/points/reactions";

/**
 * A reaction as read: who put it, the task it was put on, and — on a task passed down — the doer's
 * own task and its person (D-237: the reaction is theirs; null — the task's own person's).
 */
export type ReactionRead = {
  task_id: string;
  code: string;
  author_id?: string;
  doer_task_id?: string | null;
  doer?: { assignee: { full_name: string } | null } | null;
};

/** A reaction on a task the reader holds but somebody below did (D-237): whose it is, said quietly. */
export type PassedReaction = { code: ReactionCode; doer: string | null };

/**
 * The reactions as the reader sees them (D-237). `byTask` — each where it belongs to the reader:
 * on the task it was put on, or — put on a task passed down — on the doer's own task (`doer_task_id`:
 * the gold badge on their card and screen). `passed` — put on a task passed down, by the task it
 * was put on: its holder (the head who passed it down) sees it quietly with whose it is, never as
 * his own. The one who put it (`me`) sees it where he put it, the doer's task not lit for him as if
 * he had reacted there too. The newest wins where two fall on one task.
 */
export function reactionsByTask(rows: readonly ReactionRead[], me?: string | null): { byTask: Record<string, ReactionCode>; passed: Record<string, PassedReaction> } {
  const byTask: Record<string, ReactionCode> = {};
  const passed: Record<string, PassedReaction> = {};
  for (const row of rows) {
    const code = row.code as ReactionCode;
    const mine = row.author_id === me;
    if (!row.doer_task_id || mine) {
      byTask[row.task_id] ??= code;
      continue;
    }
    byTask[row.doer_task_id] ??= code;
    passed[row.task_id] ??= { code, doer: row.doer?.assignee?.full_name ?? null };
  }
  return { byTask, passed };
}

/**
 * Who did the work of a task passed down (D-237, the owner 2026-12-01: «тому, кто сделал»): the person
 * of the last link of its chain of accepted subtasks (D-223) — the newest accepted at each step, as
 * `react_to_task` walks it (D-237). The director's reaction and its points go to them. Null — nothing
 * below was accepted: the task's own person did it.
 */
export type ChainRow = { id: string; delegated_from: string | null; status: string; created_at: string; closed_at?: string | null; assignee: { full_name: string } | null };

/** A subtask whose work went up: accepted (`react_to_task` reads the same). */
const DID: ReadonlySet<string> = new Set(["done"]);

/** How far down a chain is followed — as the director's lists follow it up (lib/tasks/department-queries.ts). */
export const CHAIN_DEPTH = 8;

export function echoDoerOf(rows: readonly ChainRow[], taskId: string): string | null {
  let doer: string | null = null;
  const seen = new Set<string>([taskId]);
  for (let at = taskId, depth = 0; depth < CHAIN_DEPTH; depth++) {
    const below = rows
      .filter((row) => row.delegated_from === at && DID.has(row.status) && !seen.has(row.id))
      .sort((a, b) => (b.closed_at ?? "").localeCompare(a.closed_at ?? "") || b.created_at.localeCompare(a.created_at))[0];
    if (!below) break;
    seen.add(below.id);
    doer = below.assignee?.full_name ?? doer;
    at = below.id;
  }
  return doer;
}

/**
 * The line under the director's reaction on a task somebody below did (D-237): who gets it — and its
 * points, when they are on and the reaction pays. Said before the tap, so nobody wonders why the
 * head got nothing.
 */
export function reactionGoesTo(doer: string | null | undefined, pointsOn: boolean): string | null {
  if (!doer) return null;
  return `${pointsOn ? "Реакцию и очки получит" : "Реакцию получит"} тот, кто сделал работу: ${shortName(doer)}`;
}

/**
 * The person who did the work of a task passed down, read down its chain a level a round (the
 * director reads every task). Only for a reaction row on the screen: a few rows a task, kept a minute.
 */
export function useWorkDoer(taskId: string, enabled = true) {
  return useQuery({
    queryKey: ["work-doer", taskId],
    enabled: enabled && Boolean(taskId),
    staleTime: 60_000,
    queryFn: async (): Promise<string | null> => {
      const supabase = createBrowserSupabase();
      const rows: ChainRow[] = [];
      let wanted = [taskId];
      for (let depth = 0; depth < CHAIN_DEPTH && wanted.length > 0; depth++) {
        const { data, error } = await supabase
          .from("tasks")
          .select("id, delegated_from, status, created_at, closed_at, assignee:profiles!tasks_assignee_id_fkey(full_name)")
          .in("delegated_from", wanted);
        if (error) throw new Error(error.message);
        const found = (data ?? []) as unknown as ChainRow[];
        rows.push(...found);
        wanted = found.filter((row) => DID.has(row.status)).map((row) => row.id);
      }
      return echoDoerOf(rows, taskId);
    },
  });
}
