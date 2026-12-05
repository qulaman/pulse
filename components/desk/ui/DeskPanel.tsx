"use client";

import { X } from "lucide-react";
import { createContext, startTransition, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, ViewTransition, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject, type ViewTransitionInstance } from "react";
import { createPortal } from "react-dom";

import { modalOpen } from "@/components/desk/ui/layers";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import { clampPanel, PANEL_DEFAULT, PANEL_MAX, PANEL_MIN } from "@/lib/desk/frame";
import { PANEL_PICK, POPUP_SIZE } from "@/lib/desk/motion";
import { boxInSight, POP_EASE, POP_EASE_OUT, POP_IN_MS, POP_OUT_MS, popFlight, popOrigin, popReturn } from "@/lib/desk/pop";

/** A second click this soon after the window came is the tail of the double click that opened it. */
const STRAY_CLICK_MS = 500;

/** What Tab stops at inside the window. */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Tab never leaves the window for the page behind the veil (D-255): from outside it Tab comes to its
 * first control (Shift+Tab to its last), and at either end it goes round. The caret itself is not
 * taken from the page — the list's own arrows keep walking the things under the window (D-252).
 * A dialog or a sheet over the window keeps its own Tab, and so does a list or a calendar of the
 * window drawn outside its frame, or a field that took the key itself.
 */
function useTabInside(frame: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const box = frame.current;
      if (!box || modalOpen()) return;
      const active = document.activeElement as HTMLElement | null;
      if (active?.closest(".desk-pop")) return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      if (items.length === 0) return;
      const head = items[0];
      const tail = items[items.length - 1];
      if (!active || !box.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? tail : head).focus();
      } else if (event.shiftKey && active === head) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && active === tail) {
        event.preventDefault();
        head.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [frame]);
}

/**
 * Where the open thing stands (D-252): «center» — a window in the middle of the page, over the
 * screen it was opened from; every card a click opens (a task, a person, a meeting, a request) is
 * one. «right» — a column beside the screen, for what is worked on next to the page: the order
 * being confirmed.
 */
export type PanelSide = "center" | "right";

/**
 * How large the window is: «card» — a column of words as tall as they are; «large» — the same,
 * wider (a person with their figures); «wide» — two halves that scroll by themselves, of one height
 * whatever the task (D-233's «задача слева, переписка справа»).
 */
export type PopSize = "card" | "large" | "wide";

/** One `InPanel` asking for its place: `id` — that `InPanel`'s own, `key` — what it shows. */
type Claim = { id: string; key: string; side: PanelSide; size: PopSize; onClose: () => void };

export type DeskPanelApi = {
  /** Closes what is on top — the window when one is up, else the column; its `onClose` runs (a screen clears its `?id` there). */
  close: () => void;
  /** Something is open: a window, or the column. */
  isOpen: boolean;
  /** What is on top — the row it belongs to stays selected. */
  openKey: string | null;
  /** A window is up in the middle of the page. */
  windowed: boolean;
  /** The column stands beside the screen — with a window over it too. */
  beside: boolean;
  /** How large the window is. */
  size: PopSize;
};

type PanelInternals = {
  /** Where an `InPanel` draws: one element a place for the shell's life, put into the frame while it stands. */
  hosts: Record<PanelSide, HTMLElement | null>;
  /** The `InPanel` on top of each place — the one drawn there. */
  tops: Record<PanelSide, string | null>;
  claim: (id: string, key: string, onClose: () => void, side: PanelSide, size: PopSize) => void;
  rename: (id: string, key: string) => void;
  release: (id: string) => void;
};

const PanelContext = createContext<(DeskPanelApi & PanelInternals) | null>(null);

/**
 * True inside the window in the middle of the page (D-252). The window comes and goes as one
 * picture, out of the pressed place and back: a part that would fly on its own between the page and
 * the window (`Morph`) stays a part of that picture there.
 */
const WindowContext = createContext(false);

export function useInWindow(): boolean {
  return useContext(WindowContext);
}

function makeHost(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const element = document.createElement("div");
  element.className = "contents";
  return element;
}

