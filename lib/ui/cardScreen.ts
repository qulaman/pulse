import { durations, easing } from "@/lib/design/tokens";

import { copyOf } from "./flyAway";

/**
 * A card opens into its screen and folds back into itself (D-268): a tap on a card of the home
 * dashboard leads to the task's own screen, and the card's surface grows from where it stood to the
 * screen's status card while its title flies to the title there; «Назад» folds the screen back into
 * the same card.
 *
 * The growth is a thing one sees, a quarter of a second of it: the card's frame — its ground and
 * edge — stretches from the card's box to the status card's and is on show all the way; what the
 * card says keeps its shape, is cropped by that frame as it changes and gives way to what the status
 * card says; the title is one line of letters from the first frame to the last. Everything that
 * travels goes by one curve with a start one can see (`GROW_CURVE`), sampled into steps: the words
 * inside the frame are scaled by its inverse, and an inverse of something eased is not that easing.
 *
 * The growth is played by frames shown, not by the clock. A screen that has just come is busy:
 * right after its first frame it reads its data and draws itself again — one long task, tens of
 * milliseconds on a phone (two hundred in development) — and while that task runs nothing new is
 * put on the glass. A move that runs by the clock goes on through that task unseen: measured with
 * the real clock, of 280 ms declared the last 40–100 ms were seen, and the growth read as a cut.
 * So the growth is stepped (`drive`): each frame the page really makes moves it on by the time
 * that frame took, and never by more than a frame and a half — a frame the page was too busy to
 * make is not time the growth has played. On a page at rest this is the same move at the same
 * speed; on a busy one the growth waits with the page and is then seen whole. The screen under the
 * layer takes its taps all that time.
 *
 * The move never holds the action (principle 1a). The navigation is the link's own and starts with
 * the tap; nothing here waits for it or delays it. The move plays in a layer of its own on `<body>`
 * — as the flights of `flyAway.ts` do — over a screen that is already there and already takes taps:
 * the layer takes none. Everything that moves is a copy inside the layer; the page under it only has
 * a card out of sight until its copy has come to rest over it, so nothing on the page is ever moved,
 * widened or re-stacked. Transform and opacity only, WAAPI on the compositor.
 *
 * The screen that is left does not go in one frame. What of it was on show stays in the layer as a
 * still picture (`ghostOf`) — under the card that grows, over the screen that folds — and clears in
 * the first half of the move, the page's ground clearing a little after it: the next screen comes
 * through a picture that fades. Both ways are one recipe, mirrored. A card in a sheet has no such
 * picture: the sheet floats above this layer and leaves by itself.
 *
 * Why the growth starts when the screen has come, not at the tap. An iPhone draws its own slide for
 * a swipe back from the edge, from a picture of the page it took when the history entry was added;
 * a layer already on the screen at that moment would be in that picture. So at the tap the card is
 * only copied (out of sight), and the copy starts to grow in the very frame the task's screen is
 * first painted: that frame is the screen's own, with the layer over it. For the same reason a way
 * back the browser animates itself (`hasUAVisualTransition`, an iPhone's swipe) plays nothing here —
 * no move is better than two.
 *
 * What it does not do: it grows only into a screen whose content is there in its first frame (a
 * skeleton on the way — and the copy is dropped: no growth into a placeholder), and it folds only
 * into a card that is on the screen where it was left; otherwise the screen leaves as it always did.
 */

/** The one switch: off — every call here does nothing and the screens change as they did before. */
export const CARD_SCREEN = true;

export type Box = { left: number; top: number; width: number; height: number };
/** One side of the move: the surface (a card of the home, the status card of the screen) and the title on it. */
export type CardSide = { card: HTMLElement; title: HTMLElement | null };

/** Growing takes a little longer than `--t-sheet`: a card that becomes a screen is the one move here that is to be watched. */
const GROW_MS = parseInt(durations.sheet, 10) + 40;
/** Folding back is leaving: three quarters of `--t-sheet`. */
const FOLD_MS = Math.round(parseInt(durations.sheet, 10) * 0.75);
/**
 * The way of the growth: it starts gently enough for the eye to catch the card leaving its place and
 * lands softly — `--ease-out` spends four fifths of the way in the first third of the time, and the
 * growth read as a cut. The control points of a cubic-bezier.
 */
const GROW_CURVE = [0.38, 0, 0.14, 1] as const;
/** The curve is handed to the compositor in this many linear steps. */
const GROW_STEPS = 16;
/** The page dims under a pressed «Назад» while the history answers. */
const DIM_MS = parseInt(durations.instant, 10) / 2;
/** How far it dims: the screen being left still shows through, a pressed key is answered, nothing goes black. */
const DIM = 0.7;
/** The part of a move over which the screen that was left clears from under the card. */
const GHOST_PART = 0.5;
/** Nothing to fold into: the layer just clears. */
const CLEAR_MS = parseInt(durations.screen, 10);
/** The most one frame adds to the growth's clock: a frame and a half of a 60 Hz screen. */
const STEP_MS = 25;
/** A copy taken at a tap waits this long for its screen. */
const WAIT_MS = 4_000;
/** A pressed «Назад» waits this long for the screen to change. */
const LEAVE_MS = 1_200;
/** Above the page and its bar (20), under a sheet (50) and the toasts (60). */
const Z = 45;

