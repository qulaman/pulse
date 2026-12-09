"use client";

import { LayoutGroup, motion, PresenceContext } from "motion/react";
import { Children, Component, isValidElement, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";

import { LocalPresence } from "@/components/pulse/LocalPresence";
import { springs } from "@/lib/design/tokens";
import { cardScreenBusy } from "@/lib/ui/cardScreen";
import type { Tone } from "@/lib/tasks/tone";

import type { HomeIconName } from "./icons";
import styles from "./kit.module.css";
import { Badge, Burst } from "./parts";

/**
 * How things move on the home dashboard (D-264) — one family for both homes.
 *
 *   arrives   a card that comes while the screen is open (a new order, work to accept) rises the
 *             same 14 px the entrance cascade does, on the spring of objects;
 *   leaves    a card that is gone (decided, acknowledged, taken to another place) fades and shrinks
 *             a little in 180 ms on the way-out curve — leaving is faster than arriving;
 *   glides    whoever stays slides to the new place on the spring of objects (`layout="position"`):
 *             nothing under a card that changed jumps. A home is one `GlideGroup`: its lists' rows
 *             (`Glide`) and its blocks (`Rise`, `Follow`) are measured together, so a card that
 *             leaves the head's queue brings up the tiles and the people under it in the same move.
 *             Only what is on the screen or within a screen of it glides (`useNear`): a block
 *             three screens down takes its new place at once — nobody sees it, and a tap is not
 *             paid for by moving the whole page frame by frame (principle 1a).
 *   rests     the endless loops of a card — the light crossing it, the ring leaving its sign, a dot
 *             that breathes — run only near the screen too: a block far from it sets `--loops:
 *             paused`, which every such loop of the kit reads (kit.module.css). The bar of a
 *             deadline is not a loop and never stops: it is the clock.
 */
const ARRIVES = { opacity: 0, y: 14, scale: 0.98 };
const STANDS = { opacity: 1, y: 0, scale: 1 };
const LEAVES = { opacity: 0, scale: 0.96, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] as [number, number, number, number] } };
/** What a block far from the screen tells the loops inside it. */
const RESTS = { "--loops": "paused" } as CSSProperties;

/** One watcher for every block of the home: who is on the screen or within a screen of it. */
let watcher: IntersectionObserver | null = null;
const watched = new WeakMap<Element, (near: boolean) => void>();
function watch(node: Element, tell: (near: boolean) => void): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  watcher ??= new IntersectionObserver((entries) => entries.forEach((entry) => watched.get(entry.target)?.(entry.isIntersecting)), { rootMargin: "100% 0px 100% 0px" });
  watched.set(node, tell);
  watcher.observe(node);
  return () => {
    watched.delete(node);
    watcher?.unobserve(node);
  };
}

/**
 * Whether the block is near the screen — on it, or within one screen above or below. True until the
 * watcher has said otherwise, so the first screen moves as it always did. `attach` is the block's ref.
 */
function useNear(): [(node: HTMLElement | null) => void, boolean] {
  const [near, setNear] = useState(true);
  const node = useRef<HTMLElement | null>(null);
  const attach = useCallback((next: HTMLElement | null) => {
    node.current = next;
  }, []);
  useEffect(() => (node.current ? watch(node.current, setNear) : undefined), []);
  return [attach, near];
}

/** A home whose blocks glide together, whichever component draws them. */
export function GlideGroup({ children }: { children: ReactNode }) {
  return <LayoutGroup>{children}</LayoutGroup>;
}

/**
 * A block that stands under something that may grow, shrink or leave: it glides to its new place
 * instead of jumping there. Its size is never animated — only where it stands.
 */
export function Follow({ className, children, testId }: { className?: string; children: ReactNode; testId?: string }) {
  const [attach, near] = useNear();
  return (
    <motion.div ref={attach} layout={near ? "position" : false} transition={springs.object} className={className} style={near ? undefined : RESTS} data-testid={testId}>
      {children}
    </motion.div>
  );
}

/** When the history last stepped — a «Назад» of any kind — by the page's clock. */
let steppedAt = -Infinity;
if (typeof window !== "undefined") {
  window.addEventListener(
    "popstate",
    () => {
      steppedAt = performance.now();
    },
    true,
  );
}
/** A home drawn this soon after a step through the history is the screen the person came back to. */
const BACK_MS = 2_500;
/** How long a home that came back stands: every entrance of the kit is over well before. */
const STAND_MS = 1_600;

