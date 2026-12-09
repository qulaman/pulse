"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { create } from "zustand";

import { fromNextFrame, objectMotion } from "@/components/ui/motion";
import { sound } from "@/lib/sound";
import { useKeyboardDock } from "@/lib/ui/keyboard";
import { PLAQUES_OVER_SHEET, PLAQUES_SHOWN, plaquesOnScreen } from "@/lib/ui/plaques";

type ToastAction = { label: string; onClick: () => void };

/**
 * `at`: when it was raised (the document clock) — its time and its bar both count from there.
 * `leaving`: dismissed, playing its way out; the store drops it when that ends.
 */
type Toast = {
  id: number;
  text: string;
  subject?: string;
  action?: ToastAction;
  lifetimeMs: number;
  windowMs: number;
  at: number;
  sticky?: boolean;
  leaving?: boolean;
};

type ToastOptions = {
  /** One button on the right — «Отменить» for a deferred action. */
  action?: ToastAction;
  /** How long the toast stays; a toast with an action waits as long as the action can be undone. */
  lifetimeMs?: number;
  /**
   * An action that did not happen (D-266): the toast has no time of its own — it stays, with its
   * «Повторить» and a «×», until the person presses one of them. A person who looked away must
   * still find out that the tap did not go.
   */
  sticky?: boolean;
  /** What the toast is about — the task's title — on a line of its own above the words, cut to one line. */
  subject?: string;
  /**
   * How long the button can still be pressed, when the caller ends that itself before the toast's
   * own time (an undo window that dismisses its toast, the toast outliving it by a breath): the
   * bar along the bottom runs out over this. Defaults to `lifetimeMs`.
   */
  windowMs?: number;
};

type ToastState = {
  toasts: Toast[];
  show: (text: string, options?: ToastOptions) => number;
  /** Starts the way out; the toast is gone once it has played. */
  dismiss: (id: number) => void;
  remove: (id: number) => void;
};

let nextId = 1;

const LIFETIME_MS = 3200;

/** The button of every deferred action (D-139): the one toast button that sounds like a step back. */
const UNDO_LABEL = "Отменить";

/** Ephemeral UI state — Zustand's own territory (docs/FRONTEND.md "State management"). */
const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  show: (text, options) => {
    const id = nextId++;
    const lifetimeMs = options?.lifetimeMs ?? LIFETIME_MS;
    const raised = {
      id,
      text,
      subject: options?.subject,
      action: options?.action,
      lifetimeMs,
      windowMs: options?.windowMs ?? lifetimeMs,
      at: performance.now(),
      sticky: options?.sticky,
    };
    set((state) => ({ toasts: [...state.toasts, raised] }));
    return id;
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.map((t) => (t.id === id && !t.leaving ? { ...t, leaving: true } : t)) })),
  remove: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

/** The way out (`toast-out`, `--t-screen`): faster than the way in (`--t-object`, D-166). */
const OUT_MS = 150;

/** Callable from anywhere, including outside React (store actions, event handlers). Returns the id. */
export function toast(text: string, options?: ToastOptions): number {
  return useToastStore.getState().show(text, options);
}

export function dismissToast(id: number): void {
  useToastStore.getState().dismiss(id);
}

/**
 * `compact` — a plaque over an open sheet: its words on one line, cut, so it stays above the sheet.
 * `more` — plaques folded under this one (D-266): «ещё N» beside its subject.
 */