const toBox = (rect: DOMRect): Box => ({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
const px = (value: number) => `${value.toFixed(2)}px`;

function canPlay(): boolean {
  return CARD_SCREEN && typeof document !== "undefined" && typeof Element.prototype.animate === "function";
}

/**
 * Where the element stands once everything around it has settled: its place in the layout, without
 * the transforms of an entrance still playing above it (the home's blocks rise in when the screen
 * comes back). Inside something fixed, or when the layout and the picture disagree by more than an
 * entrance moves anything, the picture is the answer.
 */
export function settledBox(element: HTMLElement): Box {
  const seen = toBox(element.getBoundingClientRect());
  let left = 0;
  let top = 0;
  let node: HTMLElement | null = element;
  while (node) {
    left += node.offsetLeft;
    top += node.offsetTop;
    const parent = node.offsetParent as HTMLElement | null;
    if (!parent) break;
    left += parent.clientLeft;
    top += parent.clientTop;
    node = parent;
  }
  const laid = { left: left - window.scrollX, top: top - window.scrollY, width: element.offsetWidth, height: element.offsetHeight };
  const near = Math.abs(laid.left - seen.left) < 40 && Math.abs(laid.top - seen.top) < 40 && Math.abs(laid.width - seen.width) < 24;
  return near ? laid : seen;
}

/** `from` as a transform of something laid out at `at`. */
function over(from: Box, at: Box): string {
  return `translate(${px(from.left - at.left)}, ${px(from.top - at.top)}) scale(${(from.width / at.width).toFixed(5)}, ${(from.height / at.height).toFixed(5)})`;
}

/** The title's box as a transform of a title laid out at `at`: moved and scaled by the ratio of the letters. */
function titleOver(from: Box, fromFont: number, at: Box, atFont: number): string {
  return `translate(${px(from.left - at.left)}, ${px(from.top - at.top)}) scale(${(fromFont / atFont).toFixed(5)})`;
}

/**
 * Where something laid out at `box` on a card standing at `card` is when that card stands at `to`,
 * scaled evenly by the ratio of the widths: what a card says keeps its shape and stays on the card,
 * whatever the card's size — a day's cell, half a row, the full width.
 */
function carried(box: Box, card: Box, to: Box): string {
  const k = to.width / card.width;
  return `translate(${px(to.left + (box.left - card.left) * k - box.left)}, ${px(to.top + (box.top - card.top) * k - box.top)}) scale(${k.toFixed(5)})`;
}

const fontOf = (element: HTMLElement) => parseFloat(getComputedStyle(element).fontSize) || 16;

/** A cubic-bezier easing as a function of time (0..1): the parameter is found by halving. */
function curveOf([x1, y1, x2, y2]: readonly [number, number, number, number]): (time: number) => number {
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3;
  return (time) => {
    if (time <= 0) return 0;
    if (time >= 1) return 1;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 24; i += 1) {
      const mid = (low + high) / 2;
      if (at(x1, x2, mid) < time) low = mid;
      else high = mid;
    }
    return at(y1, y2, (low + high) / 2);
  };
}

const growAt = curveOf(GROW_CURVE);

/** Keyframes of something that travels with the growth: `frame(p)` at each step of the curve, to be run linearly. */
function growSteps(frame: (p: number) => string): Keyframe[] {
  return Array.from({ length: GROW_STEPS + 1 }, (_, step) => ({ transform: frame(growAt(step / GROW_STEPS)) }));
}

const mix = (a: number, b: number, p: number) => a + (b - a) * p;

/** A box on its way from `from` to `to`, as a transform of something laid out at `at`. */
function boxAt(from: Box, to: Box, at: Box, p: number): string {
  return over({ left: mix(from.left, to.left, p), top: mix(from.top, to.top, p), width: mix(from.width, to.width, p), height: mix(from.height, to.height, p) }, at);
}

/**
 * How a title is written where it stands: its letters and the letter each line starts with. Two
 * titles with the same answer are one picture at two sizes, and one of them can fly as the other;
 * a title cut short by its box (a clamp) is never the same as a whole one.
 */
function linesOf(title: HTMLElement): string {
  if (title.scrollHeight > title.clientHeight + 2) return "cut";
  const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const starts: number[] = [];
  let letters = "";
  let line = -Infinity;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.nodeValue ?? "";
    for (let i = 0; i < value.length; i += 1) {
      if (value[i].trim() === "") continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const top = range.getBoundingClientRect().top;
      if (top > line + 4) {
        starts.push(letters.length);
        line = top;
      }
      letters += value[i];
    }
  }
  return `${letters}|${starts.join(",")}`;
}

const sameLines = (a: string | null, b: string | null) => a !== null && a !== "cut" && a === b;

