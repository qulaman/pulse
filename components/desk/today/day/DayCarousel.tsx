"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import { T } from "./motion";

/*
 * A carousel of cards in a row (D-250): the director's lists on «Сегодня» stand as cards leafed
 * sideways. The track is the browser's own horizontal scroll — the wheel and the trackpad scroll it
 * natively (a vertical wheel still scrolls the page), touch swipes it, a mouse drags it, the arrows
 * in the list's head leaf it, ← / → walk its cards. What the arrows know lives in a small store of
 * the carousel's own, so a scroll re-renders the two arrows and nothing else.
 */

/** Where the track can still go: back (left) and on (right). Neither — everything fits. */
type Edges = { back: boolean; next: boolean };
const FITS: Edges = { back: false, next: false };

/** How far a pressed mouse moves before the press is a drag — and the click that ends it no click. */
const DRAG_FROM = 6;

/** A card the track walks: the focusable root of a card or a link-card. */
const ITEM = "[data-carousel-item]";

type Drag = { pointer: number; x: number; left: number; moved: boolean };

/**
 * The carousel's state and moves, one per list (`useDayCarousel`): the track attaches itself, the
 * arrows subscribe to its edges.
 */
class Carousel {
  private track: HTMLElement | null = null;
  private edges: Edges = FITS;
  private listeners = new Set<() => void>();
  private drag: Drag | null = null;
  /** a drag just ended: the click it ends with is swallowed */
  private swallow = false;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  read = () => this.edges;

  attach(track: HTMLElement | null) {
    this.track = track;
    if (!track) this.set(FITS);
  }

  /** Reads where the track stands: the arrows, and the fade on the side that has more. */
  measure = () => {
    const track = this.track;
    if (!track) return;
    const max = track.scrollWidth - track.clientWidth;
    const back = track.scrollLeft > 1;
    const next = track.scrollLeft < max - 1;
    track.toggleAttribute("data-back", back);
    track.toggleAttribute("data-next", next);
    this.set({ back, next });
  };

  private set(edges: Edges) {
    if (edges.back === this.edges.back && edges.next === this.edges.next) return;
    this.edges = edges;
    for (const listener of this.listeners) listener();
  }

