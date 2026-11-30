"use client";

import { create } from "zustand";

/**
 * «Делегировать» while the server has not made the subtask yet (D-223, D-226): the tap is in its «Отменить»
 * window (D-139), or waits for the network (D-130). The head's task says «делает Ерлан · поручено»
 * at the tap all the same (principle 1a) — from here, by task, until the real subtask is read.
 * Not a fake row in the task caches: a list fetched meanwhile cannot lose it, and nothing of it
 * can reach another person's screen.
 */
export type Delegating = { assigneeId: string; name: string; at: number };

type DelegatingState = {
  byTask: Record<string, Delegating>;
  start: (taskId: string, delegating: Delegating) => void;
  done: (taskId: string) => void;
};

export const useDelegatingStore = create<DelegatingState>((set) => ({
  byTask: {},
  start: (taskId, delegating) => set((state) => ({ byTask: { ...state.byTask, [taskId]: delegating } })),
  done: (taskId) =>
    set((state) => {
      if (!(taskId in state.byTask)) return state;
      const next = { ...state.byTask };
      delete next[taskId];
      return { byTask: next };
    }),
}));

/** The delegation of this task still on its way, if any. */
export function useDelegating(taskId: string | null | undefined): Delegating | null {
  return useDelegatingStore((state) => (taskId ? (state.byTask[taskId] ?? null) : null));
}