/**
 * The layer of one move. `keep` — something that floats over every screen and must stay as it is
 * (the tab bar): the layer is cut around its box, so neither the dimmed page nor a copy of a card
 * ever lies over it.
 */
function openLayer(keep: Element | null): HTMLDivElement {
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("data-card-screen", "");
  layer.style.cssText = `position:fixed;inset:0;z-index:${Z};pointer-events:none;overflow:hidden;contain:strict`;
  const hole = keep instanceof HTMLElement ? holeAround(keep) : null;
  if (hole) layer.style.clipPath = hole;
  return layer;
}

/** Everything but the box `element` takes when it stands at its full size (the bar folds by a scale around its foot). */
function holeAround(element: HTMLElement): string | null {
  const seen = element.getBoundingClientRect();
  const width = element.offsetWidth;
  const height = element.offsetHeight;
  if (seen.width === 0 || width === 0 || height === 0) return null;
  const x = seen.left + seen.width / 2 - width / 2;
  const y = seen.bottom - height;
  const r = Math.min(parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0, width / 2, height / 2);
  const n = (value: number) => value.toFixed(1);
  const all = `M0 0H${window.innerWidth}V${window.innerHeight}H0Z`;
  const box = `M${n(x + r)} ${n(y)}H${n(x + width - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + width)} ${n(y + r)}V${n(y + height - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + width - r)} ${n(y + height)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y + height - r)}V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z`;
  return `path(evenodd, "${all}${box}")`;
}

/** The page's own ground over the whole screen: what is under it shows as it clears. */
function veilOf(): HTMLDivElement {
  const veil = document.createElement("div");
  veil.style.cssText = "position:absolute;inset:0;background:var(--bg);will-change:opacity";
  return veil;
}

/** An empty surface with the look of the screen's status card, laid out exactly over it. */
function surfaceOf(card: HTMLElement, at: Box): HTMLDivElement {
  const surface = document.createElement("div");
  const style = getComputedStyle(card);
  surface.className = "status-screen";
  if (card.hasAttribute("data-reacted")) surface.setAttribute("data-reacted", "");
  surface.style.cssText = `position:absolute;left:${px(at.left)};top:${px(at.top)};width:${px(at.width)};height:${px(at.height)};margin:0;border-radius:${style.borderTopLeftRadius};transform-origin:0 0;will-change:transform,opacity`;
  surface.style.setProperty("--tone", style.getPropertyValue("--tone").trim() || "transparent");
  return surface;
}

/**
 * A title as a thing of the layer: a copy of the element, laid out exactly where the original
 * stands — the same letters and the same lines, so when the copy goes the original is what is seen.
 */
function titleOf(title: HTMLElement, at: Box): HTMLElement {
  const flying = title.cloneNode(true) as HTMLElement;
  for (const element of [flying, ...flying.querySelectorAll<HTMLElement>("[id], [data-testid]")]) {
    element.removeAttribute("id");
    element.removeAttribute("data-testid");
  }
  if (getComputedStyle(title).display === "inline") flying.style.display = "block";
  flying.style.position = "absolute";
  flying.style.left = px(at.left);
  flying.style.top = px(at.top);
  flying.style.width = px(at.width);
  flying.style.margin = "0";
  flying.style.transformOrigin = "0 0";
  flying.style.willChange = "transform, opacity";
  return flying;
}

/** The element of `copy` that stands where `node` stands in `root` (a copy keeps the tree). */
function twin(root: HTMLElement, node: HTMLElement, copy: HTMLElement): HTMLElement | null {
  const path: number[] = [];
  for (let at: HTMLElement | null = node; at && at !== root; at = at.parentElement) {
    if (!at.parentElement) return null;
    path.unshift(Array.prototype.indexOf.call(at.parentElement.children, at));
  }
  let found: Element | undefined = copy;
  for (const index of path) found = found?.children[index];
  return found instanceof HTMLElement ? found : null;
}

/**
 * A copy of a card for the layer, laid out at `at`: it leads nowhere and names no task (the page
 * finds its cards by these), and its animations stand where the original's do — a bar half poured
 * does not pour again. Everything that moves here is such a copy: the page itself is never
 * transformed, so nothing on it overflows, re-stacks or takes a tap somewhere it is not.
 */