/**
 * What is open on the desk, for the shell. Two places (D-252): the window in the middle of the page
 * and the column beside the screen; the window is over everything, so the column under it stays
 * where it was. In each place the claims stack: the newest is shown, and when it goes the one under
 * it comes back — a task opened from a person's card leaves the card where it was.
 *
 * Both move (D-184, D-252): the window grows out of what was pressed and goes back there, the column
 * comes in from the right edge, the thing shown changes in place. So they open and close inside
 * transitions, and what an `InPanel` draws is in its frame the moment the frame stands: a `host` is
 * one element made once and put into the frame by its ref — not a node the frame makes after it is
 * drawn, which would fill it a commit late, outside the move. The stack itself is kept at once
 * (`stack`), its picture for React a transition later when something comes: Esc right after a task
 * was opened closes that task, not the one under it, and a claim that comes after its `InPanel` has
 * gone (a quick close) is not there to come.
 */
export function useDeskPanelState() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [hosts] = useState<Record<PanelSide, HTMLElement | null>>(() => ({ center: makeHost(), right: makeHost() }));
  const stack = useRef<Claim[]>([]);
  /** The stack as it is now, to React: inside a transition when a frame may come or go with it. */
  const publish = useCallback((moving: boolean) => {
    const next = stack.current.slice();
    if (moving) startTransition(() => setClaims(next));
    else setClaims(next);
  }, []);

  const window_ = claims.findLast((claim) => claim.side === "center") ?? null;
  const column = claims.findLast((claim) => claim.side === "right") ?? null;
  const top = window_ ?? column;

  // ×, Esc and a click beside the window: the frame and what it shows go in one transition
  const closeTop = useCallback((side?: PanelSide) => {
    const shown = stack.current.findLast((claim) => (side ? claim.side === side : claim.side === "center")) ?? (side ? undefined : stack.current.at(-1));
    if (!shown) return;
    stack.current = stack.current.filter((claim) => claim !== shown);
    const next = stack.current.slice();
    startTransition(() => {
      setClaims(next);
      shown.onClose();
    });
  }, []);
  const close = useCallback(() => closeTop(), [closeTop]);
  const closeColumn = useCallback(() => closeTop("right"), [closeTop]);
  // an InPanel coming: on top, and its frame comes in moving
  const claim = useCallback(
    (id: string, key: string, onClose: () => void, side: PanelSide, size: PopSize) => {
      stack.current = [...stack.current.filter((c) => c.id !== id), { id, key, side, size, onClose }];
      publish(true);
    },
    [publish],
  );
  // the same InPanel showing another thing: on top again, as a new claim was — a result that lands
  // under a task opened meanwhile comes back over it
  const rename = useCallback(
    (id: string, key: string) => {
      const was = stack.current.find((c) => c.id === id);
      if (!was || was.key === key) return;
      stack.current = [...stack.current.filter((c) => c.id !== id), { ...was, key }];
      publish(false);
    },
    [publish],
  );
  // an InPanel gone with its screen: at once — a frame left standing over the next screen would be empty
  const release = useCallback(
    (id: string) => {
      if (!stack.current.some((c) => c.id === id)) return;
      stack.current = stack.current.filter((c) => c.id !== id);
      publish(false);
    },
    [publish],
  );

  const api = useMemo(
    () => ({
      close,
      isOpen: top !== null,
      openKey: top?.key ?? null,
      windowed: window_ !== null,
      beside: column !== null,
      size: window_?.size ?? "card",
      hosts,
      tops: { center: window_?.id ?? null, right: column?.id ?? null },
      claim,
      rename,
      release,
    }),
    [close, top, window_, column, hosts, claim, rename, release],
  );
  /** A frame's ref: its host goes into the frame as it stands. */
  const attach = useMemo(() => {
    const into = (side: PanelSide) => (element: HTMLElement | null) => {
      const host = hosts[side];
      if (element && host && host.parentNode !== element) element.appendChild(host);
    };
    return { center: into("center"), right: into("right") };
  }, [hosts]);
  return { api, attach, close, closeColumn, windowKey: window_?.key ?? null };
}