  /** The room the cards stand in: the track less its own padding, where a card is wholly seen. */
  private view(): { left: number; right: number } | null {
    const track = this.track;
    if (!track) return null;
    const box = track.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(track).scrollPaddingLeft) || 0;
    return { left: box.left + pad, right: box.right - pad };
  }

  private items(): HTMLElement[] {
    return this.track ? [...this.track.querySelectorAll<HTMLElement>(ITEM)] : [];
  }

  private go(left: number) {
    const track = this.track;
    if (!track) return;
    const max = track.scrollWidth - track.clientWidth;
    track.scrollTo({ left: Math.max(0, Math.min(max, left)), behavior: "smooth" });
  }

  /**
   * A press of an arrow: the visible width less one card. On — the first card not wholly seen on the
   * right becomes the first seen; back — the one cut on the left becomes the last seen, the row
   * still starting at a card's edge.
   */
  step = (direction: 1 | -1) => {
    const track = this.track;
    const view = this.view();
    if (!track || !view) return;
    const boxes = this.items().map((item) => item.getBoundingClientRect());
    if (direction > 0) {
      const cut = boxes.find((box) => box.right > view.right + 1);
      if (!cut) return this.go(track.scrollWidth);
      const shift = cut.left - view.left;
      // a card wider than the view: one card on
      return this.go(track.scrollLeft + (shift > 1 ? shift : cut.width));
    }
    const cut = [...boxes].reverse().find((box) => box.left < view.left - 1);
    if (!cut) return this.go(0);
    const want = track.scrollLeft + (cut.right - view.right);
    const start = boxes.map((box) => track.scrollLeft + (box.left - view.left)).find((at) => at >= want - 1 && at < track.scrollLeft - 1);
    this.go(start ?? want);
  };

  /**
   * Brings a card wholly into the track's view, sideways only — the page stays where it is. The row
   * comes to rest on a card's edge, as the snap would put it: a card cut on the left starts the
   * view, one cut on the right ends it.
   */
  reveal = (item: HTMLElement) => {
    const track = this.track;
    const view = this.view();
    if (!track || !view || !track.contains(item)) return;
    const box = item.getBoundingClientRect();
    const at = track.scrollLeft;
    const width = view.right - view.left;
    const start = at + (box.left - view.left);
    const end = at + (box.right - view.left);
    if (start < at - 1) return this.go(start);
    if (end <= at + width + 1) return;
    const starts = this.items().map((card) => at + (card.getBoundingClientRect().left - view.left));
    this.go(starts.find((edge) => edge >= end - width - 1) ?? start);
  };

  /* ---- the mouse drags the track; touch and the trackpad scroll it natively ---- */

  down = (event: PointerEvent<HTMLElement>) => {
    const track = this.track;
    if (!track || event.pointerType !== "mouse" || event.button !== 0) return;
    if (track.scrollWidth <= track.clientWidth + 1) return;
    this.drag = { pointer: event.pointerId, x: event.clientX, left: track.scrollLeft, moved: false };
  };

  move = (event: PointerEvent<HTMLElement>) => {
    const track = this.track;
    const drag = this.drag;
    if (!track || !drag || event.pointerId !== drag.pointer) return;
    // the button was let go where the track could not hear it (outside it, in another window):
    // a hand with no button down drags nothing
    if ((event.buttons & 1) === 0) {
      if (drag.moved && track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
      this.cancel();
      return;
    }
    const dx = event.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < DRAG_FROM) return;
      drag.moved = true;
      track.setPointerCapture(event.pointerId);
      // no snapping and no smoothing under the hand: the track follows it 1:1
      track.setAttribute("data-drag", "");
      window.getSelection()?.removeAllRanges();
    }
    track.scrollLeft = drag.left - dx;
  };

  up = (event: PointerEvent<HTMLElement>) => {
    const track = this.track;
    const drag = this.drag;
    if (!track || !drag || event.pointerId !== drag.pointer) return;
    this.drag = null;
    if (!drag.moved) return;
    if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
    track.removeAttribute("data-drag");
    // the click that ends a drag opens nothing; a release with no click forgets it
    this.swallow = true;
    window.setTimeout(() => {
      this.swallow = false;
    }, 0);
    // the row rests on a card's edge: the nearest one
    const view = this.view();
    if (!view) return;
    const starts = this.items().map((item) => track.scrollLeft + (item.getBoundingClientRect().left - view.left));
    const nearest = starts.reduce((best, at) => (Math.abs(at - track.scrollLeft) < Math.abs(best - track.scrollLeft) ? at : best), track.scrollLeft);
    this.go(nearest);
  };

  cancel = () => {
    this.drag = null;
    this.track?.removeAttribute("data-drag");
  };

  click = (event: MouseEvent<HTMLElement>) => {
    if (!this.swallow) return;
    this.swallow = false;
    event.preventDefault();
    event.stopPropagation();
  };

  /* ---- the keyboard: ← / → walk the cards, a focused card is brought into view ---- */

  key = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const item = event.target instanceof HTMLElement ? event.target : null;
    if (!item?.matches(ITEM)) return;
    const items = this.items();
    const next = items[items.indexOf(item) + (event.key === "ArrowRight" ? 1 : -1)];
    // the track's own arrow scroll never runs: the cards are the steps
    event.preventDefault();
    if (!next) return;
    next.focus({ preventScroll: true });
    this.reveal(next);
  };

  /**
   * A card reached by the keyboard (Tab) comes wholly into view. A press of the mouse focuses a card
   * too, and that one stays put: the row moving under the press would carry the release elsewhere.
   */
  focus = (event: { target: EventTarget }) => {
    const item = event.target;
    if (item instanceof HTMLElement && item.matches(ITEM) && item.matches(":focus-visible")) this.reveal(item);
  };
}

