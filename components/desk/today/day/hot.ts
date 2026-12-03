import { useCallback, useRef } from "react";

/*
 * Linking under the hand on «Сегодня» (D-250): a thing of the day stands in several places at once —
 * an event is a brick on «Линия дня» and a row of «Лента дня», a meeting is a segment under the line
 * and a tile of «Встречи и сроки», a deadline is a diamond, a tile and the feed's row of its task.
 * Each place says what it is by plain attributes — `data-ev` (the wall's event ids, space-separated),
 * `data-cal` (a meeting's id), `data-task` (a task's id) — and the page's root, under the hand, marks
 * every place that shares an id with the one pointed at. All of it is DOM attributes read by CSS
 * (app/desk/today-line.css, today-feed.css): nothing re-renders as the hand moves.
 */

/** The attributes that tie places of the day together. */
const LINKS = ["ev", "cal", "task"] as const;
const LINKED = LINKS.map((name) => `[data-${name}]`).join(",");
/** Set on the root by `useHotLinks`, so a card finds the root it stands under. */
const ROOT = "data-hot-root";

/** The selector of every place that shares an id with `el`: `[data-ev~="a"],[data-task~="t1"]…`. */
function linkedTo(el: Element): string {
  const parts: string[] = [];
  for (const name of LINKS) {
    const ids = el.getAttribute(`data-${name}`);
    if (!ids) continue;
    for (const id of ids.split(/\s+/)) if (id) parts.push(`[data-${name}~="${id.replace(/["\\]/g, "\\$&")}"]`);
  }
  return parts.join(",");
}

/** Listens on the root; gives back what undoes it. */
function attach(root: HTMLElement): () => void {
  root.setAttribute(ROOT, "");
  let current: Element | null = null;
  let lit: Element[] = [];

  const clear = () => {
    for (const el of lit) el.removeAttribute("data-hot");
    lit = [];
    current = null;
    root.removeAttribute("data-sift");
  };
  const light = (target: EventTarget | null) => {
    const found = target instanceof Element ? target.closest(LINKED) : null;
    const link = found && root.contains(found) ? found : null;
    // the hand moves inside the same place: nothing changes
    if (link === current) return;
    clear();
    const selector = link ? linkedTo(link) : "";
    if (!link || !selector) return;
    current = link;
    lit = [...root.querySelectorAll(selector)];
    for (const el of lit) el.setAttribute("data-hot", "");
    root.setAttribute("data-sift", "");
  };
  const enter = (event: Event) => light(event.target);
  // the hand or the focus leaves the page's root: nothing is under it any more (a move to another
  // place inside the root is told by that place's own `over`)
  const leave = (event: PointerEvent | FocusEvent) => {
    const to = event.relatedTarget;
    if (!(to instanceof Node) || !root.contains(to)) clear();
  };

  root.addEventListener("pointerover", enter);
  root.addEventListener("pointerout", leave);
  root.addEventListener("focusin", enter);
  root.addEventListener("focusout", leave);
  return () => {
    root.removeEventListener("pointerover", enter);
    root.removeEventListener("pointerout", leave);
    root.removeEventListener("focusin", enter);
    root.removeEventListener("focusout", leave);
    clear();
    root.removeAttribute(ROOT);
    root.removeAttribute("data-only");
  };
}

/**
 * The page's linking under the hand, as a ref callback for the root that holds the line, the feed
 * and the agenda: pointing at (or focusing) a place sets `data-hot` on every place of the root that
 * shares an id with it, and `data-sift` on the root while anything is hot.
 */
export function useHotLinks(): (root: HTMLElement | null) => void {
  const undo = useRef<(() => void) | null>(null);
  return useCallback((root: HTMLElement | null) => {
    undo.current?.();
    undo.current = root ? attach(root) : null;
  }, []);
}

/**
 * The feed's sieve («5 выдано» pressed) mirrored on the root as `data-only="<kind>"`, so the line
 * steps back the bricks of the other kinds by CSS. `from` — any element inside the root; gives back
 * what takes the mark off. Outside a root (a sandbox without one) — nothing.
 */
export function mirrorOnly(from: Element | null, kind: string | null): () => void {
  const root = from?.closest<HTMLElement>(`[${ROOT}]`) ?? null;
  if (!root || !kind) return () => undefined;
  root.setAttribute("data-only", kind);
  return () => {
    if (root.getAttribute("data-only") === kind) root.removeAttribute("data-only");
  };
}
