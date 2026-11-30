"use client";

import { X } from "lucide-react";
import { createContext, startTransition, useCallback, useContext, useId, useLayoutEffect, useMemo, useRef, useState, ViewTransition, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Tooltip } from "@/components/desk/ui/Tooltip";
import { clampDock, clampPanel, DOCK_AUTO_MIN, DOCK_MAX, DOCK_MIN, dockAutoMaxCss, dockHeightCss, PANEL_DEFAULT, PANEL_MAX, PANEL_MIN } from "@/lib/desk/frame";
import { PANEL_PICK } from "@/lib/desk/motion";

/**
 * Where the panel stands: beside the screen (a column on the right, the desk's own) or under it —
 * «Задачи», whose list is a grid of cards and keeps its width (D-233).
 */
export type PanelSide = "right" | "bottom";

/** One thing asking for the panel: a node given to `open`, or an `InPanel` rendering into it (`id` — that `InPanel`'s own). */
type Claim = { id: string; key: string; side: PanelSide; onClose?: () => void; node?: ReactNode };

export type DeskPanelApi = {
  /** Shows `node` in the right-hand panel; `key` names what is open (a task's id, an errand's). */
  open: (node: ReactNode, options?: { key?: string; onClose?: () => void; side?: PanelSide }) => void;
  /** Closes what the panel shows; its `onClose` runs (a screen clears its `?id` there). */
  close: () => void;
  isOpen: boolean;
  /** What is shown now — the row it belongs to stays selected. */
  openKey: string | null;
  /** Where the thing shown stands; «right» while nothing is open. */
  side: PanelSide;
};

type PanelInternals = {
  /** Where an `InPanel` draws: one element for the shell's life, put into the column while it stands. */
  host: HTMLElement | null;
  /** The `InPanel` on top of the stack — the one drawn. */
  topId: string | null;
  claim: (id: string, key: string, onClose: () => void, side: PanelSide) => void;
  rename: (id: string, key: string) => void;
  release: (id: string) => void;
};

const PanelContext = createContext<(DeskPanelApi & PanelInternals) | null>(null);

const IMPERATIVE = "__open";

/**
 * The panel's state for the shell. Claims stack: the newest is shown, and when it goes the one
 * under it comes back — a task opened over an unsent order leaves the order where it was.
 *
 * The panel moves (D-184): it comes in from the right edge and leaves there, the thing in it
 * changes in place. So it opens and closes inside transitions, and what an `InPanel` draws is in
 * the column the moment the column stands: `host` is one element made once and put into the column
 * by its ref — not a node the column makes after it is drawn, which would fill it a commit late,
 * outside the move. The stack itself is kept at once (`stack`), its picture for React a transition
 * later when something comes: Esc right after a task was opened closes that task, not the one under
 * it, and a claim that comes after its `InPanel` has gone (a quick close) is not there to come.
 */
