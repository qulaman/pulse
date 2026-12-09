"use client";

import { useCallback, useId, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type MouseEvent } from "react";

/**
 * The finger's echo (D-266). A button that turns under the thumb into another one — the task screen's
 * «Принять» into «Выдать снова», a card's «Принять» into the next card's — took the second tap of an
 * impatient double tap for a new decision. One module, two rules:
 *
 * - `usePressGuard` on a block of buttons: a press there counts, and for `SETTLE_MS` a tap that lands
 *   where it landed does nothing; a block that came up after that press (the button in the pressed
 *   one's place, the card that opened in the decided one's place, the reaction row that rose into the
 *   keys' place) does nothing there for its own first `SURFACE_MS` too, however late it came — no
 *   finger meant a button it has not seen yet. A tap elsewhere, or a second one after a pause, goes as
 *   always, a late window or not.
 * - `shieldTaps` when a sheet or a dialog closes, or a menu's item is clicked: for `SHIELD_MS` the taps
 *   after it do not reach what it covered (a triple «Выполнено» never lands on the tab bar).
 *
 * Both quiets slide, in the pressed place only: every tap they swallow there keeps them `ECHO_MS` more
 * from itself — a finger drumming on one place starts nothing until it stops — but never past
 * `QUIET_LIMIT_MS` from the press, so the screen never goes deaf; a tap anywhere else is not that
 * finger and goes as always. While a place is quiet, the key standing on it looks muted — it is
 * there, and it is not taking taps yet — and is bright again the moment the quiet ends.
 *
 * Only a finger or a mouse is judged: a key (Enter or Space on a focused button, `detail` 0) goes as it
 * is — all but a held Enter's repeats, which would click the focused button again and again.
 */
export const SETTLE_MS = 700;
/** A block that came up under the finger: shorter than a reaction to it, so only the echo is lost. */
export const SURFACE_MS = 250;
export const SHIELD_MS = 400;
/** A swallowed tap keeps the quiet this long from itself: a drumming finger is one press. */
export const ECHO_MS = 500;
/** The longest a quiet slides, from the press that began it. */
export const QUIET_LIMIT_MS = 2_000;
/** How far off the pressed button's box a tap still lands «in the same place». */
export const SLOP_PX = 12;
/** How the key in a quiet place looks: only its opacity, eased in, never its size or place. */
export const QUIET_OPACITY = 0.55;
const MUTE_MS = 120;
/** A drumming thumb's wobble round the point it pressed: a point has no box, so the glass's place gets a finger's. */
export const FINGER_PX = 24;
/** How old a press may be to count as the one that closed a sheet: a tap's own way to the closing. */
const CLOSER_MS = 1_000;

export type Box = { left: number; top: number; right: number; bottom: number };
/** The last press that counted: when, the box of the button it landed on, and how far its swallowed taps carried the quiet. */
export type Press = { at: number; box: Box; quietUntil: number };
export type Tap = { at: number; x: number; y: number; appearedAt: number };

/** What a press is made on inside a guarded block. */
const PRESSABLE = "button, a[href], [role='button'], [role='link']";

export function pressAt(at: number, box: Box): Press {
  return { at, box, quietUntil: at };
}

/** Whether (x, y) lands on `box`, give or take a finger's wobble. */
export function nearBox(box: Box, x: number, y: number, slop = SLOP_PX): boolean {
  return x >= box.left - slop && x <= box.right + slop && y >= box.top - slop && y <= box.bottom + slop;
}

/** When the pressed place stops being quiet for a block that stood there before the press — the muted key's bright moment. */
export function quietEnd(last: Press, settleMs = SETTLE_MS): number {
  return Math.min(Math.max(last.at + settleMs, last.quietUntil), last.at + QUIET_LIMIT_MS);
}

/**
 * Whether `tap` is the echo of `last`: it lands on the box `last` was pressed in and comes before the
 * latest of three moments — `SETTLE_MS` from the press, `SURFACE_MS` from the block's own coming up
 * when it came up after the press, and the quiet its swallowed taps carried on — and within
 * `QUIET_LIMIT_MS` of the press.
 */