export function DeskPanelProvider({ value, children }: { value: DeskPanelApi & PanelInternals; children: ReactNode }) {
  return <PanelContext.Provider value={value}>{children}</PanelContext.Provider>;
}

export function useDeskPanel(): DeskPanelApi {
  const api = useContext(PanelContext);
  if (!api) throw new Error("useDeskPanel outside the desk shell");
  return api;
}

/**
 * The declarative way into the window: while this is mounted (and newest) its children render in
 * it — with the screen's own state and handlers, never a stale copy. `panelKey` names what is open
 * (`task:<id>`, `person:<id>`: the place on the page that stands for it is found by it, lib/desk/pop.ts);
 * ×, Esc and a click beside the window call `onClose`, which should unmount this (a screen drops
 * its `?id` there). Another `panelKey` is the same place in the stack showing another thing: drawn
 * in the same commit, the old thing changing into the new one in place when the screen's write says
 * `desk-pick` (`PANEL_PICK` of lib/desk/motion.ts); the content under the boundary is keyed by
 * `panelKey`, so another thing starts with its own state. `side` and `size` — where it stands and
 * how large (D-252); they do not change while it is mounted.
 */
export function InPanel({
  panelKey,
  onClose,
  side = "center",
  size = "card",
  children,
}: {
  panelKey: string;
  onClose: () => void;
  side?: PanelSide;
  size?: PopSize;
  children: ReactNode;
}) {
  const api = useContext(PanelContext);
  const id = useId();
  const closeRef = useRef(onClose);
  const keyRef = useRef(panelKey);
  const sideRef = useRef(side);
  const sizeRef = useRef(size);
  useLayoutEffect(() => {
    closeRef.current = onClose;
    keyRef.current = panelKey;
    sideRef.current = side;
    sizeRef.current = size;
  });
  const claim = api?.claim;
  const rename = api?.rename;
  const release = api?.release;
  useLayoutEffect(() => {
    if (!claim || !release) return;
    claim(id, keyRef.current, () => closeRef.current(), sideRef.current, sizeRef.current);
    return () => release(id);
  }, [claim, release, id]);
  useLayoutEffect(() => {
    rename?.(id, panelKey);
  }, [rename, id, panelKey]);
  const host = api?.hosts[side];
  if (!api || !host || api.tops[side] !== id) return null;
  return createPortal(
    <WindowContext.Provider value={side === "center"}>
      <ViewTransition update={PANEL_PICK} default="none">
        <div key={panelKey} data-panel-item="">
          {children}
        </div>
      </ViewTransition>
    </WindowContext.Provider>,
    host,
  );
}

/**
 * The column's edge towards the screen: drag it (or the arrows when focused) to resize; a double
 * click — back to the default width.
 */
function PanelEdge({ size, onResize }: { size: number; onResize: (size: number, phase: "move" | "end") => void }) {
  const drag = useRef<{ at: number; size: number; last: number } | null>(null);
  const [active, setActive] = useState(false);
  const step = (delta: number) => onResize(clampPanel(size + delta), "end");
  const release = () => {
    drag.current = null;
    setActive(false);
    document.documentElement.removeAttribute("data-desk-resizing");
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Ширина панели"
      aria-valuemin={PANEL_MIN}
      aria-valuemax={PANEL_MAX}
      aria-valuenow={size}
      tabIndex={0}
      title="Потяните, чтобы изменить ширину"
      data-testid="desk-panel-edge"
      data-active={active ? "" : undefined}
      className="desk-panel-edge absolute inset-y-0 -left-[3px] z-20 w-[7px] cursor-col-resize outline-none"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { at: event.clientX, size, last: size };
        setActive(true);
        document.documentElement.setAttribute("data-desk-resizing", "");
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start) return;
        // the column is on the right: its edge moving left makes it wider
        const next = clampPanel(start.size + (start.at - event.clientX));
        if (next === start.last) return;
        start.last = next;
        onResize(next, "move");
      }}
      onPointerUp={(event) => {
        const start = drag.current;
        if (!start) return;
        release();
        event.currentTarget.releasePointerCapture(event.pointerId);
        onResize(start.last, "end");
      }}
      onPointerCancel={() => {
        // the drag was taken away: what the mouse had moved goes back to where it started
        const start = drag.current;
        release();
        if (start && start.last !== start.size) onResize(start.size, "move");
      }}
      onDoubleClick={() => onResize(PANEL_DEFAULT, "end")}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") step(event.shiftKey ? 64 : 16);
        else if (event.key === "ArrowRight") step(event.shiftKey ? -64 : -16);
        else if (event.key === "Home") onResize(PANEL_MAX, "end");
        else if (event.key === "End") onResize(PANEL_MIN, "end");
        else if (event.key === "Enter") onResize(PANEL_DEFAULT, "end");
        else return;
        event.preventDefault();
      }}
    >
      <span aria-hidden className="desk-panel-edge-line pointer-events-none absolute inset-y-0 left-[3px] w-px" />
    </div>
  );
}