function ToastItem({ item, node, compact = false, more = 0 }: { item: Toast; node: (el: HTMLDivElement | null) => void; compact?: boolean; more?: number }) {
  // a toast with a button lives at the bottom, by the thumb that has just acted (D-142) — but for a
  // plaque over an open sheet, which comes in from the top
  const low = Boolean(item.action) && !compact;
  const dismiss = useToastStore((state) => state.dismiss);
  const remove = useToastStore((state) => state.remove);
  const timer = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (item.leaving || item.sticky) return;
    const left = setTimeout(() => dismiss(item.id), Math.max(0, item.at + item.lifetimeMs - performance.now()));
    return () => clearTimeout(left);
  }, [dismiss, item.id, item.at, item.lifetimeMs, item.leaving, item.sticky]);

  // the bar runs out with the button's time, from the moment the toast was raised: the render
  // that raised it may have taken a while, the time did not wait for it. WAAPI on the
  // compositor, not a CSS animation: the entrance's `fromNextFrame` holds the toast's own
  // animations, never this one — it is a clock, not a flourish. A sticky toast has no clock
  useLayoutEffect(() => {
    const bar = timer.current;
    if (!bar || item.sticky) return;
    const run = bar.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], {
      duration: item.windowMs,
      easing: "linear",
      fill: "forwards",
    });
    // the document timeline counts from the same origin as `performance.now()`
    run.startTime = item.at;
    return () => run.cancel();
  }, [item.windowMs, item.at, item.sticky]);

  // the way out ends on its own `animationend`; this only catches a tab that runs no animations
  useEffect(() => {
    if (!item.leaving) return;
    const timer = setTimeout(() => remove(item.id), OUT_MS + 400);
    return () => clearTimeout(timer);
  }, [remove, item.id, item.leaving]);

  return (
    <div
      ref={node}
      role="status"
      data-plaque={item.sticky ? "" : undefined}
      className={`toast-glass pointer-events-auto flex w-full max-w-lg items-center gap-3 px-4 text-[14px] leading-[18px] ${compact ? "py-2" : "py-3"}`}
      style={{
        animation: item.leaving
          ? `${low ? "toast-out-down" : "toast-out"} ${OUT_MS}ms var(--ease-in) both`
          : `${low ? "toast-in-up" : "toast-in"} var(--t-object) var(--ease-object) both`,
        pointerEvents: item.leaving ? "none" : undefined,
      }}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && (event.animationName === "toast-out" || event.animationName === "toast-out-down")) remove(item.id);
      }}
      // a tap on the words hides a plain toast; one with «Отменить» stays until its button or its
      // time — hiding it looked like taking the tap back while the window ran on (D-142)
      onClick={item.action ? undefined : () => dismiss(item.id)}
    >
      <span className="min-w-0 flex-1">
        {item.subject || more > 0 ? (
          // which task it was, and how many more wait folded — the words alone were the same on every plaque
          <span className="flex min-w-0 items-baseline gap-2 text-[12px] leading-4 text-muted">
            {item.subject ? (
              <span className="min-w-0 truncate" data-testid="toast-subject">
                {item.subject}
              </span>
            ) : null}
            {more > 0 ? (
              <span className="nums shrink-0" data-testid="toast-more">
                ещё {more}
              </span>
            ) : null}
          </span>
        ) : null}
        <span className={compact ? "block truncate" : "block"}>{item.text}</span>
      </span>
      {item.action ? (
        <button
          type="button"
          className="shrink-0 font-display text-[14px] font-semibold text-accent"
          onClick={(event) => {
            event.stopPropagation();
            // taking an action back is heard as a step back, on every screen (D-204)
            if (item.action?.label === UNDO_LABEL) sound("back");
            item.action?.onClick();
            dismiss(item.id);
          }}
        >
          {item.action.label}
        </button>
      ) : null}
      {item.sticky ? (
        // the one other way out of a toast that does not leave by itself
        <button
          type="button"
          aria-label="Закрыть"
          className="-my-2 -mr-2 flex h-10 w-10 shrink-0 items-center justify-center text-[18px] leading-none text-muted"
          onClick={(event) => {
            event.stopPropagation();
            dismiss(item.id);
          }}
        >
          ×
        </button>
      ) : null}
      {item.action && !item.sticky ? <span ref={timer} aria-hidden className="toast-timer" /> : null}
    </div>
  );
}

/** A sheet is up (`Sheet` marks the body while one is): plaques leave the thumb's place for it. */
function subscribeSheet(changed: () => void): () => void {
  const watch = new MutationObserver(changed);
  watch.observe(document.body, { attributes: true, attributeFilter: ["data-sheet-open"] });
  return () => watch.disconnect();
}

function useSheetUp(): boolean {
  return useSyncExternalStore(
    subscribeSheet,
    () => document.body.hasAttribute("data-sheet-open"),
    () => false,
  );
}

/** Between the plaques and what the page can be scrolled to show above them. */
const ROOM_GAP_PX = 10;

/**
 * While plaques stand by the thumb, the page gets room below its end as tall as they are (D-266): the
 * keys of the last card can always be scrolled clear of them. Not on the computer — its screens scroll
 * inside their own panes and keep their toasts by the side.
 */
function usePlaqueRoom(stack: RefObject<HTMLDivElement | null>, on: boolean) {
  useLayoutEffect(() => {
    const node = stack.current;
    if (!on || !node || document.documentElement.dataset.surface === "desk") return;
    const body = document.body;
    const set = () => {
      body.style.paddingBottom = `${Math.ceil(node.getBoundingClientRect().height) + ROOM_GAP_PX}px`;
    };
    set();
    const watch = new ResizeObserver(set);
    watch.observe(node);
    return () => {
      watch.disconnect();
      body.style.paddingBottom = "";
    };
  }, [stack, on]);
}