export function isEcho(tap: Tap, last: Press | null, settleMs = SETTLE_MS, slop = SLOP_PX, surfaceMs = SURFACE_MS): boolean {
  if (!last || !nearBox(last.box, tap.x, tap.y, slop)) return false;
  const surfaced = tap.appearedAt >= last.at ? tap.appearedAt + surfaceMs : Number.NEGATIVE_INFINITY;
  return tap.at < Math.min(Math.max(quietEnd(last, settleMs), surfaced), last.at + QUIET_LIMIT_MS);
}

/** The press after it swallowed a tap at `at`: its quiet goes on `ECHO_MS` from that tap. */
export function afterEcho(last: Press, at: number): Press {
  return { ...last, quietUntil: Math.max(last.quietUntil, Math.min(at + ECHO_MS, last.at + QUIET_LIMIT_MS)) };
}

/** One finger, one window: the last press of any guarded block. */
let last: Press | null = null;
const clock = () => performance.now();

/** The guarded blocks on the page by their mark, with when each came up — what a muted key asks. */
const blocks = new Map<string, { current: number }>();
/** When the latest block came up: a block that came up after the press keeps its place quiet a little longer. */
let freshest = Number.NEGATIVE_INFINITY;
/** The key the quiet mutes now. */
let muted: { key: HTMLElement; dim: Animation } | null = null;
let hushing = 0;

/** The key standing on the pressed place, if the place is quiet for it at `now`. */
function quietKey(now: number): HTMLElement | null {
  if (!last) return null;
  const x = (last.box.left + last.box.right) / 2;
  const y = (last.box.top + last.box.bottom) / 2;
  const hit = document.elementFromPoint(x, y);
  // the nearest guard judges the place, as it judges a tap there
  const block = hit?.closest<HTMLElement>("[data-press-guard]");
  const key = hit?.closest<HTMLElement>(PRESSABLE);
  if (!block || !key || !block.contains(key) || key.hasAttribute("aria-expanded") || key.matches(":disabled")) return null;
  const appearedAt = blocks.get(block.dataset.pressGuard ?? "")?.current ?? Number.NEGATIVE_INFINITY;
  return isEcho({ at: now, x, y, appearedAt }, last) ? key : null;
}

/** When the pressed place may stop being quiet at the latest, as the page stands. */
function quietHorizon(press: Press): number {
  return Math.min(Math.max(quietEnd(press), freshest + SURFACE_MS), press.at + QUIET_LIMIT_MS);
}

/**
 * Mutes the key on the pressed place for as long as the place is quiet, frame by frame — the key that
 * stands there changes (the next card's, the window's after it lands) — and lets it go bright at once
 * when the quiet ends. An animation, not a style: it sits over the key's own look and goes without a trace.
 */
function hush(): void {
  if (hushing || typeof requestAnimationFrame !== "function") return;
  const look = () => {
    hushing = 0;
    const now = clock();
    const key = quietKey(now);
    if (key !== muted?.key) {
      muted?.dim.cancel();
      muted = key ? { key, dim: key.animate({ opacity: QUIET_OPACITY }, { duration: MUTE_MS, easing: "ease-out", fill: "forwards" }) } : null;
    }
    // a window still in flight may land on the place and keep it quiet for its first moment
    if (last && now < last.at + QUIET_LIMIT_MS && (now < quietHorizon(last) || looking !== null)) hushing = requestAnimationFrame(look);
    else {
      muted?.dim.cancel();
      muted = null;
    }
  };
  hushing = requestAnimationFrame(look);
}

