"use client";

import { create } from "zustand";

/**
 * «Передать…» while the server has not made the subtask yet (D-223): the tap is in its «Отменить»
 * window (D-139), or waits for the network (D-130). The head's task says «делает Ерлан · поручено»
 * at the tap all the same (principle 1a) — from here, by task, until the real subtask is read.
 * Not a fake row in the task caches: a list fetched meanwhile cannot lose it, and nothing of it
 * can reach another person's screen.
 */
export type Passing = { assigneeId: string; name: string; at: number };

type PassingState = {
  byTask: Record<string, Passing>;
  start: (taskId: string, passing: Passing) => void;
  done: (taskId: string) => void;
};

export const usePassingStore = create<PassingState>((set) => ({
  byTask: {},
  start: (taskId, passing) => set((state) => ({ byTask: { ...state.byTask, [taskId]: passing } })),
  done: (taskId) =>
    set((state) => {
      if (!(taskId in state.byTask)) return state;
      const next = { ...state.byTask };
      delete next[taskId];
      return { byTask: next };
    }),
}));

/** The pass of this task still on its way, if any. */
export function usePassing(taskId: string | null | undefined): Passing | null {
  return usePassingStore((state) => (taskId ? (state.byTask[taskId] ?? null) : null));
}
