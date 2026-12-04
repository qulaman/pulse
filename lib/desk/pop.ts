/**
 * Where a card that opens in the middle of the window comes from and goes back to (D-252): the
 * tile, the row or the circle that was pressed. The window grows out of that place and flies back
 * into it; nothing on a screen has to say so — the shell notes the last press, and a thing on the
 * page that stands for the open one is found by its key.
 *
 * A place may name itself: `data-pop-origin="<the panel's key>"` (`task:<id>`, `person:<id>`). A row
 * of a list is found without it, by `data-row-key="<id>"` — the part of the key after its colon.
 */

/** The last press on the page: a pointer going down, or Enter / Space on what has the caret. */
let last: { target: Element; at: number } | null = null;

/** A press older than this did not open what comes now (a task opened by a reminder, by the address). */
const FRESH_MS = 1500;

/** What stands for one thing in a list: the press is widened to it. */
const HOLDER = '[data-pop-origin], [data-row-key], [role="row"], [role="listitem"], article, li, tr, button, a';

export function notePress(target: EventTarget | null): void {
  if (target instanceof Element) last = { target, at: performance.now() };
}

/** The place's box when it is in the page and in sight; a place scrolled away is no place to fly to. */
export function boxInSight(place: Element | null): DOMRect | null {
  if (!place || !place.isConnected) return null;
  const box = place.getBoundingClientRect();
  if (box.width < 4 || box.height < 4) return null;
  if (box.bottom < 0 || box.top > window.innerHeight || box.right < 0 || box.left > window.innerWidth) return null;
  return box;
}

/** Every place on the page that stands for the thing with this key, outside the window itself. */
function named(key: string | null, popup: Element | null): Element[] {
  if (!key) return [];
  const id = key.includes(":") ? key.slice(key.indexOf(":") + 1) : key;
  const found = document.querySelectorAll(`[data-pop-origin="${CSS.escape(key)}"], [data-row-key="${CSS.escape(id)}"]`);
  return [...found].filter((place) => !popup?.contains(place));
}

/**
 * The place a window showing `key` opens from: the named place that was pressed, else what was
 * pressed, else a named place in sight. Null — nothing to fly from: the window comes out of the
 * middle of the page.
 */
export function popOrigin(key: string | null, popup: Element | null): Element | null {
  const places = named(key, popup);
  const press = last && performance.now() - last.at < FRESH_MS && !popup?.contains(last.target) ? last.target : null;
  if (press) {
    const hit = places.find((place) => place.contains(press));
    if (hit && boxInSight(hit)) return hit;
    const holder = press.closest(HOLDER);
    if (holder && boxInSight(holder)) return holder;
  }
  return places.find((place) => boxInSight(place)) ?? null;
}

/**
 * The place a window showing `key` goes back to: where it came from while that still stands for the
 * thing (the same key as at the opening), else a named place in sight — the window walked to
 * another task goes back into that task's card.
 */
export function popReturn(key: string | null, from: Element | null, sameKey: boolean): Element | null {
  const places = named(key, null);
  if (from && boxInSight(from) && (sameKey || places.some((place) => place === from || place.contains(from)))) return from;
  return places.find((place) => boxInSight(place)) ?? null;
}

/** The transform that puts a picture standing in `card` over `place`: the start of the way in, the end of the way out. */
export function popFlight(place: DOMRect, card: { left: number; top: number; width: number; height: number }): string {
  if (card.width <= 0 || card.height <= 0) return "none";
  const dx = place.left + place.width / 2 - (card.left + card.width / 2);
  const dy = place.top + place.height / 2 - (card.top + card.height / 2);
  const sx = Math.max(0.04, place.width / card.width);
  const sy = Math.max(0.04, place.height / card.height);
  return `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
}

export const POP_IN_MS = 300;
export const POP_OUT_MS = 210;
export const POP_EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
export const POP_EASE_OUT = "cubic-bezier(0.4, 0, 0.9, 0.5)";