function layerCopy(layer: HTMLElement, card: HTMLElement, at: Box, framed = false): HTMLElement {
  const copy = copyOf(card, at);
  withShadows(card, copy);
  for (const element of [copy, ...copy.querySelectorAll<HTMLElement>("[href], [data-task]")]) {
    element.removeAttribute("href");
    element.removeAttribute("data-task");
  }
  copy.style.position = "absolute";
  copy.style.transformOrigin = "0 0";
  // `framed` — the copy stands in a frame of the card's own box, which the growth stretches while the
  // words in it keep their shape (`landCard`): built here, with the copy — a copy moved in the tree
  // later would play its entrances again
  let home: HTMLElement = layer;
  if (framed) {
    const frame = document.createElement("div");
    frame.setAttribute("data-card-frame", "");
    frame.style.cssText = `position:absolute;left:${px(at.left)};top:${px(at.top)};width:${px(at.width)};height:${px(at.height)};overflow:hidden;border-radius:${getComputedStyle(card).borderTopLeftRadius};transform-origin:0 0;will-change:transform,opacity`;
    const inner = document.createElement("div");
    inner.style.cssText = `position:absolute;left:${px(-at.left)};top:${px(-at.top)};width:${px(window.innerWidth)};height:${px(window.innerHeight)};transform-origin:${px(at.left)} ${px(at.top)};will-change:transform`;
    frame.appendChild(inner);
    layer.appendChild(frame);
    home = inner;
  }
  // a card dressed by its screen's root stands in a copy of that root: the same rules find it
  if (card.closest("[data-look]")) {
    const dress = dressOf(card);
    dress.appendChild(copy);
    home.appendChild(dress);
  } else home.appendChild(copy);
  inStep(card, copy);
  return copy;
}

/** A block taller than this many screens is not copied whole: what of it is on show is looked for inside. */
const GHOST_SCREENS = 1.5;

/**
 * The look a copy keeps: rules that dress a card by something above it (`data-look` on a home's
 * root) must find the same above its copy. A shallow copy of that root, laid over the whole layer,
 * for the copies to stand in — or a plain box when the card is dressed by nothing.
 */
function dressOf(card: HTMLElement): HTMLElement {
  const root = card.closest<HTMLElement>("[data-look]");
  const dress = root ? (root.cloneNode(false) as HTMLElement) : document.createElement("div");
  dress.removeAttribute("id");
  dress.removeAttribute("data-testid");
  dress.style.cssText = "position:absolute;inset:0;display:block;margin:0;padding:0;max-width:none;min-height:0";
  return dress;
}

/** A copy says nothing the page could find twice: no test ids, no ids (but an SVG's own, which its paints point at), no way anywhere. */
function mute(copy: HTMLElement): void {
  for (const element of [copy, ...copy.querySelectorAll<HTMLElement>("[id], [data-testid], [href], [data-task]")]) {
    if (!(element instanceof SVGElement)) element.removeAttribute("id");
    element.removeAttribute("data-testid");
    element.removeAttribute("data-task");
    if (element instanceof HTMLElement) element.removeAttribute("href");
  }
}

/**
 * A copy of an element does not carry what the element draws in a shadow tree of its own (the digits
 * of a rolling number): its twin in the copy would stand empty. Each such twin is replaced by a plain
 * box with a copy of that tree, under the same styles.
 */
function withShadows(original: HTMLElement, copy: HTMLElement): void {
  for (const host of original.querySelectorAll<HTMLElement>("*")) {
    const shadow = host.shadowRoot;
    if (!shadow) continue;
    const empty = twin(original, host, copy);
    if (!empty) continue;
    const box = document.createElement("span");
    for (const name of ["class", "style", "aria-hidden"]) {
      const value = host.getAttribute(name);
      if (value !== null) box.setAttribute(name, value);
    }
    const tree = box.attachShadow({ mode: "open" });
    tree.adoptedStyleSheets = [...shadow.adoptedStyleSheets];
    for (const node of shadow.childNodes) tree.appendChild(node.cloneNode(true));
    empty.replaceWith(box);
  }
}

/**
 * What of the screen `ground` is on show, as a still picture for the layer: copies of its blocks,
 * each laid out where the original stands. Only what is on the screen is copied — a block far taller
 * than the screen is not taken whole, its parts on show are — and nothing of the shell that floats
 * over every screen (`position: fixed` right under `ground`: the tab bar stays the page's own).
 * `without` — the card that flies by itself: its place in the picture is empty. The picture wears
 * `data-stand`, as a home come back to does (kit.module.css): nothing in it plays an entrance again.
 * It is built off the page — copying is all the tap pays for — and joins the layer with the move.
 */
function ghostOf(ground: HTMLElement, without: HTMLElement): HTMLElement {
  const ghost = dressOf(without);
  ghost.setAttribute("data-stand", "");
  ghost.style.willChange = "opacity";
  const height = window.innerHeight;
  const width = window.innerWidth;
  const walk = (node: HTMLElement, top: boolean) => {
    for (const child of node.children) {
      if (!(child instanceof HTMLElement) || child === without) continue;
      const rect = child.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        // a box of its own it has none, its children may
        if (child.childElementCount > 0 && getComputedStyle(child).display === "contents") walk(child, top);
        continue;
      }
      if (rect.bottom <= 0 || rect.top >= height || rect.right <= 0 || rect.left >= width) continue;
      if (top && getComputedStyle(child).position === "fixed") continue;
      if (rect.height > height * GHOST_SCREENS && child.childElementCount > 0) {
        walk(child, false);
        continue;
      }
      const copy = child.cloneNode(true) as HTMLElement;
      if (child.contains(without)) {
        const gone = twin(child, without, copy);
        if (gone) gone.style.visibility = "hidden";
      }
      withShadows(child, copy);
      mute(copy);
      copy.style.position = "absolute";
      copy.style.left = px(rect.left);
      copy.style.top = px(rect.top);
      copy.style.width = px(rect.width);
      copy.style.height = px(rect.height);
      copy.style.margin = "0";
      copy.style.transform = "none";
      ghost.appendChild(copy);
    }
  };
  walk(ground, true);
  return ghost;
}

