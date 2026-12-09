"use client";

import { useEffect, useState } from "react";

import { notVisible } from "@/lib/query-retry";

/**
 * How long a screen of tasks waits for its first read before it says so (D-266): the base that keeps
 * silent is, to the person, the base that failed — the same as the 20 seconds of a call of ours
 * (`REQUEST_TIMEOUT_MS`). The read goes on meanwhile: an answer that comes later is shown.
 */
export const LOAD_PATIENCE_MS = 20_000;

/** What a read of the screen gives the person: its data, a wait, or the honest «не удалось». */
export type LoadState = "ready" | "loading" | "failed" | "stale";

/** The fields of a TanStack query the screens read; `late` — it has waited past `LOAD_PATIENCE_MS`. */
export type LoadInput = { hasData: boolean; isError: boolean; fetchStatus: "fetching" | "paused" | "idle"; late: boolean };

/**
 * One rule for every list of tasks on the phone (D-266): with nothing read yet, a failure, a silence past
 * the patience or a network that is not there is «не удалось загрузить» with «Повторить» — never the
 * empty list, which would say «дел нет»; with data on screen (the phone's copy, an earlier read) a
 * failed read says the data may be old — «stale»; offline the top line says that already. Pure.
 */
export function loadStateOf({ hasData, isError, fetchStatus, late }: LoadInput): LoadState {
  if (hasData) return isError && fetchStatus !== "paused" ? "stale" : "ready";
  if (isError || fetchStatus === "paused" || late) return "failed";
  return "loading";
}

/** The worst of several reads one screen needs: a failure of any is the screen's. Pure. */
export function worstOf(states: readonly LoadState[]): LoadState {
  for (const state of ["failed", "loading", "stale"] as const) if (states.includes(state)) return state;
  return "ready";
}

/** One task's screen (D-266): the server said there is no such task — and only then «не найдена». Pure. */
export function taskOpenStateOf(input: LoadInput & { error: unknown }): LoadState | "missing" {
  if (!input.hasData && input.isError && notVisible(input.error)) return "missing";
  return loadStateOf(input);
}

/**
 * Whether the screen has waited past its patience for a read that has not answered (`waiting`), and
 * `restart` — «Повторить» gives the new read its own patience. The read itself is not touched.
 */
export function usePatience(waiting: boolean, ms: number = LOAD_PATIENCE_MS): { late: boolean; restart: () => void } {
  const [round, setRound] = useState(0);
  const [lateRound, setLateRound] = useState<number | null>(null);
  // a new wait is a new round: a patience run out before does not mark it late at once
  const [was, setWas] = useState(waiting);
  if (was !== waiting) {
    setWas(waiting);
    if (waiting) setRound(round + 1);
  }
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLateRound(round), ms);
    return () => clearTimeout(timer);
  }, [waiting, ms, round]);
  return { late: waiting && lateRound === round, restart: () => setRound((value) => value + 1) };
}