export function useDeskPanelState() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [host] = useState<HTMLElement | null>(() => {
    if (typeof document === "undefined") return null;
    const element = document.createElement("div");
    element.className = "contents";
    return element;
  });
  const stack = useRef<Claim[]>([]);
  /** The stack as it is now, to React: inside a transition when the column may come or go with it. */
  const publish = useCallback((moving: boolean) => {
    const next = stack.current.slice();
    if (moving) startTransition(() => setClaims(next));
    else setClaims(next);
  }, []);

  const top = claims.at(-1) ?? null;

  // × and Esc: the panel and what it shows go in one transition — the column leaves with its content
  const close = useCallback(() => {
    const shown = stack.current.at(-1);
    if (!shown) return;
    stack.current = stack.current.filter((claim) => claim !== shown);
    const next = stack.current.slice();
    startTransition(() => {
      setClaims(next);
      shown.onClose?.();
    });
  }, []);
  const open = useCallback<DeskPanelApi["open"]>(
    (node, options) => {
      const key = options?.key ?? IMPERATIVE;
      stack.current = [...stack.current.filter((claim) => claim.node === undefined || claim.key !== key), { id: `${IMPERATIVE}:${key}`, key, side: options?.side ?? "right", node, onClose: options?.onClose }];
      publish(true);
    },
    [publish],
  );
  // an InPanel coming: on top, and the column comes in moving
  const claim = useCallback(
    (id: string, key: string, onClose: () => void, side: PanelSide) => {
      stack.current = [...stack.current.filter((c) => c.id !== id), { id, key, side, onClose }];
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
  // an InPanel gone with its screen: at once — a column left standing over the next screen would be empty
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
      open,
      close,
      isOpen: top !== null,
      openKey: top && top.key !== IMPERATIVE ? top.key : null,
      side: top?.side ?? "right",
      host,
      topId: top && top.node === undefined ? top.id : null,
      claim,
      rename,
      release,
    }),
    [open, close, top, host, claim, rename, release],
  );
  /** The column's ref: the host goes into the column as it stands. */
  const attachHost = useCallback(
    (element: HTMLElement | null) => {
      if (element && host && host.parentNode !== element) element.appendChild(host);
    },
    [host],
  );
  return { api, node: top?.node ?? null, attachHost, close };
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
 * The declarative way into the panel: while this is mounted (and newest) its children render in
 * the panel — with the screen's own state and handlers, never a stale copy. `panelKey` names what
 * is open; × and Esc call `onClose`, which should unmount this (a screen drops its `?id` there).
 * Another `panelKey` is the same place in the stack showing another thing: drawn in the same
 * commit, the old thing changing into the new one in place when the screen's write says
 * `desk-pick` (`PANEL_PICK` of lib/desk/motion.ts); the content under the boundary is keyed by
 * `panelKey`, so another thing starts with its own state. `side` — where it stands: «bottom» puts
 * it under the screen, as wide as the screen (D-233); it is read once, when the thing comes.
 */
export function InPanel({ panelKey, onClose, side = "right", children }: { panelKey: string; onClose: () => void; side?: PanelSide; children: ReactNode }) {
  const api = useContext(PanelContext);
  const id = useId();
  const closeRef = useRef(onClose);
  const keyRef = useRef(panelKey);
  const sideRef = useRef(side);
  useLayoutEffect(() => {
    closeRef.current = onClose;
    keyRef.current = panelKey;
    sideRef.current = side;
  });
  const claim = api?.claim;
  const rename = api?.rename;
  const release = api?.release;
  useLayoutEffect(() => {
    if (!claim || !release) return;
    claim(id, keyRef.current, () => closeRef.current(), sideRef.current);
    return () => release(id);
  }, [claim, release, id]);
  useLayoutEffect(() => {
    rename?.(id, panelKey);
  }, [rename, id, panelKey]);
  if (!api?.host || api.topId !== id) return null;
  return createPortal(
    <ViewTransition update={PANEL_PICK} default="none">
      <div key={panelKey} data-panel-item="">
        {children}
      </div>
    </ViewTransition>,
    api.host,
  );
}

/**
 * The panel's edge towards the screen: drag it (or the arrows when focused) to resize; a double
 * click — back to the default. The right-hand panel's is its left edge and changes the width; the
 * panel under the screen has it on top and changes the height (D-233).
 */