/** Out of sight for the length of a move and back by itself when it ends — or when `cancel` cuts it short. */
function hide(element: HTMLElement, ms: number): Animation {
  return element.animate([{ opacity: 0 }, { opacity: 0 }], { duration: ms, easing: "linear", fill: "backwards" });
}

const BOTH = { fill: "both" } as const;

/**
 * Plays `animations` — all of one length, `total` — by the frames the page makes: they stand on
 * their first frame until the next frame is made, and each frame after it moves them on by the
 * time it took, at most `STEP_MS`. `done` when the last frame has been set. Returns the way to stop.
 */
function drive(animations: Animation[], total: number, done: () => void): () => void {
  let at = 0;
  let last: number | null = null;
  let stopped = false;
  for (const animation of animations) animation.pause();
  const frame = (now: number) => {
    if (stopped) return;
    if (last !== null) at = Math.min(total, at + Math.min(now - last, STEP_MS));
    last = now;
    for (const animation of animations) animation.currentTime = at;
    if (at >= total) done();
    else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return () => {
    stopped = true;
  };
}

/** The growth being stepped (`drive`); a new move, or the end of this one, stops it. */
let driven: (() => void) | null = null;

type Taken = {
  key: string;
  at: number;
  pathname: string;
  layer: HTMLDivElement;
  copy: HTMLElement;
  /** the screen the card was tapped on, as it stood at the tap (`ghostOf`) */
  ghost: HTMLElement | null;
  card: Box;
  title: Box | null;
  font: number;
  /** how the card writes the title (`linesOf`) and the title inside the copy */
  lines: string | null;
  copyTitle: HTMLElement | null;
  /** another screen (the route's skeleton) has been painted since the tap */
  passed: boolean;
  expire: ReturnType<typeof setTimeout>;
};

/** The card tapped last, copied and waiting for its screen. */
let taken: Taken | null = null;
/** Where the screen on show was opened from: the fold goes back there. */
let origin: { key: string; pathname: string; card: Box } | null = null;
/** The move in play; a new one ends it. */
let playing: { layer: HTMLDivElement; restore: Animation[] } | null = null;

function drop(): void {
  if (!taken) return;
  clearTimeout(taken.expire);
  taken.layer.remove();
  taken = null;
}

function end(): void {
  driven?.();
  driven = null;
  if (!playing) return;
  // what the move hid on the page is shown again whatever cut it short
  for (const animation of playing.restore) animation.cancel();
  playing.layer.remove();
  playing = null;
}

/** The animations of a copy start where the original's are: a bar half poured does not pour again. */
function inStep(original: HTMLElement, copy: HTMLElement): void {
  const was = original.getAnimations({ subtree: true });
  if (was.length === 0) return;
  const now = copy.getAnimations({ subtree: true });
  if (now.length !== was.length) return;
  now.forEach((animation, i) => {
    try {
      animation.currentTime = was[i].currentTime;
    } catch {
      // an animation that cannot be moved keeps its own clock
    }
  });
}

/**
 * A card that leads to a screen has been tapped: its copy is taken now — the card is gone by the
 * time the screen comes — and kept out of sight until `landCard` of the same `key`. Nothing is drawn
 * and nothing waits: the link navigates by itself. `ground` — the screen the card stands on: what of
 * it is on show is copied too (`ghostOf`) and clears under the growing card.
 */
export function takeCard(key: string, side: CardSide, keep: Element | null = null, ground: HTMLElement | null = null): void {
  if (!canPlay()) return;
  drop();
  const card = settledBox(side.card);
  if (card.width < 8 || card.height < 8) return;
  const layer = openLayer(keep);
  layer.style.visibility = "hidden";
  document.body.appendChild(layer);
  // the screen being left, as it stands now: it stays under the card for the first part of the
  // growth and clears, so the rest of the screen is not gone in the one frame that brings the next
  const ghost = ground && ground.contains(side.card) ? ghostOf(ground, side.card) : null;
  const copy = layerCopy(layer, side.card, card, true);
  const mine: Taken = {
    key,
    at: performance.now(),
    pathname: window.location.pathname,
    layer,
    copy,
    ghost,
    card,
    title: side.title ? settledBox(side.title) : null,
    font: side.title ? fontOf(side.title) : 0,
    lines: side.title ? linesOf(side.title) : null,
    copyTitle: side.title ? twin(side.card, side.title, copy) : null,
    passed: false,
    expire: setTimeout(drop, WAIT_MS),
  };
  taken = mine;
  // a frame painted without the card before its screen has come is another screen: no growth after it
  const watch = () => {
    if (taken !== mine) return;
    if (!side.card.isConnected) mine.passed = true;
    else requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
}

/**
 * The screen of `key` is on the page, in the commit that first paints it (a layout effect). `side`
 * — its status card and title, or null when the screen has only a placeholder to show. The copy
 * taken at the tap grows into the card; without one (the screen was opened another way) nothing plays.
 */
export function landCard(key: string, side: CardSide | null): void {
  const from = taken;
  if (!from || from.key !== key) return;
  taken = null;
  clearTimeout(from.expire);
  if (!side || from.passed || performance.now() - from.at > WAIT_MS) {
    from.layer.remove();
    return;
  }
  end();
  origin = { key, pathname: from.pathname, card: from.card };

  const { layer, copy, ghost } = from;
  // on show before anything in it is animated: an animation made on something out of sight is kept
  // off the compositor for good («no visible change»), and then stands still whenever the page is busy
  layer.style.visibility = "";
  // Both places are read before anything here moves the status card — and as they stand with the
  // page at its top: a screen that is opened is shown from there, but in this commit a long one may
  // still be at the scroll of the screen it replaced (the router lifts it right after).
  const placed = (element: HTMLElement): Box => {
    const box = toBox(element.getBoundingClientRect());
    return { ...box, left: box.left + window.scrollX, top: box.top + window.scrollY };
  };
  const to = placed(side.card);
  const at = side.title ? placed(side.title) : null;
  const veil = veilOf();
  const surface = surfaceOf(side.card, to);
  // The card's own words stand in a frame that is the card's box and changes with it: the frame is
  // stretched from the card's box to the status card's, the words inside it are scaled back by the
  // inverse — they keep their shape and are cropped by the frame's edge, as a card that changes its
  // size would crop them.
  const frame = copy.closest<HTMLElement>("[data-card-frame]");
  const inner = frame?.firstElementChild instanceof HTMLElement ? frame.firstElementChild : null;
  if (!frame || !inner) {
    layer.remove();
    return;
  }
  // from the ground up: the page's ground, the screen that was left, the surface, what the card says
  layer.insertBefore(surface, frame);
  if (ghost) layer.insertBefore(ghost, surface);
  layer.insertBefore(veil, ghost ?? surface);
  // everything that travels goes by the one sampled curve; what only clears keeps its own clock
  const glide = { duration: GROW_MS, easing: "linear", ...BOTH };
  const over100 = { duration: GROW_MS, easing: "linear", ...BOTH };
  const wide = to.width / from.card.width;
  const tall = to.height / from.card.height;
  const moves: Animation[] = [
    // the ground clears from the first frames: the rest of the screen comes through
    veil.animate([{ opacity: 1, easing: easing.out }, { opacity: 0, offset: 0.6 }, { opacity: 0 }], over100),
    // the surface — the status card's own ground and edge — goes from the card's box to the status
    // card's under the card's frame and is what is seen as that frame clears: the growth has a frame all the way
    surface.animate(growSteps((p) => boxAt(from.card, to, to, p)), glide),
    surface.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1 }], over100),
    // the card's frame stretches to the status card's box and clears on the way; its words keep their shape inside it
    frame.animate(growSteps((p) => boxAt(from.card, to, from.card, p)), glide),
    inner.animate(growSteps((p) => `scale(${(1 / mix(1, wide, p)).toFixed(5)}, ${(1 / mix(1, tall, p)).toFixed(5)})`), glide),
    // one after the other, never one over the other: the card's words are gone before the status card's come
    frame.animate([{ opacity: 1 }, { opacity: 1, offset: 0.18 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], over100),
  ];
  // the screen that was left clears first and a little faster than the ground under it: the new
  // screen comes through a picture that fades, not through a cut
  if (ghost) moves.push(ghost.animate([{ opacity: 1, easing: easing.out }, { opacity: 0, offset: GHOST_PART }, { opacity: 0 }], over100));
  // what the status card says rides the same corner from the card's place and comes through as the
  // card's own goes — a copy: the status card itself stands where it stands from the first frame,
  // out of sight until the copy is over it, and takes its taps there
  const riding = layerCopy(layer, side.card, to);
  const small = from.card.width / to.width;
  moves.push(
    riding.animate(growSteps((p) => `translate(${px((from.card.left - to.left) * (1 - p))}, ${px((from.card.top - to.top) * (1 - p))}) scale(${mix(small, 1, p).toFixed(5)})`), glide),
    riding.animate([{ opacity: 0 }, { opacity: 0, offset: 0.46 }, { opacity: 1, offset: 0.86 }, { opacity: 1 }], over100),
  );
  const restore: Animation[] = [hide(side.card, GROW_MS)];
  // a card that does not show the title: the title comes with the rest of what the status card says
  if (side.title && at && from.title) {
    // a copy of the screen's own title flies from the card's title to its place, and the real one is
    // shown the moment the copy is gone
    const font = fontOf(side.title);
    const flying = titleOf(side.title, at);
    layer.appendChild(flying);
    const ridingTitle = twin(side.card, side.title, riding);
    if (ridingTitle) ridingTitle.style.visibility = "hidden";
    // the title's own way, by the same curve: from the card's title, at the card's size of letters, to its place
    const titleFrom = from.title;
    const letters = from.font / font;
    const titleWay = (p: number) => `translate(${px((titleFrom.left - at.left) * (1 - p))}, ${px((titleFrom.top - at.top) * (1 - p))}) scale(${mix(letters, 1, p).toFixed(5)})`;
    if (from.copyTitle && sameLines(from.lines, linesOf(side.title))) {
      // written the same on both sides — one title all the way: the card's own is not shown twice
      from.copyTitle.style.visibility = "hidden";
      moves.push(flying.animate(growSteps(titleWay), glide));
    } else {
      // the lines break differently: the card's title leaves with the card, the screen's comes through on the same way
      moves.push(flying.animate(growSteps(titleWay), glide), flying.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1, offset: 0.75 }, { opacity: 1 }], over100));
      // one after the other, not one over the other: two writings of the same words never show together
      if (from.copyTitle) moves.push(from.copyTitle.animate([{ opacity: 1 }, { opacity: 0, offset: 0.36 }, { opacity: 0 }], over100));
    }
  }
  playing = { layer, restore };
  const mine = playing;
  // by the frames the page makes: the growth is seen whole however busy the screen that has just come is
  driven = drive([...moves, ...restore], GROW_MS, () => (playing === mine ? end() : undefined));
}

