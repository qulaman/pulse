"use client";

import { LayoutGroup, motion, PresenceContext } from "motion/react";
import { useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";

import { LocalPresence } from "@/components/pulse/LocalPresence";
import { springs } from "@/lib/design/tokens";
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

/**
 * A list whose rows glide: what comes later arrives, what goes leaves, the rest slide into place.
 * The rows are `Glide`s keyed by what they hold — a card that changes its place in the list keeps its
 * key and travels there.
 */
export function GlideList({ children }: { children: ReactNode }) {
  return (
    <LocalPresence mode="popLayout" initial={false}>
      {children}
    </LocalPresence>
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