/**
 * A home that is come back to stands ready (D-264): the cascade of `Rise` and everything else that
 * plays when a block first comes belongs to the first sight of the screen, not to a step back
 * through the history — the screen that was left is the screen that is found, and an order's screen
 * folds into a card standing in its place (`lib/ui/cardScreen`). Returns what the home's root
 * wears, `<main {...useStand()}>`: `data-stand`, read by the rules of kit.module.css and by `Ring`,
 * for the first moment after such a return. The attribute then goes by itself, off the DOM and
 * without a render — whatever comes later (a new card, a word of news) plays as it always does.
 */
export function useStand(): { "data-stand": "" | undefined; ref: (node: HTMLElement | null) => (() => void) | undefined } {
  // read once, as the home is first drawn: on the server and on a page just loaded it is never so
  const [stand] = useState(() => typeof window !== "undefined" && (cardScreenBusy() || performance.now() - steppedAt < BACK_MS));
  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (!node || !stand) return undefined;
      const timer = setTimeout(() => node.removeAttribute("data-stand"), STAND_MS);
      return () => clearTimeout(timer);
    },
    [stand],
  );
  return { "data-stand": stand ? "" : undefined, ref };
}

/**
 * A block of the dashboard that rises into place when the screen opens — one after another by `i`
 * (D-264) — and afterwards follows whatever changes above it (`Follow`). The rise is transform and
 * opacity on an inner box, gone when it has played. The cascade belongs to the first screen: from
 * the fifth block on everything comes with the fifth.
 */
export function Rise({ i = 0, className = "", children, testId }: { i?: number; className?: string; children: ReactNode; testId?: string }) {
  return (
    <Follow>
      <div className={`${styles.rise} ${className}`} style={{ "--i": i } as CSSProperties} data-testid={testId}>
        {children}
      </div>
    </Follow>
  );
}

/** The keys of a list's rows in the order they stand: while it is the same, no row changes its place. */
function orderOf(children: ReactNode): string {
  const keys: string[] = [];
  Children.forEach(children, (child) => {
    if (isValidElement(child)) keys.push(String(child.key));
  });
  return keys.join("|");
}

/** Where every CSS animation of the page stood: by its element and name, the object that played it and its time. */
type Standing = { by: Animation; at: CSSNumberish | null; over: boolean };
type Played = Map<Element, Map<string, Standing>>;

const cssAnimations = () => document.getAnimations().filter((one): one is CSSAnimation => one instanceof CSSAnimation);
const targetOf = (one: CSSAnimation) => (one.effect instanceof KeyframeEffect ? one.effect.target : null);
// an element's own animation and its pseudo-element's are two
const nameOf = (one: CSSAnimation) => `${one.effect instanceof KeyframeEffect ? (one.effect.pseudoElement ?? "") : ""} ${one.animationName}`;

/**
 * Rows that change places keep their CSS animations where they stood. React re-orders a list by
 * taking rows out of the page and putting them back, and a node put back plays every CSS animation
 * inside it from the start: the row that only had to make room played the entrance again (invisible
 * for its delay, then rising), its signs popped, its bar poured from empty — the first screen went
 * blank for a moment after every «Принял». So when the order changes, every animation that the
 * re-ordering started anew — the same element and name, another object — is put back at the time it
 * had: what had played stays played, a loop goes on from where it was. What starts for a reason of
 * its own (a new sign, a new colour) is a new element or a new name and is left alone.
 */
class Steady extends Component<{ order: string; children: ReactNode }, object, Played | null> {
  getSnapshotBeforeUpdate(before: { order: string }): Played | null {
    if (before.order === this.props.order) return null;
    const played: Played = new Map();
    for (const one of cssAnimations()) {
      const target = targetOf(one);
      if (!target) continue;
      const names = played.get(target) ?? new Map<string, Standing>();
      names.set(nameOf(one), { by: one, at: one.currentTime, over: one.playState === "finished" });
      played.set(target, names);
    }
    return played;
  }

  componentDidUpdate(_props: unknown, _state: unknown, played: Played | null) {
    if (!played) return;
    for (const one of cssAnimations()) {
      const target = targetOf(one);
      const was = target ? played.get(target)?.get(nameOf(one)) : undefined;
      if (!was || was.by === one) continue;
      try {
        // what had played is over whatever its delay is now (a row's place in the cascade moves with it)
        if (was.over) one.finish();
        else if (was.at !== null) one.currentTime = was.at;
      } catch {
        // an animation that cannot be put back plays again, as it would without this — never an error of the screen
      }
    }
  }

  render() {
    return this.props.children;
  }
}