/**
 * The head of what the window shows (D-154 wave 3): the title and the words under it stay at the
 * top while the body scrolls; room is left for the «×».
 */
export function PanelHeader({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div data-testid="desk-panel-head" className={`sticky -top-4 z-[5] -mx-5 -mt-4 mb-1 border-b border-border/70 bg-surface px-5 pb-3 pr-14 pt-4 ${className}`}>
      {children}
    </div>
  );
}

function CloseButton({ onClose, label }: { onClose: () => void; label: string }) {
  return (
    // on the middle of the content's first line: 16 px from the top, as the content starts
    <div className="desk-panel-close absolute right-3 top-4 z-10">
      <Tooltip label="Закрыть" keys={["Esc"]} side="left">
        <button
          type="button"
          aria-label={label}
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors duration-[140ms] hover:bg-surface-2 hover:text-text"
        >
          <X aria-hidden size={16} />
        </button>
      </Tooltip>
    </div>
  );
}

/**
 * The column beside the screen (master–detail, D-153 §3): a part of the frame, not an overlay; its
 * own scroll, × and Esc close it. It holds what is worked on next to the page — the order being
 * confirmed (D-252); the content comes through `InPanel side="right"`. `onResize` — the shell lets its edge be dragged (D-154 wave 3): «move» while
 * the mouse drags (the shell moves the frame without a render), «end» once it lets go.
 */
export function DeskPanelColumn({
  onClose,
  attachHost,
  size = PANEL_DEFAULT,
  onResize,
}: {
  onClose: () => void;
  attachHost: (el: HTMLElement | null) => void;
  size?: number;
  onResize?: (size: number, phase: "move" | "end") => void;
}) {
  return (
    <aside aria-label="Панель" data-testid="desk-panel" data-side="right" className="relative z-10 flex min-h-0 flex-col border-l border-border bg-surface">
      {onResize ? <PanelEdge size={size} onResize={onResize} /> : null}
      <CloseButton onClose={onClose} label="Закрыть панель" />
      <div className="no-bar min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-4">
        <div ref={attachHost} className="contents" />
      </div>
    </aside>
  );
}

/**
 * What lies between the window and the page it was opened from (D-252): the page stays where it
 * was, dimmed and out of focus. One element for the shell's life — it only fades, so it goes as
 * softly as it comes while the window flies back; a click on it closes the window.
 */
export function DeskVeil({ on, onClose }: { on: boolean; onClose: () => void }) {
  // the veil comes under the pointer that opened the window: the second click of a habitual double
  // click is not a click beside the window
  // (in the commit itself: effects wait for the transition the veil comes with)
  const since = useRef(0);
  useLayoutEffect(() => {
    if (on) since.current = performance.now();
  }, [on]);
  const press = (event: ReactMouseEvent) => {
    if (event.detail >= 2 && performance.now() - since.current < STRAY_CLICK_MS) return;
    onClose();
  };
  return <button type="button" aria-label="Закрыть" tabIndex={-1} aria-hidden={!on} data-on={on ? "" : undefined} data-testid="desk-veil" className="desk-veil" onClick={press} />;
}