/* -------------------------------------------------------------------------- */
/* Back: the screen folds into its card                                        */
/* -------------------------------------------------------------------------- */

/** A card is worth folding into when enough of it is on the screen. */
function onScreen(box: Box): boolean {
  const visible = Math.min(box.top + box.height, window.innerHeight) - Math.max(box.top, 0);
  return visible >= Math.min(48, box.height) && box.left < window.innerWidth && box.left + box.width > 0;
}

/** The card nearest to where the screen was opened from, among those on the screen. */
function nearest(sides: CardSide[], from: Box): { side: CardSide; box: Box } | null {
  let best: { side: CardSide; box: Box; far: number } | null = null;
  for (const side of sides) {
    const box = settledBox(side.card);
    if (!onScreen(box)) continue;
    const far = Math.hypot(box.left + box.width / 2 - (from.left + from.width / 2), box.top + box.height / 2 - (from.top + from.height / 2));
    if (!best || far < best.far) best = { side, box, far };
  }
  return best;
}

/** The entrance of the blocks a card stands in is over: the fold lands on a card that is in its place. */
function settle(card: HTMLElement): void {
  for (let node: HTMLElement | null = card; node && node !== document.body; node = node.parentElement) {
    for (const animation of node.getAnimations()) {
      const ends = animation.effect?.getComputedTiming().endTime;
      if (typeof ends === "number" && Number.isFinite(ends)) animation.finish();
    }
  }
}