function PanelEdge({
  side,
  size,
  measure,
  onResize,
}: {
  side: PanelSide;
  /** the kept size; null — the panel under the screen is as tall as its task (D-240) */
  size: number | null;
  /** the size as it is drawn now */
  measure?: () => number;
  /** null — back to the size it has before anybody drags it; «cancel» — the drag was taken away */
  onResize: (size: number | null, phase: "move" | "end" | "cancel") => void;
}) {
  const drag = useRef<{ at: number; size: number; last: number } | null>(null);
  const [active, setActive] = useState(false);
  const under = side === "bottom";
  const clamp = (value: number) => (under ? clampDock(value, window.innerHeight) : clampPanel(value));
  const [least, most] = under ? [DOCK_MIN, DOCK_MAX] : [PANEL_MIN, PANEL_MAX];
  // the size it has before anybody drags it: the right-hand panel's width, the task's own height under the screen
  const usual = () => (under ? null : PANEL_DEFAULT);
  // the size as it is drawn: a height kept on a tall monitor is held down by a smaller window
  // (`dockHeightCss`), and a panel as tall as its task has no kept number at all — a move starts
  // from what the eye sees
  const drawn = () => clamp(measure ? measure() : (size ?? PANEL_DEFAULT));
  const step = (delta: number) => onResize(clamp(drawn() + delta), "end");
  const place = (event: { clientX: number; clientY: number }) => (under ? event.clientY : event.clientX);
  const release = () => {
    drag.current = null;
    setActive(false);
    document.documentElement.removeAttribute("data-desk-resizing");
  };
  return (
    <div
      role="separator"
      aria-orientation={under ? "horizontal" : "vertical"}
      aria-label={under ? "Высота панели" : "Ширина панели"}
      aria-valuemin={least}
      aria-valuemax={most}
      aria-valuenow={size ?? least}
      aria-valuetext={under && size === null ? "по высоте задачи" : undefined}
      tabIndex={0}
      title={under ? "Потяните, чтобы изменить высоту" : "Потяните, чтобы изменить ширину"}
      data-testid="desk-panel-edge"
      data-active={active ? "" : undefined}
      className={`desk-panel-edge absolute z-20 outline-none ${under ? "inset-x-0 -top-[3px] h-[7px] cursor-row-resize" : "inset-y-0 -left-[3px] w-[7px] cursor-col-resize"}`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        const from = drawn();
        drag.current = { at: place(event), size: from, last: from };
        setActive(true);
        document.documentElement.setAttribute("data-desk-resizing", under ? "row" : "");
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start) return;
        // the panel is on the far side: its edge moving towards the screen makes it bigger
        const next = clamp(start.size + (start.at - place(event)));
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
        if (start && start.last !== start.size) onResize(start.size, "cancel");
      }}
      onDoubleClick={() => onResize(usual(), "end")}
      onKeyDown={(event) => {
        const more = under ? "ArrowUp" : "ArrowLeft";
        const less = under ? "ArrowDown" : "ArrowRight";
        if (event.key === more) step(event.shiftKey ? 64 : 16);
        else if (event.key === less) step(event.shiftKey ? -64 : -16);
        else if (event.key === "Home") onResize(clamp(most), "end");
        else if (event.key === "End") onResize(least, "end");
        else if (event.key === "Enter") onResize(usual(), "end");
        else return;
        event.preventDefault();
      }}
    >
      <span aria-hidden className={`desk-panel-edge-line pointer-events-none absolute ${under ? "inset-x-0 top-[3px] h-px" : "inset-y-0 left-[3px] w-px"}`} />
    </div>
  );
}

/**
 * The head of what the panel shows (D-154 wave 3): the title and the words under it stay at the
 * top of the panel while its body scrolls; room is left for the panel's ×.
 */
export function PanelHeader({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div data-testid="desk-panel-head" className={`sticky -top-4 z-[5] -mx-5 -mt-4 mb-1 border-b border-border/70 bg-surface px-5 pb-3 pr-14 pt-4 ${className}`}>
      {children}
    </div>
  );
}

/**
 * The panel (master–detail, D-153 §3): a part of the frame, not an overlay; its own scroll, × and
 * Esc close it. The content comes either from `open(node)` or through `InPanel`. On the right it is
 * a column of the grid; `side="bottom"` — a strip under the screen, as wide as the screen, whose
 * content lays itself out and scrolls by its own parts (D-233); until its edge is dragged it is as
 * tall as what it shows (D-240). `onResize` — the shell lets the
 * edge towards the screen be dragged (D-154 wave 3): «move» while the mouse drags (the shell moves
 * the frame without a render), «end» once it lets go.
 */