/**
 * The window in the middle of the page (D-252): every card a click opens — a task, a person, a
 * meeting, a request — over the screen it was opened from, which stays behind it under the veil.
 * It stands exactly in the middle of the window; ×, Esc and a click beside it close it. The content
 * comes through `InPanel`.
 *
 * It grows out of what was pressed and goes back there (lib/desk/pop.ts): the frame is one part of
 * the transition, its picture set over the tile at the start of the way in and at the end of the
 * way out. With nothing to fly from — a task opened by its address, a row scrolled away — it comes
 * out of the middle (app/desk/transitions.css). The caret stays where it was: the list's own keys
 * keep walking the things under the window; Tab walks the window's own controls only (`useTabInside`).
 */
export function DeskPopup({
  onClose,
  attachHost,
  size = "card",
  openKey,
}: {
  onClose: () => void;
  attachHost: (el: HTMLElement | null) => void;
  size?: PopSize;
  /** what is shown: the place on the page that stands for it is where the window comes from */
  openKey: string | null;
}) {
  const card = useRef<HTMLElement>(null);
  useTabInside(card);
  // where it came from, and what it showed then
  const from = useRef<{ place: Element | null; key: string | null }>({ place: null, key: null });
  // its box as it last stood: on the way out the frame is already out of the page
  const stood = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  const keyNow = useRef(openKey);
  useLayoutEffect(() => {
    keyNow.current = openKey;
  });
  // the window comes under the pointer that opened it: the second click of a habitual double click
  // would press whatever control of the card stands there
  const born = useRef(0);
  useLayoutEffect(() => {
    born.current = performance.now();
  }, []);
  const strayClick = (event: ReactMouseEvent) => {
    if (event.detail < 2 || performance.now() - born.current > STRAY_CLICK_MS) return;
    event.preventDefault();
    event.stopPropagation();
  };
  useLayoutEffect(() => {
    const frame = card.current;
    if (!frame) return;
    const mark = () => {
      const box = frame.getBoundingClientRect();
      if (box.width > 0) stood.current = { left: box.left, top: box.top, width: box.width, height: box.height };
    };
    mark();
    const watch = new ResizeObserver(mark);
    watch.observe(frame);
    window.addEventListener("resize", mark);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", mark);
    };
  }, []);

  const flyIn = (instance: ViewTransitionInstance) => {
    const frame = card.current;
    const place = popOrigin(keyNow.current, frame);
    from.current = { place, key: keyNow.current };
    const at = boxInSight(place);
    const box = frame?.getBoundingClientRect();
    if (!at || !box) return;
    // the way in from the middle (the stylesheet's) gives way to the way from the place
    for (const animation of instance.new.getAnimations()) animation.cancel();
    instance.new.animate(
      [
        { transform: popFlight(at, box), opacity: 0 },
        { opacity: 1, offset: 0.4 },
        { transform: "none", opacity: 1 },
      ],
      { duration: POP_IN_MS, easing: POP_EASE, fill: "both" },
    );
  };
  const flyOut = (instance: ViewTransitionInstance) => {
    const box = stood.current;
    const key = keyNow.current;
    const at = boxInSight(popReturn(key, from.current.place, from.current.key === key));
    if (!at || !box) return;
    for (const animation of instance.old.getAnimations()) animation.cancel();
    instance.old.animate(
      [
        { transform: "none", opacity: 1 },
        { opacity: 1, offset: 0.45 },
        { transform: popFlight(at, box), opacity: 0 },
      ],
      { duration: POP_OUT_MS, easing: POP_EASE_OUT, fill: "both" },
    );
  };

  return (
    <ViewTransition enter="desk-pop-in" exit="desk-pop-out" update={POPUP_SIZE} default="none" onEnter={flyIn} onExit={flyOut}>
      <aside ref={card} role="dialog" aria-modal="true" aria-label="Карточка" data-testid="desk-panel" data-side="center" data-size={size} className="desk-popup" onClickCapture={strayClick}>
        <CloseButton onClose={onClose} label="Закрыть" />
        <div className="desk-popup-body no-bar">
          <div ref={attachHost} className="contents" />
        </div>
      </aside>
    </ViewTransition>
  );
}
