"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";

import { AQTOBE_OFFSET_MS } from "@/lib/ai/time";
import type { RatingRow } from "@/lib/points/queries";
import { useRealtimeListener } from "@/lib/realtime/useRealtimeQuery";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/types";
import { isTvKind, type TvEvent, type TvPayload } from "@/lib/tv/feed";

import { isMissingFunction } from "./head-today";

/**
 * The reads a head's «Сегодня» has besides «Задачи»'s (D-245): his branch's week of points, who of
 * his people pushes do not reach, his branch's day of task events. Each is a function of the
 * database closed to everybody but a head who heads a department (`20261204100000_head_desk.sql`);
 * on a database without it yet the call answers «no such function» — the card is then simply not
 * there (`MissingRead`), never a failure on the screen.
 */

/** The database does not have the function yet: the card that needs it stays away. */
export class MissingRead extends Error {
  constructor(name: string) {
    super(`${name}: not in the database yet`);
    this.name = "MissingRead";
  }
}

type RpcError = { code?: string; message: string };

// the three functions are not in lib/supabase/types.ts until the types are made again after the
// migration lands: one narrow cast here, gone with the next `types.ts`
type LooseRpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: RpcError | null }> };
const rpc = (fn: string, args?: Record<string, unknown>) => (createBrowserSupabase() as unknown as LooseRpc).rpc(fn, args);

async function read<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (isMissingFunction(error, fn)) throw new MissingRead(fn);
  if (error) throw new Error(error.message);
  return data as T;
}

/** A missing function is asked once: retrying will not make it appear. */
const retry = (count: number, error: Error) => !(error instanceof MissingRead) && count < 2;

export const headTodayKeys = {
  rating: ["points", "branch-rating"] as const,
  reach: ["push-health", "branch"] as const,
  // not under ["tasks"]: the lists there are task rows, patched and searched as such (lib/tasks/task-cache.ts)
  day: (day: number) => ["branch-day", day] as const,
};

/**
 * «Неделя отдела» (S1): the people of his branch by their points of the last seven days — the rows of
 * `fn_rating`, so the director's «Неделя» tile draws them as they are; he himself with `is_me`.
 */
export function useBranchRating(enabled = true) {
  return useQuery({
    queryKey: headTodayKeys.rating,
    enabled,
    retry,
    staleTime: 60_000,
    queryFn: () => read<RatingRow[]>("branch_rating").then((rows) => rows ?? []),
  });
}

/**
 * Who of his people pushes do not reach (S2): a flag per working person of his branch, no detail of
 * the subscriptions (they are closed by RLS). The set of those who are not reached.
 */
export function useBranchPushReach(enabled = true) {
  return useQuery({
    queryKey: headTodayKeys.reach,
    enabled,
    retry,
    staleTime: 60_000,
    queryFn: async (): Promise<ReadonlySet<string>> => {
      const rows = await read<{ user_id: string; unreachable: boolean }[]>("branch_push_reach");
      return new Set((rows ?? []).filter((row) => row.unreachable).map((row) => row.user_id));
    },
  });
}

function payloadOf(value: Json): TvPayload {
  const record = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  return {
    name: typeof record.name === "string" ? record.name : null,
    title: typeof record.title === "string" ? record.title : null,
    amount: typeof record.amount === "number" ? record.amount : null,
  };
}

/** The wall's day limit: a day of a branch never holds more. */
const DAY_LIMIT = 300;
/** Several task changes in a row (a hand-in, its message, its receipt) are read once. */
const SETTLE_MS = 1_500;

type DayRow = { id: string; kind: string; created_at: string; payload: Json; payload_guest: Json; task_id: string | null };

/**
 * «Лента дня» of his branch (S3): the task events of the Aqtobe day (`aqtobeDay`) of the tasks he
 * reads, the newest first — the shape of the wall's day (`useTvDay`), so the director's card draws
 * them. The wall's events are closed to him: the day is read again on a change of `tasks` (his
 * channel), several changes close together read once.
 */
export function useBranchDay(day: number, enabled = true) {
  const queryClient = useQueryClient();
  const key = useMemo(() => headTodayKeys.day(day), [day]);
  const query = useQuery({
    queryKey: key,
    enabled,
    retry,
    queryFn: async (): Promise<TvEvent[]> => {
      const rows = await read<DayRow[]>("branch_day_events", { p_from: new Date(day * 86_400_000 - AQTOBE_OFFSET_MS).toISOString(), p_limit: DAY_LIMIT });
      return (rows ?? [])
        .filter((row) => isTvKind(row.kind))
        .map((row) => ({ id: row.id, kind: row.kind as TvEvent["kind"], created_at: row.created_at, payload: payloadOf(row.payload), payload_guest: payloadOf(row.payload_guest), task_id: row.task_id }));
    },
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const again = () => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      void queryClient.invalidateQueries({ queryKey: key });
    }, SETTLE_MS);
  };
  // a missing function does not listen: nothing would come of it
  const live = enabled && !(query.error instanceof MissingRead);
  useRealtimeListener({ table: "tasks" }, again, again, "branch-day", live);
  return query;
}
