"use client";

import { useCallback } from "react";
import { create } from "zustand";

import { todayYmd } from "@/lib/datetime/calendar";
import { forgetIn, keepIn, keptOf, NO_MEMORY, type HomeMemory, type Kept } from "@/lib/home/memory";

/**
 * What both homes remember of the person's own hand — one store for the employee's and the head's
 * (`lib/home/memory` is the rule). It lives in the tab's memory: a way to an order's screen, to
 * «Дела», to «Отдел» and back finds the home as it was left; a reload or a new day starts clean.
 *
 * It is read during render, never in an effect: what was open is open in the very first frame after
 * «Назад» — the order's screen folds back into a card that already stands in its place
 * (`lib/ui/cardScreen`), and the browser restores the scroll of a page that is already as tall as
 * it was. Nothing is read on the server and nothing survives a reload, so the first paint of a
 * fresh load is the server's — no hydration mismatch.
 */
const useMemory = create<HomeMemory>(() => NO_MEMORY);

/** Writes a choice of the hand outside React (a handler that has no hook at hand). */
export function keepHome(key: string, value: Kept): void {
  useMemory.setState((memory) => keepIn(memory, key, value, todayYmd()));
}

/** What the hand chose for `key` today, read outside React; undefined — never touched. */
export function keptHome(key: string): Kept | undefined {
  return keptOf(useMemory.getState(), key, todayYmd());
}

/** Forgets the choices under `prefix` («employee:», «head:») — the sandboxes start every case clean. */
export function forgetHome(prefix = ""): void {
  useMemory.setState((memory) => (prefix ? forgetIn(memory, prefix) : NO_MEMORY), true);
}

/**
 * Whether a foldable part of a home is open. `byDefault` is the screen's live rule («open on a calm
 * day») and may change with the data; once the person has opened or folded the part by hand, their
 * choice stands for the day whatever the rule says — a live update folds nothing they opened.
 * `touched` — the choice is the hand's, not the rule's. Keys are named by screen: `employee:work`,
 * `head:people`, `head:decision`.
 */
export function useOpen(key: string, byDefault: boolean): [open: boolean, setOpen: (next: boolean) => void, touched: boolean] {
  const kept = useMemory((memory) => keptOf(memory, key, todayYmd()));
  const setOpen = useCallback((next: boolean) => keepHome(key, next), [key]);
  return [typeof kept === "boolean" ? kept : byDefault, setOpen, typeof kept === "boolean"];
}

/**
 * One of many, remembered the same way: which card of a queue is unfolded, which group is shown.
 * `byDefault` — what the screen would pick itself (may change with the data); `null` is a choice too
 * («folded everything by hand»). `touched` as in `useOpen`.
 */
export function usePick(key: string, byDefault: string | null): [picked: string | null, pick: (next: string | null) => void, touched: boolean] {
  const kept = useMemory((memory) => keptOf(memory, key, todayYmd()));
  const pick = useCallback((next: string | null) => keepHome(key, next), [key]);
  const touched = kept === null || typeof kept === "string";
  return [touched ? kept : byDefault, pick, touched];
}