function judge(event: MouseEvent<HTMLElement>, appearedAt: number): void {
  // Enter or Space on a focused button: the keys are not a finger
  if (event.detail === 0) return;
  const root = event.currentTarget;
  const target = event.target instanceof Element ? event.target : null;
  // a click in a portal opened from inside (a sheet) is not this block's
  if (!target || !root.contains(target)) return;
  // the nearest guard judges: a row of keys inside a card has its own moment of coming up
  if (target.closest("[data-press-guard]") !== root) return;
  const at = clock();
  if (last && isEcho({ at, x: event.clientX, y: event.clientY, appearedAt }, last)) {
    last = afterEcho(last, at);
    event.preventDefault();
    event.stopPropagation();
    hush();
    return;
  }
  const pressed = target.closest<HTMLElement>(PRESSABLE);
  if (!pressed || !root.contains(pressed)) return;
  // a fold (a card's head, a menu's button) decides nothing: what it opens may be pressed at once
  if (pressed.hasAttribute("aria-expanded")) return;
  const r = pressed.getBoundingClientRect();
  last = pressAt(at, { left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  hush();
}

/** The last pointer press anywhere: the press that closes a sheet is where its glass keeps watch. */
let pointer: { at: number; x: number; y: number } | null = null;

/**
 * A tap in the pressed place while it is quiet that no guard judged — on a word, a gap, a card that
 * moved in — is the same drumming finger: it carries the quiet on too.
 */
let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  document.addEventListener(
    "click",
    (event) => {
      if (event.detail === 0 || !last) return;
      const at = clock();
      if (!isEcho({ at, x: event.clientX, y: event.clientY, appearedAt: Number.NEGATIVE_INFINITY }, last)) return;
      last = afterEcho(last, at);
      hush();
    },
    true,
  );
  document.addEventListener(
    "pointerdown",
    (event) => {
      pointer = { at: clock(), x: event.clientX, y: event.clientY };
    },
    true,
  );
}

/** A held Enter repeats a focused button's click with every repeat of the key: one press, one decision. */
function holdBack(event: KeyboardEvent<HTMLElement>): void {
  if (!event.repeat || event.key !== "Enter") return;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest(PRESSABLE)) event.preventDefault();
}

/** What `usePressGuard` gives: spread on the block's box. The mark names the block for its muted key. */
export type PressGuardProps = {
  "data-press-guard": string;
  onClickCapture: (event: MouseEvent<HTMLElement>) => void;
  onKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => void;
};

/** How many frames after a commit a view transition is looked for: it starts once the commit is done. */
const LOOK_FRAMES = 6;

/** The view transition under way, if any: its animations on the page's pseudo-elements. */
function flights(): Animation[] {
  if (typeof document.getAnimations !== "function") return [];
  return document.getAnimations().filter((animation) => {
    const pseudo = animation.effect instanceof KeyframeEffect ? animation.effect.pseudoElement : null;
    return Boolean(pseudo?.startsWith("::view-transition")) && animation.playState !== "finished";
  });
}

/** One look for every block that came up in the same commit; null — no view transition carried it. */
let looking: Promise<number | null> | null = null;

/**
 * When the view transition that carries a commit lands — the moment its blocks are under the pointer
 * (the desk's window swapping tasks): till then the page shows their picture, and a click reaches
 * nothing. Null when no view transition came within a few frames.
 */
function landing(): Promise<number | null> {
  looking ??= new Promise((resolve) => {
    let tries = 0;
    const done = (at: number | null) => {
      looking = null;
      resolve(at);
    };
    const look = () => {
      const running = flights();
      if (running.length > 0) void Promise.allSettled(running.map((animation) => animation.finished)).then(() => done(clock()));
      else if (++tries < LOOK_FRAMES) requestAnimationFrame(look);
      else done(null);
    };
    requestAnimationFrame(look);
  });
  return looking;
}

/**
 * The props of a guarded block of buttons — spread them on its box (or on a single button).
 * `identity` — what the block shows (its keys, the task's status, the card open or not): when it
 * changes, the block has come up anew — at the commit, or, carried by a view transition, when it lands.
 */