/** One carousel's state, for its track and its arrows (they stand apart: the arrows in the list's head). */
export function useDayCarousel(): Carousel {
  const [carousel] = useState(() => new Carousel());
  return carousel;
}

/**
 * The arrows ‹ › of a carousel, for its list's head: a press leafs by the visible width less one
 * card; an arrow with nowhere to go is off; both are gone while everything fits.
 */
export function DayArrows({ of }: { of: Carousel }) {
  const edges = useSyncExternalStore(of.subscribe, of.read, () => FITS);
  if (!edges.back && !edges.next) return null;
  return (
    <span className="day-arrows">
      <button type="button" className="day-ghost day-arrow desk-focus" aria-label="Назад" title="Назад" disabled={!edges.back} onClick={() => of.step(-1)} data-testid="day-carousel-back">
        <ChevronLeft size={16} strokeWidth={2.25} aria-hidden />
      </button>
      <button type="button" className="day-ghost day-arrow desk-focus" aria-label="Дальше" title="Дальше" disabled={!edges.next} onClick={() => of.step(1)} data-testid="day-carousel-next">
        <ChevronRight size={16} strokeWidth={2.25} aria-hidden />
      </button>
    </span>
  );
}

/**
 * The track: the cards in a row, of one width and of one height (the tallest), keyed by the caller.
 * A card that comes fades in at its place, one that goes fades out and the rest close up sideways;
 * the first paint stands still. A card that takes the keyboard's cursor or is opened in the panel
 * (`data-cursor`, `aria-current`) is brought into view.
 */
export function DayCarousel({ of, label, testId, children }: { of: Carousel; label: string; testId?: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const keys = Children.toArray(children)
    .map((child) => (isValidElement(child) ? String(child.key) : ""))
    .join(" ");

  // the cards came or went: no snap while they slide to their places (today-work.css `[data-hold]`)
  useLayoutEffect(() => {
    const node = track.current;
    if (!node) return;
    node.setAttribute("data-hold", "");
    const timer = window.setTimeout(() => node.removeAttribute("data-hold"), T.screen * 1000);
    return () => window.clearTimeout(timer);
  }, [keys]);

  useEffect(() => {
    const node = track.current;
    const cards = row.current;
    if (!node || !cards) return;
    of.attach(node);
    node.addEventListener("scroll", of.measure, { passive: true });
    // a link or a photo dragged out of a card would end the drag of the track (the browser's own
    // drag; Motion keeps `onDragStart` for its gesture, so the listener is the DOM's)
    const still = (event: DragEvent) => event.preventDefault();
    node.addEventListener("dragstart", still);
    // the track's own width and the row's: a card that came or went changes the second
    const sizes = new ResizeObserver(of.measure);
    sizes.observe(node);
    sizes.observe(cards);
    const marks = new MutationObserver((records) => {
      for (const record of records) {
        const item = record.target;
        if (!(item instanceof HTMLElement) || !item.matches(ITEM) || record.oldValue !== null) continue;
        if (item.hasAttribute("data-cursor") || item.getAttribute("aria-current") === "true") of.reveal(item);
      }
    });
    marks.observe(cards, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["data-cursor", "aria-current"] });
    of.measure();
    return () => {
      node.removeEventListener("scroll", of.measure);
      node.removeEventListener("dragstart", still);
      sizes.disconnect();
      marks.disconnect();
      of.attach(null);
    };
  }, [of]);

  return (
    <motion.div
      ref={track}
      layoutScroll
      role="group"
      aria-label={label}
      className="day-carousel"
      data-testid={testId}
      onPointerDown={of.down}
      onPointerMove={of.move}
      onPointerUp={of.up}
      onPointerCancel={of.cancel}
      onClickCapture={of.click}
      onKeyDown={of.key}
      onFocus={of.focus}
    >
      <div ref={row} className="day-carousel-row">
        <AnimatePresence initial={false} mode="popLayout">
          {children}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