export function DeskPanelColumn({
  node,
  onClose,
  attachHost,
  side = "right",
  size = null,
  onResize,
}: {
  node: ReactNode;
  onClose: () => void;
  attachHost: (el: HTMLElement | null) => void;
  side?: PanelSide;
  /** the width on the right; under the screen the kept height, or null — as tall as its task (D-240) */
  size?: number | null;
  /** «end» with null — the kept size is let go */
  onResize?: (size: number | null, phase: "move" | "end") => void;
}) {
  const under = side === "bottom";
  const frame = useRef<HTMLElement>(null);
  // under the screen with no kept height the panel is as tall as the task in it, up to a little
  // under half the window; and it only grows while it is open — walking from a long task to a short
  // one never makes the cards above jump (D-240)
  const [floor, setFloor] = useState(0);
  // the edge is under the mouse: the strip's height is the hand's, the floor does not follow it
  const dragging = useRef(false);
  const auto = under && size === null;
  useLayoutEffect(() => {
    const node = frame.current;
    if (!under || !node) return;
    const root = document.documentElement.style;
    const mark = () => {
      // its box, not its picture: the panel comes in a little smaller than it stands
      const height = node.offsetHeight;
      // the toasts at the foot stand above the panel, whatever its height
      root.setProperty("--desk-dock-h", `${height}px`);
      if (!dragging.current) setFloor((was) => (height > was ? height : was));
    };
    mark();
    const watch = new ResizeObserver(mark);
    watch.observe(node);
    return () => {
      watch.disconnect();
      root.removeProperty("--desk-dock-h");
    };
  }, [under]);
  const style: CSSProperties | undefined = !under
    ? undefined
    : auto
      ? { maxHeight: dockAutoMaxCss(), minHeight: `min(max(${DOCK_AUTO_MIN}px, ${floor}px), ${dockAutoMaxCss()})` }
      : { height: dockHeightCss(size ?? DOCK_MIN) };
  // the edge under the mouse moves the strip itself, without a render; the height is kept once it lets go
  const resize = (next: number | null, phase: "move" | "end" | "cancel") => {
    const node = frame.current;
    if (!under || !node) {
      if (phase !== "cancel") onResize?.(next, phase);
      else if (next !== null) onResize?.(next, "move");
      return;
    }
    dragging.current = phase === "move";
    if (phase === "cancel") {
      // back to what React drew
      node.style.height = auto ? "" : dockHeightCss(size ?? DOCK_MIN);
      node.style.maxHeight = auto ? (style?.maxHeight as string) : "";
      node.style.minHeight = auto ? (style?.minHeight as string) : "";
      return;
    }
    if (next !== null) {
      node.style.height = dockHeightCss(next);
      node.style.maxHeight = "none";
      node.style.minHeight = "0px";
    }
    if (phase === "end") {
      if (next === null) setFloor(0);
      onResize?.(next, "end");
    }
  };
  return (
    <aside
      ref={frame}
      aria-label="Панель"
      data-testid="desk-panel"
      data-side={side}
      data-auto={auto ? "" : undefined}
      className={`relative z-10 flex min-h-0 flex-col bg-surface ${under ? "shrink-0 border-t border-border" : "border-l border-border"}`}
      style={style}
    >
      {onResize ? <PanelEdge side={side} size={under ? size : (size ?? PANEL_DEFAULT)} measure={under ? () => frame.current?.offsetHeight ?? DOCK_MIN : undefined} onResize={resize} /> : null}
      {/* on the middle of the content's first line: 16 px from the top, as the content starts */}
      <div className="desk-panel-close absolute right-3 top-4 z-10">
        <Tooltip label="Закрыть" keys={["Esc"]} side="left">
          <button
            type="button"
            aria-label="Закрыть панель"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors duration-[140ms] hover:bg-surface-2 hover:text-text"
          >
            <X aria-hidden size={16} />
          </button>
        </Tooltip>
      </div>
      <div className={`no-bar min-h-0 flex-1 ${under ? "flex flex-col overflow-hidden" : "overflow-y-auto px-5 pb-6 pt-4"}`}>
        {node}
        <div ref={attachHost} className="contents" />
      </div>
    </aside>
  );
}