/**
 * The stack. A toast that leaves plays its way out in place; then it is dropped and the ones
 * below glide up into its room (FLIP by hand, transform only) instead of jumping a toast's
 * height in one frame. Plain CSS and WAAPI — the host sits in the root layout, and framer
 * would ride along into every screen's first load (the login, the wall).
 */
export function ToastHost() {
  const toasts = useToastStore((state) => state.toasts);
  const remove = useToastStore((state) => state.remove);
  const nodes = useRef(new Map<number, HTMLDivElement>());
  const tops = useRef(new Map<number, { el: HTMLDivElement; top: number }>());
  // the plaques of actions that did not happen (D-266): a few at once, the rest folded; over an open
  // sheet they leave the thumb's place — its field and keys are there — for the top, small
  const sheetUp = useSheetUp();
  const plaques = plaquesOnScreen(toasts, sheetUp ? PLAQUES_OVER_SHEET : PLAQUES_SHOWN);
  const high = toasts.filter((toast) => !toast.action);
  const low = [...(sheetUp ? [] : plaques.shown), ...toasts.filter((toast) => toast.action && !toast.sticky)];
  // the low toasts stand on the keyboard while one is out, like everything docked (D-112) —
  // under it nobody would see «Отменить»; a toast covers no field, so no field guard
  const lowStack = useRef<HTMLDivElement>(null);
  useKeyboardDock(lowStack, low.length > 0, { cover: false });
  usePlaqueRoom(lowStack, !sheetUp && plaques.shown.length > 0);

  // a folded plaque let go (its retry went) never shows to play its way out
  const goneIds = plaques.gone.map((toast) => toast.id).join(",");
  useEffect(() => {
    for (const id of goneIds ? goneIds.split(",") : []) remove(Number(id));
  }, [goneIds, remove]);

  useLayoutEffect(() => {
    const next = new Map<number, { el: HTMLDivElement; top: number }>();
    for (const [id, el] of nodes.current) {
      const top = el.offsetTop;
      next.set(id, { el, top });
      // a plaque that moved to the other stack (a sheet opened or closed) is a new node there: it comes in, it does not glide
      const seen = tops.current.get(id);
      const was = seen?.el === el ? seen.top : undefined;
      // a new toast arrives with the action that raised it, usually the heaviest render of the tap
      if (was === undefined) el.getAnimations().forEach(fromNextFrame);
      if (was === undefined || was === top) continue;
      // the ones below glide into the room a toast left on the object spring, like any thing (D-166)
      const glide = objectMotion();
      fromNextFrame(
        el.animate([{ transform: `translateY(${was - top}px)` }, { transform: "translateY(0)" }], {
          duration: glide.ms,
          easing: glide.easing,
          composite: "add",
        }),
      );
    }
    tops.current = next;
  }, [toasts, sheetUp]);

  if (toasts.length === 0) return null;

  const item = (toast: Toast) => (
    <ToastItem
      key={toast.id}
      item={toast}
      compact={sheetUp && Boolean(toast.sticky)}
      // «ещё N» on the first plaque shown — the one the folded ones stand behind
      more={toast === plaques.shown[0] ? plaques.folded : 0}
      node={(el) => {
        if (el) nodes.current.set(toast.id, el);
        else nodes.current.delete(toast.id);
      }}
    />
  );

  return (
    <>
      {sheetUp && plaques.shown.length > 0 ? (
        // over an open sheet: at the very top, clear of the sheet's field and its button
        <div
          className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4"
          style={{ top: "calc(8px + env(safe-area-inset-top))" }}
          data-testid="toasts-over-sheet"
        >
          {plaques.shown.map(item)}
        </div>
      ) : null}
      {high.length > 0 ? (
        <div
          className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4"
          style={{ top: "calc(60px + env(safe-area-inset-top))" }}
        >
          {high.map(item)}
        </div>
      ) : null}
      {/* «Отменить», «Открыть»: where the thumb is, just above the tab bar — not a reach to the top (D-142) */}
      {low.length > 0 ? (
        <div
          ref={lowStack}
          className="above-tabbar pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4"
          // above a bar docked over the tab bar, if one is up (`useDockSpace`): never over its keys
          style={{ bottom: "calc(var(--tabbar-space) + var(--dock-space, 0px) + 10px)" }}
          data-testid="toasts-low"
        >
          {low.map(item)}
        </div>
      ) : null}
    </>
  );
}
