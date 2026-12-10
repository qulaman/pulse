"use client";

import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import { useHydrated } from "@/lib/useHydrated";

import { BEATS, useFieldClock } from "@/components/pulse/beat";
import { recede } from "@/components/pulse/PanelCard";

export type OrbitId = "tasks" | "messages" | "ether" | "calendar" | "secretary" | "rating";

export type OrbitBall = {
  id: OrbitId;
  label: string;
  /** What the number in the ball counts; 0 leaves the ball quiet (icon only). */
  count: number;
  /** A CSS colour: the worst lane behind the tasks, warn for open questions, gold for Эфир. */
  tone: string;
  /**
   * Lit in its tone with nothing to count: the evening report asked for lights «Дела» without adding
   * to the number the tab's badge shows too (D-173).
   */
  lit?: boolean;
};

/**
 * Where the balls are: orbiting the awake face (`ring`), inside the resting head (`rest` — the ring
 * is kept, shrunk into the face), or in a row under the small face while a ball's card is open (`row`).
 */
export type BallsShow = "ring" | "rest" | "row";

const BALL = 60;
/** A ball with its label under it — the height the row takes under the face. */
export const BALL_H = BALL + 4 + 16;
/** One turn of the orbit; slow enough to read, fast enough to feel alive. `orbit-ball` makes twenty of them in one iteration. */
const ORBIT_S = 28;
/** One ball after another comes out of the head. */
const STAGGER_MS = 40;
// back into the head the last one out goes first — a chain, not a blink
const DIVE_STAGGER_MS = 16;
// the ball under the finger follows the others into the head
const PICK_LAG_MS = 70;
// the row comes out from the picked ball outwards
const ROW_STAGGER_MS = 36;
const ROW_DIVE_STAGGER_MS = 12;
// the picked ball's echo ring waits for the ball to land in the row
const ECHO_LATE = withVars({ "--ob-echo-delay": "150ms" });
/** A thin ring of the ball's own colour, round the circle; `ob-echo` lets it go once (orbit-balls.css). */
// (-inset-0.5: the circle's own 2 px border — the ring starts at the circle's outer edge)
const ECHO = "ob-echo pointer-events-none absolute -inset-0.5 rounded-full border-[1.5px] border-current";
// the swell is put on the mark's clock this long after the ring came out — clear of the tap's own frame
const PULSE_AFTER_MS = 320;
// the name of the swell's keyframes (orbit-balls.css)
const SWELL = "orbit-swell";

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

const ICON: Record<OrbitId, ReactNode> = {
  tasks: (
    <svg width="22" height="22" viewBox="0 0 24 24" {...stroke} aria-hidden>
      <polyline points="4,7 6,9 9.5,5.5" />
      <line x1="12" y1="7" x2="20" y2="7" />
      <polyline points="4,13.5 6,15.5 9.5,12" />
      <line x1="12" y1="13.5" x2="20" y2="13.5" />
      <line x1="12" y1="19" x2="20" y2="19" />
      <circle cx="6.5" cy="19" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  ),
  messages: (
    <svg width="22" height="22" viewBox="0 0 24 24" {...stroke} aria-hidden>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H9l-5 4z" />
      <line x1="8" y1="8" x2="16" y2="8" />
      <line x1="8" y1="11.5" x2="13" y2="11.5" />
    </svg>
  ),
  ether: (
    <svg width="22" height="22" viewBox="0 0 24 24" {...stroke} aria-hidden>
      <path d="M4 10v4h3l6 4V6l-6 4z" />
      <path d="M16.5 9.5a3.5 3.5 0 0 1 0 5" />
    </svg>
  ),
  calendar: (
    <svg width="22" height="22" viewBox="0 0 24 24" {...stroke} aria-hidden>
      <rect x="3.5" y="5.5" width="17" height="14" rx="3" />
      <path d="M8 3.5v4M16 3.5v4M3.5 10.5h17" />
    </svg>
  ),
  // a podium with a star: the week's first five, one tap from the face (D-123)
  rating: (
    <svg width="22" height="22" viewBox="0 0 24 24" {...stroke} aria-hidden>
      <path d="M8.6 20v-9.4h6.8V20" />
      <path d="M3.4 20v-5.8h5.2M15.4 20v-4.2h5.2V20M2.8 20h18.4" />
      <path d="M12 3.2l1 2 2.1.3-1.5 1.5.4 2.1-2-1-2 1 .4-2.1-1.5-1.5 2.1-.3z" strokeWidth="1.5" />
    </svg>
  ),
  // a cup: the errands of D-79 are coffee, tea and a knock on the door
  secretary: (
    <svg width="22" height="22" viewBox="0 0 24 24" {...stroke} aria-hidden>
      <path d="M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z" />
      <path d="M16 9.5h1.5a2.5 2.5 0 0 1 0 5H16" />
      <path d="M8 3.5c0 1.2 1 1.6 1 2.8M12 3.5c0 1.2 1 1.6 1 2.8" />
    </svg>
  ),
};