/**
 * A list whose rows glide: what comes later arrives, what goes leaves, the rest slide into place.
 * The rows are `Glide`s keyed by what they hold — a card that changes its place in the list keeps its
 * key and travels there, and nothing inside a row that moved plays again (`Steady`).
 */
export function GlideList({ children }: { children: ReactNode }) {
  return (
    <Steady order={orderOf(children)}>
      <LocalPresence mode="popLayout" initial={false}>
        {children}
      </LocalPresence>
    </Steady>
  );
}

/**
 * A row of a `GlideList`. On the screen's first paint it comes in with the entrance cascade (`i` —
 * its place in it); mounted later, it arrives by itself. Either way it is one rise of the same size.
 */
export function Glide({
  i = 0,
  className = "",
  children,
  testId,
  ref,
  front = false,
}: {
  i?: number;
  className?: string;
  children: ReactNode;
  testId?: string;
  ref?: Ref<HTMLDivElement>;
  /** drawn over its neighbours while they glide: a row that has just opened covers the rows sliding out from under it */
  front?: boolean;
}) {
  // the list's first paint plays no arrival (`initial={false}`): those rows take the cascade instead
  const presence = useContext(PresenceContext);
  const [cascade] = useState(() => presence?.initial === false);
  const [attach, near] = useNear();
  // the row's node goes to the watcher and to whoever asked for it
  const both = useCallback(
    (node: HTMLDivElement | null) => {
      attach(node);
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [attach, ref],
  );
  return (
    <motion.div ref={both} layout={near ? "position" : false} initial={ARRIVES} animate={STANDS} exit={LEAVES} transition={springs.object} className={front ? "relative z-[1]" : undefined} style={near ? undefined : RESTS} data-testid={testId}>
      <div className={`${cascade ? styles.rise : ""} ${className}`} style={{ "--i": i } as CSSProperties}>
        {children}
      </div>
    </motion.div>
  );
}

/** What the stamp shows: the sign of what the tap did, in the colour of the result. */
export type StampLook = { icon: HomeIconName; tone: Tone };

type Stamped = StampLook & { key: number; x: number; y: number };

const NO_STAMPS: Stamped[] = [];

/** The stamps on the page now, kept outside React's tree: a tap adds one without redrawing the screen under it. */
function stampStore() {
  let list = NO_STAMPS;
  let next = 0;
  const listeners = new Set<() => void>();
  const say = () => listeners.forEach((listener) => listener());
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read: () => list,
    add: (look: StampLook, x: number, y: number) => {
      next += 1;
      list = [...list, { ...look, key: next, x, y }];
      say();
    },
    drop: (key: number) => {
      list = list.filter((item) => item.key !== key);
      say();
    },
  };
}
type StampStore = ReturnType<typeof stampStore>;
const noStamps = () => NO_STAMPS;

function StampLayer({ store }: { store: StampStore }) {
  const stamps = useSyncExternalStore(store.subscribe, store.read, noStamps);
  if (stamps.length === 0) return null;
  return createPortal(
    stamps.map((one) => (
      <span
        key={one.key}
        className={styles.stamp}
        style={{ left: one.x, top: one.y }}
        aria-hidden
        // its own animation's end takes it off the page; the badge's and the sparks' pass by
        onAnimationEnd={(event) => (event.target === event.currentTarget ? store.drop(one.key) : undefined)}
        data-testid="home-stamp"
      >
        <span className="relative block">
          <Badge icon={one.icon} tone={one.tone} size={72} />
          <Burst playKey={1} tone={one.tone} />
        </span>
      </span>
    )),
    document.body,
  );
}

/**
 * The answer to a move that takes its card off the screen (D-264): the sign of what was done pops
 * where the card stood, a ring and sparks leave it, and it lifts away — over data already written
 * (principle 1a). `stamp(look, node)` plays one over `node`'s place; `layer` goes anywhere in the
 * screen's tree (it draws on `<body>`). Both are stable: a stamp redraws its own layer and nothing
 * of the screen that asked for it. A card that stays answers by itself: its own sign pops and
 * bursts — the same gesture, where the card still is.
 */
export function useStamps(): { stamp: (look: StampLook, node: HTMLElement | null) => void; layer: ReactNode } {
  const [made] = useState(() => {
    const store = stampStore();
    const stamp = (look: StampLook, node: HTMLElement | null) => {
      const box = node?.getBoundingClientRect();
      if (!box) return;
      // inside the screen even when the card is half under its edge
      store.add(look, box.left + box.width / 2, Math.min(Math.max(box.top + box.height / 2, 140), window.innerHeight - 180));
    };
    return { stamp, layer: <StampLayer store={store} /> };
  });
  return made;
}