/**
 * The screen of `key` is being left backwards. `side` — its status card and title, still on the
 * page. `how`: `press` — its own «Назад» was pressed, the history has not answered yet: the page
 * dims at once and waits; `history` — the history is already going back (the system's key or
 * gesture): nothing is drawn until the screen has changed. Then, in the frame that first paints the
 * screen it came from, `find` names the cards of the same thing there: the surface folds into the
 * one nearest to where it was opened from. None on the screen, another address, no change at all —
 * the layer clears and nothing flies. `ground` — the screen being left: what of it is on show stays
 * as a picture and clears over the screen that comes (`ghostOf`). Returns whether a fold was started.
 */
export function foldCard(key: string, side: CardSide, how: "press" | "history", find: () => CardSide[], keep: Element | null = null, ground: HTMLElement | null = null): boolean {
  if (!canPlay() || !origin || origin.key !== key) return false;
  const back = origin;
  const from = toBox(side.card.getBoundingClientRect());
  // scrolled away from its head, the screen has nothing on show to fold
  if (!onScreen(from)) return false;
  origin = null;
  end();
  drop();

  const layer = openLayer(keep);
  const veil = veilOf();
  const surface = surfaceOf(side.card, from);
  // the screen being left, as it stands now — kept out of sight until the screen has changed
  const ghost = ground && ground.contains(side.card) ? ghostOf(ground, side.card) : null;
  layer.appendChild(veil);
  if (ghost) {
    ghost.style.visibility = "hidden";
    layer.appendChild(ghost);
  }
  layer.appendChild(surface);
  // what the status card says stays on the surface as it was, and leaves with its corner when the
  // fold starts — as a card's own words do on the way out
  const leaving = layerCopy(layer, side.card, from);
  // while a pressed «Назад» waits for the history the title stands where it stood
  let waiting: HTMLElement | null = null;
  const titleAt = side.title ? toBox(side.title.getBoundingClientRect()) : null;
  if (side.title && titleAt) {
    waiting = titleOf(side.title, titleAt);
    layer.appendChild(waiting);
    const leavingTitle = twin(side.card, side.title, leaving);
    if (leavingTitle) leavingTitle.style.visibility = "hidden";
  }
  const font = side.title ? fontOf(side.title) : 0;
  const lines = side.title ? linesOf(side.title) : null;
  const pressed = how === "press";
  // a pressed «Назад» is answered at once: the page dims, the status card stays as a plain surface
  const dim = pressed ? [veil.animate([{ opacity: 0 }, { opacity: DIM }], { duration: DIM_MS, easing: easing.out, ...BOTH }), surface.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DIM_MS, easing: easing.out, ...BOTH })] : [];
  if (!pressed) layer.style.visibility = "hidden";
  document.body.appendChild(layer);
  playing = { layer, restore: [] };
  const mine = playing;

  const clear = () => {
    if (playing !== mine) return;
    layer.style.visibility = "";
    const out = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CLEAR_MS, easing: easing.out, ...BOTH });
    out.finished.then(
      () => (playing === mine ? end() : undefined),
      () => {},
    );
  };

  const fold = () => {
    if (playing !== mine) return;
    const target = window.location.pathname === back.pathname ? nearest(find(), back.card) : null;
    // nothing to fold into: a pressed «Назад» clears what it dimmed, a step through the history never drew anything
    if (!target) return pressed ? clear() : end();
    // how far a pressed «Назад» has dimmed the page by now
    const dimmed = pressed ? parseFloat(getComputedStyle(veil).opacity) || 0 : 0;
    for (const animation of dim) animation.cancel();
    layer.style.visibility = "";
    const { card, title } = target.side;
    settle(card);
    const to = target.box;
    // read before the card is moved below
    const lands = title ? settledBox(title) : null;
    const glide = { duration: FOLD_MS, easing: easing.out, ...BOTH };
    const over100 = { duration: FOLD_MS, easing: "linear", ...BOTH };
    // The way out, mirrored: the screen that was left is a picture over the page's ground — as lit
    // as the dimmed page was — and both clear over the screen that has come. Without the picture a
    // pressed «Назад» goes on from its dim.
    if (ghost) {
      ghost.style.visibility = "";
      ghost.animate([{ opacity: 1 - dimmed, easing: easing.out }, { opacity: 0, offset: GHOST_PART }, { opacity: 0 }], over100);
    }
    veil.animate([{ opacity: ghost || !pressed ? 1 : DIM, easing: easing.out }, { opacity: 0, offset: 0.6 }, { opacity: 0 }], over100);
    const move = surface.animate([{ transform: "none" }, { transform: over(to, from) }], glide);
    surface.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], over100);
    leaving.animate([{ transform: "none" }, { transform: `translate(${px(to.left - from.left)}, ${px(to.top - from.top)})` }], glide);
    leaving.animate([{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], over100);
    // what the card says rides the same corner down to its place and comes through as the surface
    // shrinks — a copy; the card itself is out of sight in its place until the copy is over it
    const riding = layerCopy(layer, card, to);
    riding.animate([{ transform: `translate(${px(from.left - to.left)}, ${px(from.top - to.top)})` }, { transform: "none" }], glide);
    riding.animate([{ opacity: 0 }, { opacity: 0, offset: 0.22 }, { opacity: 1, offset: 0.65 }, { opacity: 1 }], over100);
    mine.restore.push(hide(card, FOLD_MS));
    if (title && titleAt && lands && waiting && !sameLines(lines, linesOf(title))) {
      // the lines break differently: the screen's title goes to the card's and fades on the way, the card's own comes with the card
      waiting.animate([{ transform: "none" }, { transform: titleOver(lands, fontOf(title), titleAt, font) }], glide);
      waiting.animate([{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], over100);
    } else if (title && titleAt && lands) {
      // the title lands as the card writes it: a copy of the card's own flies from the screen's title
      const flying = titleOf(title, lands);
      waiting?.remove();
      layer.appendChild(flying);
      const ridingTitle = twin(card, title, riding);
      if (ridingTitle) ridingTitle.style.visibility = "hidden";
      flying.animate([{ transform: titleOver(titleAt, font, lands, fontOf(title)) }, { transform: "none" }], glide);
    } else if (waiting && titleAt) {
      // the card does not show the title: it goes with the surface and fades on the way
      waiting.animate([{ transform: "none" }, { transform: carried(titleAt, from, to) }], glide);
      waiting.animate([{ opacity: 1 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }], over100);
    }
    move.finished.then(
      () => (playing === mine ? end() : undefined),
      () => {},
    );
  };

  // each frame before it is painted: has the screen gone? A system «назад» answers within a frame
  // or two; a pressed one may take as long as the history takes
  const started = performance.now();
  let frames = 0;
  const watch = () => {
    if (playing !== mine) return;
    frames += 1;
    if (!side.card.isConnected) return fold();
    if (pressed ? performance.now() - started > LEAVE_MS : frames > 12) return pressed ? clear() : end();
    requestAnimationFrame(watch);
  };
  requestAnimationFrame(watch);
  return true;
}

/** Whether a move is on the screen or waiting for its screen — for whoever must not start another. */
export function cardScreenBusy(): boolean {
  return playing !== null;
}