/** CSS custom properties beside ordinary ones in a `style`. */
function withVars(vars: Record<`--${string}`, string>, rest?: CSSProperties): CSSProperties {
  return { ...rest, ...vars } as CSSProperties;
}

/**
 * What the scene remembers about a pick: the ball the row came out with (`lead` — it stays the lead
 * for as long as the row stands), and whether the row has only just come out (`fresh`).
 */
type Trail = { show: BallsShow | null; active: OrbitId | null; lead: OrbitId | null; fresh: boolean };

/**
 * The balls the face lets out on a tap (D-60): tasks that need the director, open messages in
 * tasks, the announcements of Эфир, the meetings ahead — each with its count. On the ring they orbit
 * the face slowly (CSS only, the labels stay upright); with a ball's card open they stand in a row
 * under the small face. One tap on a ball opens its card.
 *
 * The balls live in the head (D-178). They are drawn inside the face's own box (`MascotLever`'s
 * `around`), under the face and in its frame — the face glides to its new place by its `layout`,
 * and they go with it. Ring to row and back, no ball crosses the face: the ring winds into the
 * face's middle while the row comes out of it, each ball from the middle to its place, one after
 * another; back, the reverse. At rest the ring stays inside the head, so a tap on the face lets the
 * balls out of it and the «Дела» raised at rest brings the row straight out of the head, never a
 * full ring flashing first.
 *
 * The picked ball leads: it is the first into the row and the last into the head, its halo grows in
 * on a spring and an echo ring leaves it — the tap is answered where it landed. The orbit swells a
 * little each time the mark's own wave reaches it. A number that appears pops into its ball; a
 * number that grows bumps and lets the same echo ring go.
 *
 * Nothing here is moved by script. The ring and the row are both on the page for the whole life of
 * the screen (after hydration) and only change state — one attribute each; every flight is a CSS
 * transition of `transform` and `opacity` (orbit-balls.css), which the compositor runs while the
 * tap's own frame is busy. So a tap mounts nothing, measures nothing and starts no animation from
 * script; a flight turned back half-way goes back from where it is.
 *
 * The root is a point at the face's middle; `rowTop` is how far below it the row's top is.
 *
 * Memoised down to the ball (D-178): a tap re-renders the page, and only what changed here renders
 * again. `onPick` must keep its identity.
 */
export const OrbitBalls = memo(function OrbitBalls({
  balls,
  show,
  activeId,
  radius,
  rowTop,
  onPick,
  initial = true,
  receded,
}: {
  balls: OrbitBall[];
  /** null — no balls (a phrase in hand owns the face): whatever was out goes into the head */
  show: BallsShow | null;
  activeId: OrbitId | null;
  /** distance from the face's middle to a ball's middle on the ring */
  radius: number;
  /** distance from the face's middle down to the row's top */
  rowTop: number;
  onPick: (ball: OrbitBall) => void;
  /** false: what is out on the first render stands in place (a card remembered open, D-167) */
  initial?: boolean;
  /** the director is speaking: the layer as a whole steps back (D-166); left out — the layer never does */
  receded?: boolean;
}) {
  // Balls and counts come from data, and data that lands between the server's HTML and the hydration
  // of this page made React throw the page's HTML away and draw it again (#418): what is hidden in the
  // head is drawn only once the page has hydrated. Nothing is lost — it is invisible there.
  const hydrated = useHydrated();
  // who leads. Adjusted during the render, so the commit that brings the row out already knows
  const [trail, setTrail] = useState<Trail>(() => ({ show, active: activeId, lead: show === "row" ? activeId : null, fresh: false }));
  if (trail.show !== show || trail.active !== activeId) {
    const cameOut = show === "row" && trail.show !== "row";
    setTrail({ show, active: activeId, lead: show === "row" ? (cameOut ? activeId : trail.lead) : null, fresh: cameOut });
  }
  // the row keeps the place it stood at while it goes back into the head — the face's box has
  // already grown for the ring by then, and `rowTop` with it
  const [rowAt, setRowAt] = useState(rowTop);
  if (show === "row" && rowAt !== rowTop) setRowAt(rowTop);

  if (balls.length === 0) return null;
  const ringOut = show === "ring";
  const rowOut = show === "row";
  const lead = trail.lead;
  return (
    <div
      className="ob pointer-events-none absolute left-1/2 top-1/2 h-0 w-0"
      style={receded === undefined ? undefined : recede(receded)}
      data-testid="balls"
      data-show={show ?? "none"}
      // a card remembered open stands as it was left — nothing comes out of the head on the first frame
      data-still={initial ? undefined : ""}
    >
      {hydrated || ringOut ? <Ring balls={balls} radius={radius} out={ringOut} last={lead} onPick={onPick} /> : null}
      {hydrated || rowOut ? <Row balls={balls} activeId={activeId} top={rowAt} out={rowOut} lead={lead} fresh={trail.fresh} onPick={onPick} /> : null}
    </div>
  );
});