export function usePressGuard(identity: unknown = null): PressGuardProps {
  const mark = useId();
  const appeared = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    blocks.set(mark, appeared);
    return () => {
      blocks.delete(mark);
    };
  }, [mark]);
  useLayoutEffect(() => {
    const cameUp = (at: number) => {
      appeared.current = at;
      freshest = Math.max(freshest, at);
    };
    cameUp(clock());
    let live = true;
    void landing().then((at) => {
      if (!live || at === null) return;
      cameUp(at);
      hush();
    });
    return () => {
      live = false;
    };
  }, [identity]);
  const onClickCapture = useCallback((event: MouseEvent<HTMLElement>) => judge(event, appeared.current), []);
  return useMemo(() => ({ "data-press-guard": mark, onClickCapture, onKeyDownCapture: holdBack }), [mark, onClickCapture]);
}

/** The place a glass keeps watch over: a finger's box round the point the closing press landed on. */
export function placeAt(x: number, y: number): Box {
  return { left: x - FINGER_PX, top: y - FINGER_PX, right: x + FINGER_PX, bottom: y + FINGER_PX };
}

/**
 * When the glass goes: `ms` after it came up, or `ECHO_MS` after the last tap it swallowed in its
 * place, whichever is later — and no later than `QUIET_LIMIT_MS` after it came up. `tappedAt` null —
 * no tap in its place yet.
 */
export function glassUntil(cameAt: number, tappedAt: number | null, ms = SHIELD_MS): number {
  const tapped = tappedAt === null ? Number.NEGATIVE_INFINITY : tappedAt + ECHO_MS;
  return Math.min(Math.max(cameAt + ms, tapped), cameAt + QUIET_LIMIT_MS);
}

/**
 * Whether a tap falls on the glass that stands till `until`: anywhere in its first `ms`, after that
 * only in its `place` — a tap elsewhere is a new decision. `place` null — no press closed it.
 */
export function onGlass(cameAt: number, until: number, place: Box | null, tap: { at: number; x: number; y: number }, ms = SHIELD_MS): boolean {
  if (tap.at >= until) return false;
  return tap.at < cameAt + ms || (place !== null && nearBox(place, tap.x, tap.y, 0));
}

/**
 * A pane of glass over the window: the taps after the one that closed a sheet, a dialog or a menu do
 * not reach what it covered for `ms`; in the place that press landed, for as long as they keep coming
 * (`glassUntil`), and past `ms` the glass keeps that place only (`onGlass`). On the page's level of
 * sheets (z 50), put after them: a layer that comes up meanwhile — the next sheet — is put after it
 * and takes its own taps.
 */
export function shieldTaps(ms = SHIELD_MS): void {
  if (typeof document === "undefined") return;
  const cameAt = clock();
  // a sheet closed by a key or by itself has no place: its glass only stands its `ms`
  const place = pointer && cameAt - pointer.at < CLOSER_MS ? placeAt(pointer.x, pointer.y) : null;
  const glass = document.createElement("div");
  glass.setAttribute("aria-hidden", "true");
  glass.setAttribute("data-tap-shield", "");
  glass.style.cssText = "position:fixed;inset:0;z-index:50;touch-action:none;background:transparent";
  let tappedAt: number | null = null;
  let gone = 0;
  const plan = () => {
    window.clearTimeout(gone);
    gone = window.setTimeout(() => {
      window.clearTimeout(narrow);
      glass.remove();
    }, Math.max(0, glassUntil(cameAt, tappedAt, ms) - clock()));
  };
  const narrow = window.setTimeout(() => {
    if (!place) return;
    const { left, top, right, bottom } = place;
    glass.style.cssText = `position:fixed;left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px;z-index:50;touch-action:none;background:transparent`;
  }, ms);
  const swallow = (event: PointerEvent) => {
    if (!place || !nearBox(place, event.clientX, event.clientY, 0)) return;
    tappedAt = clock();
    plan();
  };
  glass.addEventListener("pointerdown", swallow);
  glass.addEventListener("pointerup", swallow);
  document.body.appendChild(glass);
  plan();
}

/** For tests: forget the last press. */
export function resetPressGuard(): void {
  last = null;
}

if (typeof document !== "undefined") listen();