/**
 * A ball of the ring, round its own middle on the orbit: one object for every ball and render. It
 * turns round the circle's middle, not the button's — the turn that keeps its label upright on the
 * way out of the head must not move it.
 */
const RING_BALL: CSSProperties = { position: "absolute", left: 0, top: 0, translate: `-50% ${-BALL / 2}px`, transformOrigin: `50% ${BALL / 2}px` };

/**
 * True once `on` has held for `ms`. The tap that brings the ring out is left alone: its own frame
 * is the busiest on the screen, and nothing of the swell is seen in its first second anyway.
 */
function useHeld(on: boolean, ms: number): boolean {
  const [held, setHeld] = useState(false);
  if (!on && held) setHeld(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setHeld(true), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  return on && held;
}

/**
 * The orbit keeps the mark's clock. The mark's wave leaves its ring every 3.4 s while it is calm
 * (components/pulse/beat.ts); the swell of the orbit is put on the same moments through the Web
 * Animations API — once after the ring has come out and when the mark's wave takes a new phase, never
 * per frame.
 */
function useOrbitPulse(ring: RefObject<HTMLDivElement | null>, on: boolean): void {
  const { epoch } = useFieldClock(ring, "awake", on, false);
  useEffect(() => {
    const node = ring.current;
    if (!on || !node) return;
    const period = BEATS.awake.ms;
    const now = Number(document.timeline.currentTime ?? performance.now());
    for (const run of node.getAnimations()) {
      if (run instanceof CSSAnimation && run.animationName === SWELL) run.startTime = epoch + Math.floor((now - epoch) / period) * period;
    }
  }, [ring, on, epoch]);
}

const Ring = memo(function Ring({
  balls,
  radius,
  out,
  last,
  onPick,
}: {
  balls: OrbitBall[];
  radius: number;
  /** false — in the head: the ring is kept, wound into the face's middle */
  out: boolean;
  /** the ball just picked — it follows the others into the head */
  last: OrbitId | null;
  onPick: (ball: OrbitBall) => void;
}) {
  const self = useRef<HTMLDivElement>(null);
  useOrbitPulse(self, useHeld(out, PULSE_AFTER_MS));
  const n = balls.length;
  const picked = last !== null && balls.some((ball) => ball.id === last);
  return (
    // a point at the face's middle. Each ball rides the circle by one animation of its own
    // (`orbit-ball`: turn, step out to the orbit, turn back — the label stays upright), not a
    // turning ring under counter-turning balls; in the head the orbit is paused, not stopped, so the
    // balls come out where they went in
    <div
      ref={self}
      className="ob-ring absolute left-0 top-0 h-0 w-0"
      style={withVars({ "--ob-r": `${radius}px` })}
      data-testid="orbit"
      data-mode="ring"
      data-hidden={out ? "0" : "1"}
      data-out={out ? "1" : "0"}
      data-pulse=""
    >
      {/* the mark's ring grown into a track (D-205): it comes out of the face with the balls and
          they go round on it; back into the head it shrinks with them */}
      <span
        aria-hidden
        data-testid="orbit-track"
        className="ob-track pointer-events-none absolute rounded-full"
        style={{ left: -radius, top: -radius, width: radius * 2, height: radius * 2, border: "1.5px solid color-mix(in srgb, var(--accent) 24%, transparent)" }}
      />
      {balls.map((ball, i) => (
        // the arm unwinds out of the head and winds back into it — a turn and a size in one
        // `transform`, so the ball's way is a spiral; one after another out, the last one first back
        <div
          key={ball.id}
          className="ob-arm absolute left-0 top-0 h-0 w-0"
          style={withVars({
            "--ob-out": `${i * STAGGER_MS}ms`,
            // the picked ball goes last
            "--ob-in": picked ? (ball.id === last ? `${PICK_LAG_MS}ms` : "0ms") : `${(n - 1 - i) * DIVE_STAGGER_MS}ms`,
          })}
        >
          {/* a place on the circle: the same loop for every ball, each further along it */}
          <span className="ob-orbit absolute left-0 top-0 h-0 w-0" style={{ animationDelay: `${(-(i * ORBIT_S) / n).toFixed(3)}s` }}>
            <Ball ball={ball} active={false} hidden={!out} onPick={onPick} style={RING_BALL} />
          </span>
        </div>
      ))}
    </div>
  );
});

const Row = memo(function Row({
  balls,
  activeId,
  top,
  out,
  lead,
  fresh,
  onPick,
}: {
  balls: OrbitBall[];
  activeId: OrbitId | null;
  top: number;
  /** false — in the head */
  out: boolean;
  /** the ball the row came out with */
  lead: OrbitId | null;
  /** the row has only just come out */
  fresh: boolean;
  onPick: (ball: OrbitBall) => void;
}) {
  const self = useRef<HTMLDivElement>(null);
  // where the face's middle is from each ball's place, sideways — the labels make the balls of a row
  // differ in width. Read once the row is on the page and when its balls change, after the paint and
  // far from any tap (the row waits in the head), never in the opening tap's own commit. Layout
  // offsets only, all read before anything is written
  const shape = balls.map((ball) => `${ball.id}:${ball.label}`).join("|");
  useEffect(() => {
    const row = self.current;
    if (!row) return;
    const slots = Array.from(row.children).filter((node): node is HTMLElement => node instanceof HTMLElement);
    const middle = row.offsetWidth / 2;
    const toHead = slots.map((slot) => middle - slot.offsetLeft - slot.offsetWidth / 2);
    slots.forEach((slot, i) => slot.style.setProperty("--ob-hx", `${toHead[i].toFixed(1)}px`));
  }, [shape]);

  const n = balls.length;
  // the picked ball comes out first, its neighbours after it; back, the far ones go first
  const found = balls.findIndex((ball) => ball.id === lead);
  const first = found >= 0 ? found : (n - 1) / 2;
  const far = Math.max(first, n - 1 - first);
  return (
    // the row's own box stays at the face's middle and each ball is put `top` below it by its
    // `transform` — so the way out of the head starts exactly in the middle whatever the face's box was
    // a frame ago (the box, and `rowTop` with it, changes in the very commit that brings the row out)
    <div
      ref={self}
      className="ob-row absolute left-0 top-0 flex gap-2"
      style={withVars({ "--ob-hy": `${-BALL / 2}px`, "--ob-top": `${top}px` }, { translate: "-50% 0" })}
      data-testid="orbit"
      data-mode="row"
      data-hidden={out ? "0" : "1"}
      data-out={out ? "1" : "0"}
    >
      {balls.map((ball, i) => {
        const away = Math.abs(i - first);
        return (
          // a ball of the row comes out of the face's middle to its place and dives back into it:
          // `--ob-hx` (above) says where the middle is from here, sideways
          <div
            key={ball.id}
            className="ob-slot relative"
            style={withVars(
              {
                "--ob-out": `${Math.round(away * ROW_STAGGER_MS)}ms`,
                "--ob-in": `${Math.round((far - away) * ROW_DIVE_STAGGER_MS)}ms`,
              },
              { transformOrigin: `50% ${BALL / 2}px` },
            )}
          >
            <Ball ball={ball} active={activeId === ball.id} hidden={!out} onPick={onPick} late={fresh && lead === ball.id} />
          </div>
        );
      })}
    </div>
  );
});

const Ball = memo(function Ball({
  ball,
  active,
  hidden,
  onPick,
  style,
  late = false,
}: {
  ball: OrbitBall;
  active: boolean;
  hidden: boolean;
  onPick: (ball: OrbitBall) => void;
  style?: CSSProperties;
  /** the echo of the pick waits for the ball to land (the row has only just come out) */
  late?: boolean;
}) {
  const quiet = ball.count === 0 && !ball.lit;
  // the number before this one: the old digit drops out under the new, and a grown number is seen
  // as grown. Adjusted during the render — one commit, both digits in it
  const [tally, setTally] = useState<{ now: number; was: number | null }>({ now: ball.count, was: null });
  if (tally.now !== ball.count) setTally({ now: ball.count, was: tally.now });
  const grew = tally.was !== null && tally.now > tally.was;
  // picked since the screen came up — a ball that stood open on the first render lets no echo go
  const [picked, setPicked] = useState({ active, since: false });
  if (picked.active !== active) setPicked({ active, since: true });
  const ringShadow = `0 0 0 4px color-mix(in srgb, ${ball.tone} 22%, transparent)`;
  return (
    // the press is the circle's own, in CSS (`.ob-ball:active .ob-disc`): it answers in the finger's
    // frame and springs back on the compositor, whatever the page is busy with
    <button
      type="button"
      onClick={() => onPick(ball)}
      aria-label={`${ball.label}: ${ball.count}`}
      aria-hidden={hidden}
      tabIndex={hidden ? -1 : 0}
      aria-pressed={active}
      data-testid="orbit-ball"
      data-ball={ball.id}
      data-quiet={quiet ? "1" : "0"}
      className="ob-ball pointer-events-auto flex flex-col items-center gap-1"
      style={style}
    >
      {/* the open ball's circle grows a little (`.ob-ball[aria-pressed="true"] .ob-disc`); its label stays where it is */}
      <span
        className="ob-disc relative flex items-center justify-center rounded-full"
        style={{
          width: BALL,
          height: BALL,
          color: quiet ? "var(--text-muted)" : ball.tone,
          background: `color-mix(in srgb, ${quiet ? "var(--text-muted)" : ball.tone} ${active ? 30 : 14}%, var(--surface))`,
          border: `2px solid ${quiet ? "var(--border)" : `color-mix(in srgb, ${ball.tone} ${active ? 100 : 60}%, transparent)`}`,
          // the open ball's halo is a part of its own (below), so it can grow in rather than appear in one frame
          boxShadow: active ? "none" : "var(--shadow-raised)",
          touchAction: "manipulation",
          WebkitTapHighlightColor: "transparent",
        }}
      >
        {/* a 4 px halo round the circle's outer edge (-inset-0.5 is its 2 px border), grown in on the
            living spring; only its transform and opacity move */}
        <span aria-hidden className="ob-halo pointer-events-none absolute -inset-0.5 rounded-full" style={{ boxShadow: ringShadow }} />
        {/* one thin ring of the ball's own colour leaves the picked ball — the tap is answered where it landed */}
        {active && picked.since ? <span aria-hidden className={ECHO} style={late ? ECHO_LATE : undefined} /> : null}
        {/* a number that grew lets the same ring go */}
        {grew ? <span key={tally.now} aria-hidden className={ECHO} /> : null}
        {ICON[ball.id]}
        {ball.count > 0 ? <CountBadge key={tally.now} now={tally.now} was={tally.was} tone={ball.tone} /> : null}
      </span>
      {/* the name stands on the page's own dark, so the track behind it does not cross the letters */}
      <span className="whitespace-nowrap rounded-[8px] px-1.5 text-[12px] leading-4 text-muted" style={{ background: "color-mix(in srgb, var(--bg) 78%, transparent)" }}>
        {ball.label}
      </span>
    </button>
  );
});

/**
 * The ball's number. A new number comes down from above into the badge, the old one drops out under
 * it — the eye catches what has changed (D-166); the first one is simply there. By CSS: the old digit
 * is kept beside the new one for its way out. The badge is a new part for every number (its `key`),
 * so a number where there was none pops in and a grown one bumps — once, on the compositor.
 */
const CountBadge = memo(function CountBadge({ now, was, tone }: { now: number; was: number | null; tone: string }) {
  const rolled = was !== null && was > 0;
  const life = was === null ? "" : was === 0 ? " ob-badge-pop" : now > was ? " ob-badge-bump" : "";
  return (
    <span
      className={`nums absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center overflow-hidden rounded-full px-1.5 font-display text-[13px] font-bold leading-none text-bg${life}`}
      style={{ background: tone }}
    >
      {rolled ? (
        <span key={`${was}>${now}`} aria-hidden className="ob-digit-out absolute inset-0 flex items-center justify-center">
          {was}
        </span>
      ) : null}
      <span key={now} className={rolled ? "ob-digit-in block" : "block"}>
        {now}
      </span>
    </span>
  );
});
