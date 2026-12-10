"use client";

import { motion, type MotionValue } from "motion/react";
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type TouchEvent as ReactTouchEvent,
} from "react";

import { Mascot, type MascotAct, type MascotState } from "@/components/brand/Mascot";
import type { GlyphId } from "@/components/brand/mark/glyphs";
import { STATE_LOOK } from "@/components/brand/mark/look";
import { TextSheet } from "@/components/voice/TextSheet";
import { springs } from "@/lib/design/tokens";
import { haptic, tapHaptic } from "@/lib/haptics";
import { useMascotSeason } from "@/lib/mascot/useSeason";
import { sound } from "@/lib/sound";
import { useComposeStore } from "@/lib/store/compose";
import { subscribeIngestLevel, useIngestStore, type Pin } from "@/lib/store/ingest";
import { STAGE_FACE, STAGE_LINE, elapsedSince } from "@/lib/voice/stages";

import { LocalPresence } from "./LocalPresence";

/** The four ways the mark is pulled (D-212): down — the voice, up — the typed input, right — the secretary, left — kept in reserve. */
export type Pull = "down" | "up" | "right" | "left";

/** A finger that has travelled this far is pulling, not tapping (docs/DESIGN.md «Жесты»). */
const SLOP_PX = 10;
/** Pulled this far, a way is armed: letting go does it, coming back under it lets it go. */
const PULL_PX = 44;
/** While it records, pulled up this far — the messenger gesture for "forget it". */
const CANCEL_DISTANCE_PX = 60;
/**
 * The face is always drawn at this size and only scaled to the size the screen asks for:
 * a mode change is then one compositor transform, not a new SVG every frame, so growing
 * and shrinking is smooth instead of a snap (D-60).
 */
const BASE = 128;
/** The face travels with the box around it — one spring for both, or they arrive apart. */
const SPRING = springs.object;

// The mark goes with the pulling finger on a rubber band, so the pull is seen working before the
// finger lets go: stuck to the finger from the first pixel, it resists more the farther it is pulled.
// `reach` is where it would stop under an endless pull, `slope` — how much of the finger's first pixel
// it takes. Open way: 15.7 px at the threshold (44), 22 px at 100, 26 px at 200 — it never stops dead.
// A way that leads nowhere (left, or right without a secretary) is a stiff band: it barely gives.
const LIVE_BAND = { reach: 32, slope: 0.7 };
const DEAD_BAND = { reach: 9, slope: 0.25 };
/** Across the way pulled the mark keeps this share of its give — it is on a band, not on rails. */
const CROSS_SHARE = 0.15;
/** Pulled this far the band is taut: the mark is this much longer along the pull and narrower across. */
const TAUT_PX = 24;
const STRETCH = 0.05;
const SQUEEZE = 0.03;
/** The thin ring left where the mark stands at rest; in full sight once the mark is this far away. */
const SOCKET_PX = 100;
const SOCKET_FULL_PX = 14;
const SOCKET_OPACITY = 0.45;
/** The way home — the mark's own springs (mark.css), run by the compositor. */
const BACK_MS = 520;
// the notch — how far the mark drops into it once the way is armed, and the way it lands
const NOTCH_PX = 5;
const NOTCH: Record<Pull, string> = { down: `0px ${NOTCH_PX}px`, up: `0px ${-NOTCH_PX}px`, right: `${NOTCH_PX}px 0px`, left: `${-NOTCH_PX}px 0px` };
/** The wave of the socket, drawn at the size it ends at (as the mark's own waves are). */
const ECHO_PX = 190;
/** The press under the finger. */
const PRESS_SCALE = "0.95";
const PRESS_IN_MS = 90;
const PRESS_OUT_MS = 420;

// The mark's own curves, as they are spelled in components/brand/mark/mark.css (`--bk-settle`,
// `--bk-spring`, `--bk-bounce`, the curve of `bk-wave-out`) and app/globals.css (`--ease-out`):
// what the lever adds moves the way the mark does, no curve of its own.
const BK_SETTLE = "linear(0, 0.17, 0.5, 0.79, 0.99, 1.08, 1.09, 1.07, 1.04, 1.01, 1, 0.99, 0.99, 0.99 81.25%, 1)";
const BK_SPRING = "linear(0, 0.17, 0.53, 0.87, 1.1, 1.2, 1.19, 1.12, 1.05, 0.99, 0.96, 0.96, 0.97, 0.98, 1, 1.01, 1.01, 1.01 77.27%, 1)";
const BK_BOUNCE =
  "linear(0, 0.22, 0.68, 1.1, 1.34, 1.35, 1.22, 1.04, 0.91, 0.86, 0.89, 0.95, 1.01, 1.04, 1.05, 1.03, 1.01, 0.99, 0.98, 0.98, 0.99, 1, 1.01, 1.01 76.67%, 1)";
const BK_WAVE = "cubic-bezier(0.25, 0.5, 0.3, 1)";
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const EASE_IN: [number, number, number, number] = [0.4, 0, 1, 1];
/** A browser that cannot read `linear()` would throw on `animate`: it gets the curve the mark's ring leans on (`.bk-ring-gaze`). */
const BK_BACK = "cubic-bezier(0.3, 1.4, 0.5, 1)";
let linearOk: boolean | null = null;
function springy(curve: string): string {
  linearOk ??= typeof CSS !== "undefined" && CSS.supports("transition-timing-function", "linear(0, 1)");
  return linearOk ? curve : BK_BACK;
}
/** The notch is a transition of `translate`: the compositor carries it, both ways. */
const NOTCH_T = `translate 220ms ${BK_SETTLE}`;
/** A bright front and a soft wake — the recipe of `.bk-wave` in mark.css. */
const WAVE_FRONT =
  "radial-gradient(closest-side, transparent 76%, color-mix(in srgb, currentColor 9%, transparent) 94%, color-mix(in srgb, currentColor 22%, transparent) 98.1%, color-mix(in srgb, currentColor 92%, transparent) 99%, color-mix(in srgb, currentColor 92%, transparent) 99.5%, transparent 100%)";

/** How far a band pulled `far` px lets the mark go. */
function rubber(far: number, band: { reach: number; slope: number }): number {
  return band.reach * (1 - 1 / ((far * band.slope) / band.reach + 1));
}

/** 0…1 with a soft start and a soft end. */
function smooth(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

const AT_HOME = { x: 0, y: 0, sx: 1, sy: 1 };

/**
 * A one-shot of a node as it mounts, by the Web Animations API — the compositor runs it and nothing
 * is left on the node afterwards. A stable ref callback: it fires once per mount.
 */
function enter(keyframes: Keyframe[], ms: number) {
  return (node: HTMLElement | null): void => {
    if (node && typeof node.animate === "function") node.animate(keyframes, { duration: ms, easing: EASE_OUT, fill: "backwards" });
  };
}
/** The line under the mark comes up out of nothing… */
const lineIn = enter([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], 200);
/** …and each new word of it rises the way the words over the head do (`rise` in Assistant.module.css). */
const wordIn = enter([{ opacity: 0, transform: "translateY(0.24em)" }, { opacity: 1, transform: "none" }], 260);
/** The line goes faster than it came, gathering speed (D-131). */
const LINE_OUT = { opacity: 0, transition: { duration: 0.12, ease: EASE_IN } };

/** Where the pupil looks while the mark is pulled: the way it is going. */
const PULL_GAZE: Record<Pull, { x: number; y: number }> = {
  down: { x: 0, y: 1 },
  up: { x: 0, y: -0.6 },
  right: { x: 1, y: 0 },
  left: { x: -1, y: 0 },
};

/** What the pulling finger is doing: which way it goes (null — a way that leads nowhere), far enough or not. */
type Drag = { dir: Pull | null; armed: boolean };

/** The way of a finger `dx`, `dy` away from where it came down: the longer side wins. */
function pullOf(dx: number, dy: number): Pull {
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}

/**
 * The face and the typed input re-render only when what they are given changes (D-178): the lever
 * re-renders whenever the screen hands it new balls round the face, and the face's whole drawing
 * went with it every time, as did the closed text sheet.
 */
const Face = memo(Mascot);
const QuietTextSheet = memo(TextSheet);

/**
 * The mascot as the one lever of the screen (D-60, D-212). It is pulled, never held: down — it
 * listens (the recording goes on with the finger off the mark; a tap sends it, a pull up drops it),
 * up — the typed input, right — the secretary comes out, left — nothing yet. A tap — the summary and
 * the balls. Nothing is written round the mark: it answers the pull itself — it goes a little with
 * the finger, its pupil looks where it is pulled, and a way pulled far enough shows on it what letting
 * go will do. Pointer capture and a dead touch-action keep the page still under the finger.
 *
 * No hint line stands on the screen either, and the mark does not show its pulls by itself (D-261).
 *
 * Memoised (D-178): a tap on Пульс or Лента renders the page again, and the lever only when its own
 * props changed — the screen keeps `onTap`, `onPullRight`, `onPeek`, `pin`, `gaze`, `carry` and `around` stable.
 */
export const MascotLever = memo(function MascotLever({
  state,
  onTap,
  size = 128,
  wakeKey = 0,
  voice = true,
  label,
  caption = true,
  act = null,
  pin = null,
  gaze = null,
  carry = null,
  onPullRight,
  onPeek,
  pullRight,
  around = null,
  play,
  thing = null,
  note = null,
}: {
  state: MascotState;
  /** the employee's orders in work, held as a stack of cards (D-110) */
  carry?: { count: number; hot?: boolean } | null;
  /** a one-shot over the resting face (D-82); the pipeline, once it runs, drops it */
  act?: MascotAct | null;
  /**
   * The screen's own `play` of its acts (useMascotActs): the lever calls the answers to its own
   * gestures through it — the dust of a recording swiped away. Stable, or the memo breaks.
   */
  play?: (act: MascotAct) => void;
  /** what the dot is for as long as it is set — the thing a failed phrase is about (a muted microphone, no signal) */
  thing?: GlyphId | null;
  /** a short word of the mark's own under it, when no stage is said there — «Скажите фразу, потом нажмите» */
  note?: string | null;
  onTap: () => void;
  size?: number;
  /** bumped when the face wakes up: a one-shot stretch */
  wakeKey?: number;
  /** false — the employee's face: a tap only, no pulls */
  voice?: boolean;
  /** what a tap does right now, for the screen reader (the confirmation says «отправлю») */
  label?: string;
  /** false when the screen says the stage itself — two «Отправляю…» would collide */
  caption?: boolean;
  /**
   * Somebody picked on the waiting screen (D-84): the pull down records a task for them —
   * their name in front of the phrase, their id to the parser — and the pull up types one.
   */
  pin?: (Pin & { address: string }) | null;
  /** where the resting face looks (the picked circle); the pipeline and a pull take the eyes back */
  gaze?: { x: number; y: number } | null;
  /** the pull to the right: the secretary. Not given — the company has nobody to ask, the way is dead */
  onPullRight?: () => void;
  /** the mark is being pulled to the right, not let go yet: the secretary may look out already */
  onPeek?: (peeking: boolean) => void;
  /** how far the pull to the right has gone, 0…1 of the way that arms it: the secretary leans out by it */
  pullRight?: MotionValue<number>;
  /**
   * What lives round the face and travels with it: the balls (D-178). Drawn in the face's own box,
   * under the face, so the face's glide carries them and nothing ever covers the face.
   */
  around?: ReactNode;
}) {
  const stage = useIngestStore((s) => s.stage);
  // the holiday the face dresses for (D-119)
  const season = useMascotSeason();
  // a recording started for somebody picked has the pick card as its caption, with its own timer,
  // «Готово» and «Отмена»: the face only plays the pose, or the screen says it twice
  const fromOrb = useIngestStore((s) => s.address !== null);
  // a request said into the small secretary (D-99): the secretary listens, this mark stays itself
  const toSecretary = useIngestStore((s) => s.toSecretary);
  const recordingStartedAt = useIngestStore((s) => s.recordingStartedAt);
  const startVoice = useIngestStore((s) => s.startVoice);
  const stopVoice = useIngestStore((s) => s.stopVoice);
  const cancelVoice = useIngestStore((s) => s.cancelVoice);

  const [textOpen, setTextOpen] = useState(false);
  const closeText = useCallback(() => setTextOpen(false), []);
  // «Дать задачу» on a person's card asks for the typed input
  useEffect(
    () =>
      useComposeStore.subscribe((current, previous) => {
        if (current.requestId !== previous.requestId) setTextOpen(true);
      }),
    [],
  );

  // The stretch of waking up plays once per wake, on the same face. It used to remount the face
  // (`key={wakeKey}`), which restarted every animation of it from the first frame.
  const [waking, setWaking] = useState(false);
  const [wakeSeen, setWakeSeen] = useState(wakeKey);
  if (wakeSeen !== wakeKey) {
    setWakeSeen(wakeKey);
    setWaking(true);
  }
  // the face's button: the voice level lives on it, so the face and the waves round it both read it
  const leverRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);

  // the box that goes with the finger, the ring left at its place, and where the box is now: the give
  // is written straight into the nodes, not into state — a pointer move must not re-render the face
  const giveRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<HTMLSpanElement>(null);
  const held = useRef(AT_HOME);
  const back = useRef<Animation[]>([]);
  // the wave of the socket
  const echoRef = useRef<HTMLSpanElement>(null);
  const wave = useRef<Animation | null>(null);
  // what the finger is doing, for the drawing: changes only when the way or its arming does
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const moveDrag = useCallback((next: Drag | null) => {
    const now = dragRef.current;
    if (now === next || (now && next && now.dir === next.dir && now.armed === next.armed)) return;
    dragRef.current = next;
    setDrag(next);
  }, []);
  // a finger (or a button) is down on the face — a hovering mouse moves nothing
  const pressed = useRef(false);
  // the finger has travelled: a pull, not a tap
  const moved = useRef(false);
  const start = useRef({ x: 0, y: 0 });

  // this mark records: the secretary's dictation is the secretary's to show
  const recording = stage === "recording" && !toSecretary;
  // busy = the phrase is in flight and the face is telling that story; a parsed phrase
  // waiting for the throw is NOT busy — there the face is the send button (D-60, sixth)
  const busy = stage === "uploading" || stage === "transcribing" || stage === "parsing" || stage === "sending";

  // The voice level goes straight into `--mascot-level` on the face's wrapper, ~20 times a
  // second while the microphone is open. As React state it re-rendered the whole board at that
  // rate, and every render re-measured the layout group around the face (D-126).
  useEffect(() => {
    if (!recording) return;
    const node = leverRef.current;
    let last = 0;
    const off = subscribeIngestLevel((value) => {
      const now = performance.now();
      if (now - last < 50) return;
      last = now;
      leverRef.current?.style.setProperty("--mascot-level", Math.min(1, Math.max(0, value)).toFixed(3));
    });
    return () => {
      off();
      node?.style.removeProperty("--mascot-level");
    };
  }, [recording]);

  // the counter is painted into the node: a board re-render twice a second is not worth it
  useEffect(() => {
    if (!recording) return;
    const paint = () => {
      if (timerRef.current) timerRef.current.textContent = elapsedSince(recordingStartedAt);
    };
    paint();
    const id = setInterval(paint, 500);
    return () => clearInterval(id);
  }, [recording, recordingStartedAt]);

  /**
   * Which ways lead somewhere right now. While this mark records the only pull is up — «отмена»;
   * the voice starts only from a stage the pipeline can start from; the secretary only when the
   * screen has one to call.
   */
  const open = useCallback(
    (dir: Pull): boolean => {
      const now = useIngestStore.getState();
      if (now.stage === "recording") return dir === "up" && !now.toSecretary;
      if (dir === "down") return now.stage === "idle" || now.stage === "error" || now.stage === "question" || now.stage === "kept";
      if (dir === "up") return true;
      if (dir === "right") return onPullRight !== undefined;
      return false;
    },
    [onPullRight],
  );

  /**
   * The mark under a finger `dx`, `dy` away from where it came down — written straight into
   * the box's `translate` and `scale` in the pointer event, with no spring between the finger and the
   * mark and no script running between two events. Each axis has its own band (open or closed, by the
   * way it leads); the axis pulled takes its give whole, the other keeps `CROSS_SHARE` of it, and the
   * two change places smoothly across the diagonal — nothing jumps when the finger turns. Taut, the
   * mark is a little longer along the pull and narrower across. The socket shows as the mark leaves it.
   */
  const pose = useCallback(
    (dx: number, dy: number) => {
      const node = giveRef.current;
      if (!node) return;
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      // 0 — pulled straight up or down, 1 — straight left or right
      const side = ax + ay === 0 ? 0.5 : smooth((ax / (ax + ay) - 0.35) / 0.3);
      const x = Math.sign(dx) * rubber(ax, open(dx > 0 ? "right" : "left") ? LIVE_BAND : DEAD_BAND) * (CROSS_SHARE + (1 - CROSS_SHARE) * side);
      const y = Math.sign(dy) * rubber(ay, open(dy > 0 ? "down" : "up") ? LIVE_BAND : DEAD_BAND) * (CROSS_SHARE + (1 - CROSS_SHARE) * (1 - side));
      const away = Math.hypot(x, y);
      const taut = Math.min(1, away / TAUT_PX);
      const sx = 1 + taut * (side * STRETCH - (1 - side) * SQUEEZE);
      const sy = 1 + taut * ((1 - side) * STRETCH - side * SQUEEZE);
      held.current = { x, y, sx, sy };
      node.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
      node.style.scale = `${sx.toFixed(4)} ${sy.toFixed(4)}`;
      if (socketRef.current) socketRef.current.style.opacity = (Math.min(1, away / SOCKET_FULL_PX) * SOCKET_OPACITY).toFixed(3);
    },
    [open],
  );

  /**
   * The finger is gone — the mark goes home on its own spring (`--bk-spring`: a fifth past its
   * place, a little under, and home) and gets its shape back with a ring to it (`--bk-bounce`).
   * Two one-shots of the Web Animations API on one node: the compositor runs them, no script per frame.
   */
  const springBack = useCallback(() => {
    const node = giveRef.current;
    const from = held.current;
    held.current = AT_HOME;
    const socket = socketRef.current;
    if (socket) {
      socket.style.transition = `opacity 180ms ${EASE_OUT}`;
      socket.style.opacity = "0";
    }
    if (!node) return;
    node.style.translate = "";
    node.style.scale = "";
    if (Math.hypot(from.x, from.y) < 0.5 || typeof node.animate !== "function") {
      node.style.willChange = "";
      return;
    }
    const run = [
      node.animate([{ translate: `${from.x.toFixed(2)}px ${from.y.toFixed(2)}px` }, { translate: "0px 0px" }], { duration: BACK_MS, easing: springy(BK_SPRING) }),
      node.animate([{ scale: `${from.sx.toFixed(4)} ${from.sy.toFixed(4)}` }, { scale: "1 1" }], { duration: BACK_MS, easing: springy(BK_BOUNCE) }),
    ];
    back.current = run;
    run[0]!.onfinish = () => {
      // home and still: the box is no layer of its own at rest
      if (back.current === run) node.style.willChange = "";
    };
  }, []);

  /**
   * One wave from the socket, the mark's own kind (`bk-wave-out`) — a small one for a touch, a full
   * one for a way that has just armed. A one-shot on the compositor; a new wave takes the place of
   * one still in the air.
   */
  const ripple = useCallback((kind: "touch" | "click") => {
    const node = echoRef.current;
    if (!node || typeof node.animate !== "function") return;
    wave.current?.cancel();
    const full = kind === "click";
    wave.current = node.animate(
      [
        { opacity: 0, transform: `scale(${SOCKET_PX / ECHO_PX})`, easing: BK_WAVE },
        { opacity: full ? 0.95 : 0.65, offset: 0.09, easing: EASE_OUT },
        { opacity: 0, transform: `scale(${full ? 1 : 0.8})` },
      ],
      { duration: full ? 560 : 420 },
    );
  }, []);

  /** The press: down fast with the finger, up on the mark's spring — a hair past its size and home. */
  const pressIn = useCallback(() => {
    const node = leverRef.current;
    if (!node) return;
    node.style.transition = `scale ${PRESS_IN_MS}ms ${EASE_OUT}`;
    node.style.scale = PRESS_SCALE;
    ripple("touch");
  }, [ripple]);
  const pressOut = useCallback(() => {
    const node = leverRef.current;
    if (!node || node.style.scale === "") return;
    node.style.transition = `scale ${PRESS_OUT_MS}ms ${springy(BK_SPRING)}`;
    node.style.scale = "";
  }, []);

  // the phrase went on its way under a finger that never pulled (the send tap, the employee's face):
  // a disabled button hears no release, so the press is let go here
  useEffect(() => {
    if (busy) pressOut();
  }, [busy, pressOut]);

  const letGo = useCallback(() => {
    pressed.current = false;
    moved.current = false;
    springBack();
    pressOut();
    if (dragRef.current?.dir === "right") onPeek?.(false);
    pullRight?.set(0);
    moveDrag(null);
  }, [moveDrag, onPeek, pullRight, springBack, pressOut]);

  // The phrase went on its way while a finger was still on the mark («Готово» on the pick card, a
  // parse that came back): the button is disabled from that moment and no release will reach it —
  // the pull is forgotten here, or the mark would stay where the finger left it
  useEffect(
    () =>
      useIngestStore.subscribe((current, previous) => {
        if (current.stage === previous.stage || !pressed.current) return;
        if (current.stage !== "idle" && current.stage !== "recording" && current.stage !== "error" && current.stage !== "question" && current.stage !== "kept") letGo();
      }),
    [letGo],
  );

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      // the press answers on the employee's face and on the send button too — every tap of the mark
      if (!busy) pressIn();
      if (busy || !voice) return;
      pressed.current = true;
      moved.current = false;
      event.currentTarget.setPointerCapture(event.pointerId);
      start.current = { x: event.clientX, y: event.clientY };
      // a finger back on a mark still on its way home takes it from its place; for the length of the
      // pull the box is a layer of its own, so moving it paints nothing
      for (const run of back.current) run.cancel();
      back.current = [];
      held.current = AT_HOME;
      if (giveRef.current) giveRef.current.style.willChange = "translate, scale";
      if (socketRef.current) socketRef.current.style.transition = "none";
    },
    [busy, voice, pressIn],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!pressed.current) return;
      const dx = event.clientX - start.current.x;
      const dy = event.clientY - start.current.y;
      // the mark answers the first pixel — a pull is felt before it is counted as one
      pose(dx, dy);
      const far = Math.hypot(dx, dy);
      if (!moved.current) {
        if (far <= SLOP_PX) return;
        moved.current = true;
      }
      const dir = pullOf(dx, dy);
      const live = open(dir);
      // how far the finger has gone along the way pulled: it arms the way and leans the secretary out
      const along = dir === "down" || dir === "up" ? dy : dx;
      pullRight?.set(dir === "right" && live ? Math.min(1, Math.max(0, along / PULL_PX)) : 0);
      const recordingNow = useIngestStore.getState().stage === "recording";
      const armed = live && Math.abs(along) >= (recordingNow ? CANCEL_DISTANCE_PX : PULL_PX);
      const before = dragRef.current;
      // the way has just armed: a tick in the hand — letting go now does it
      if (armed && !(before?.armed && before.dir === dir)) {
        haptic(12);
        // …and a wave from the socket, in the same event as the tick
        ripple("click");
      }
      if ((before?.dir === "right") !== (dir === "right" && live)) onPeek?.(dir === "right" && live);
      moveDrag({ dir: live ? dir : null, armed });
    },
    [open, moveDrag, onPeek, pullRight, pose, ripple],
  );

  const onPointerUp = useCallback(
    (event?: ReactPointerEvent<HTMLButtonElement>) => {
      // a finger's tap ticks here: its touchend is cancelled (below), so the app's click listener that
      // ticks every other tap never hears one (D-147, D-173); a mouse still clicks and ticks there.
      // After the tap's own work, as that listener does: a pattern of the tap's own wins
      const tick = () => {
        if (event?.pointerType !== "touch") return;
        const at = Date.now();
        setTimeout(() => tapHaptic(at), 0);
      };
      // the mark springs back under any finger that leaves it (the employee's tap never reaches `letGo`)
      pressOut();
      if (!voice) {
        tick();
        onTap();
        return;
      }
      // a release with no press of this lever's own (the press came while the phrase was in flight)
      if (!pressed.current) return;
      const done = dragRef.current;
      const wasMoved = moved.current;
      letGo();
      const now = useIngestStore.getState();
      const mine = now.stage === "recording" && !now.toSecretary;

      if (done?.armed && done.dir) {
        if (mine) {
          // pulled away: the recording goes up in dust, with the sound of a step back
          cancelVoice();
          play?.("poof");
          sound("back");
          return;
        }
        if (done.dir === "down") {
          haptic([15, 30, 15]);
          // not awaited: stop and cancel settle with an opening microphone in the store itself
          void (pin ? startVoice(pin.address, { id: pin.id, name: pin.name }) : startVoice());
          return;
        }
        if (done.dir === "up") {
          tick();
          // for somebody picked the typed order is theirs too (the sheet opens on the request)
          if (pin) useComposeStore.getState().request("", pin);
          else setTextOpen(true);
          return;
        }
        if (done.dir === "right") {
          tick();
          onPullRight?.();
        }
        return;
      }
      // a finger that went somewhere and came off short of the way: the pull was let go
      if (wasMoved) return;
      if (mine) {
        // the tap that ends the phrase; shorter than a phrase can be, the store answers
        // «record_too_short» and the screen pinches
        tick();
        void stopVoice();
        return;
      }
      // a tap, however long the finger stayed: nothing is held on the mark any more
      tick();
      onTap();
    },
    [cancelVoice, letGo, onTap, onPullRight, stopVoice, startVoice, voice, play, pin, pressOut],
  );

  // Every gesture of the face — tap and pull — is done by the pointer events above, so the click a
  // browser makes from a finger's touch afterwards is never needed. It was harmful: by the time it
  // comes the tap has already changed the screen, and the browser aims it anew at the same point —
  // at the ball that slid under the finger (the «Дела» ball shut the card the tap had just opened)
  // or a link. A cancelled touchend makes no click, in Chrome and in Safari (D-173).
  const onTouchEnd = useCallback((event: ReactTouchEvent<HTMLButtonElement>) => {
    if (event.cancelable) event.preventDefault();
  }, []);

  // the browser took the touch away: the pull is forgotten; a recording goes on — no finger holds it
  const onPointerCancel = letGo;

  // The pipeline plays on this face, where the director is already looking: no second
  // mascot over the screen, the same one listens, saves, reads, sorts and throws (D-60).
  // the pipeline owns the face whatever the gestures are: while the batch flies the face
  // throws it, even though the pulls are off at that moment (the phrase is already in hand)
  // — all but the secretary's dictation: the small secretary listens to that, this mark stays itself
  const pipeline = stage === "recording" && toSecretary ? undefined : STAGE_FACE[stage];
  // a way armed shows what letting go will do, on the mark itself — where the finger does not cover
  // it: pulled down far enough the ring is already open to listen, pulled up the dot is lines of text
  const armed = drag?.armed && !recording ? drag.dir : null;
  const cancelArmed = recording && drag?.armed === true;
  const face: MascotState = pipeline ?? (armed === "down" ? "listening" : state);
  const faceThing = armed === "up" ? "lines" : thing;
  const faceGaze = drag?.dir && !recording ? PULL_GAZE[drag.dir] : gaze;
  // a recording for a picked person has the pick card as its caption (timer, «Готово»); the
  // face keeps only the red «Отпустите — отменю» of its own gesture
  const stageLine =
    caption && (cancelArmed || !(fromOrb && recording)) && !(stage === "recording" && toSecretary) ? STAGE_LINE[stage] : undefined;
  // the mark's own short word when no stage is said
  const line = stageLine ?? (caption ? (note ?? undefined) : undefined);
  // a way armed, the mark sits in its notch — a step further the way it is pulled
  const notch = drag?.armed && drag.dir ? NOTCH[drag.dir] : "0px 0px";
  // what the line under the mark says right now
  const word = cancelArmed ? "Отпустите — отменю" : line;

  return (
    <div className="flex flex-col items-center">
      {/* the box never changes size: it only carries the face, and `layout` keeps the parent's
          own resize (idle ↔ ring ↔ panel) from squashing what is inside it */}
      <motion.div layout className="relative flex items-center justify-center" style={{ width: BASE + 24, height: BASE + 24 }} transition={SPRING}>
        {/* the socket — where the mark stands at rest. It never moves with the finger: a thin ring
            shows as the mark is pulled out of it, and its waves leave from here. In the mark's colour
            (red while «отмена» is armed), at the mark's size, under the balls and the face; nothing
            of it is seen or runs at rest */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ scale: String(size / BASE), color: cancelArmed ? "var(--danger)" : STATE_LOOK[face].color }}
          data-testid="lever-socket"
        >
          <span className="absolute inset-0 [@media(max-height:760px)]:scale-[0.82]">
            <span
              ref={socketRef}
              className="absolute left-1/2 top-1/2 rounded-full"
              style={{ width: SOCKET_PX, height: SOCKET_PX, margin: -SOCKET_PX / 2, border: "1.5px solid currentColor", opacity: 0 }}
            />
            <span
              ref={echoRef}
              className="absolute left-1/2 top-1/2 rounded-full"
              style={{ width: ECHO_PX, height: ECHO_PX, margin: -ECHO_PX / 2, background: WAVE_FRONT, opacity: 0 }}
            />
          </span>
        </span>
        {around}
        {/* the size the screen asked for is a scale, not a new face: growing and shrinking
            rides the same spring as the box and never re-draws the SVG mid-flight; it stands
            above whatever is round it. The give under the finger is the box's own `translate`
            and `scale` (`pose`), which add to the `transform` this spring writes */}
        <motion.div ref={giveRef} initial={false} animate={{ scale: size / BASE }} transition={SPRING} className="relative z-[1] flex items-center justify-center">
          <button
            ref={leverRef}
            type="button"
            aria-label={
              recording
                ? "Идёт запись: нажмите — отправить, потяните вверх — отменить"
                : (label ??
                  (voice
                    ? `Маскот: потяните вниз — говорите, вверх — текст${onPullRight ? ", вправо — секретарь" : ""}, нажмите — задачи, сообщения, эфир, календарь`
                    : "Маскот: нажмите — дела"))
            }
            disabled={busy}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            // a mouse that slid off a face it does not pull (no capture there) lets the press go
            onPointerLeave={pressOut}
            onTouchEnd={onTouchEnd}
            onContextMenu={(event) => event.preventDefault()}
            data-testid="mascot-lever"
            data-recording={recording ? "1" : "0"}
            data-pull={drag?.dir ?? undefined}
            data-armed={drag?.armed ? "1" : undefined}
            // the press is `pressIn` / `pressOut`, scale only (DESIGN §2): down in the same frame as the
            // finger, up on the mark's spring
            className="relative flex items-center justify-center rounded-full"
            style={{
              width: BASE + 24,
              height: BASE + 24,
              touchAction: "none",
              WebkitUserSelect: "none",
              userSelect: "none",
              WebkitTouchCallout: "none",
            }}
          >
            {/* the voice is seen on the mark itself (D-205): its dot is the three bars, a wave trembles
                round it — both read `--mascot-level` from this button. The only thing the lever adds is
                the red under the face once the finger has gone far enough up to cancel */}
            <span
              aria-hidden
              className="absolute inset-0 rounded-full"
              style={{
                background: "var(--danger)",
                opacity: cancelArmed ? 0.22 : 0,
                transition: "opacity var(--t-instant) var(--ease-out)",
              }}
            />
            <span
              className="flex items-center justify-center [@media(max-height:760px)]:scale-[0.82]"
              style={{
                animation: waking ? "mascot-wake 520ms cubic-bezier(0.34, 1.4, 0.64, 1) both" : "none",
                // the notch — into it on the mark's `settle` (a tenth past and back), and out of it the same way
                translate: notch,
                transition: NOTCH_T,
              }}
              onAnimationEnd={(event) => {
                // the face's own animations end in here too: only the stretch of this wrapper counts
                if (event.target === event.currentTarget && event.animationName === "mascot-wake") setWaking(false);
              }}
            >
              {/* an act plays over a gaze as well: the screen gives one while the face looks at somebody
                  only when it was called on purpose — a failure, a pinch (idle acts are off then) */}
              <Face
                state={face}
                size={BASE}
                act={pipeline || armed ? null : act}
                gaze={pipeline ? null : faceGaze}
                carry={pipeline ? null : carry}
                season={season}
                thing={pipeline ? null : faceThing}
              />
            </span>
          </button>
        </motion.div>
        {/* what the assistant is doing, right under its own face and out of the flow — the
            face keeps the middle of the screen while the pipeline runs. The line leaves in a short
            fade, not in one frame; it comes in by `lineIn`, its words by `wordIn` */}
        <LocalPresence>
          {line ? (
            <motion.span
              key="line"
              className="absolute left-1/2 top-full z-20 flex -translate-x-1/2 flex-col items-center whitespace-nowrap pt-1 text-center"
              exit={LINE_OUT}
            >
              <span
                // the pill comes up as the line appears
                ref={lineIn}
                className="rounded-full px-3 py-1 text-[14px] font-medium leading-5"
                style={{ background: "color-mix(in srgb, var(--surface) 88%, transparent)", color: cancelArmed ? "var(--danger)" : "var(--text)" }}
                data-testid={stageLine ? undefined : "lever-note"}
              >
                {/* a new word is a new node — it rises in the pill that stays («Слушаю…» → «Сохраняю…» → «Распознаю…») */}
                <span key={word} ref={wordIn} className="inline-block">
                  {word}
                </span>
                {recording && !cancelArmed ? (
                  <span ref={timerRef} className="nums ml-1.5 text-muted">
                    0:00
                  </span>
                ) : null}
              </span>
              {/* the recording goes on by itself: how it ends is said for as long as it runs */}
              {recording && !fromOrb && !cancelArmed ? (
                <span className="mt-0.5 text-[12px] leading-4 text-muted" data-testid="lever-recording-ways">
                  нажмите — отправлю · вверх — отмена
                </span>
              ) : null}
            </motion.span>
          ) : null}
        </LocalPresence>
      </motion.div>

      {voice ? <QuietTextSheet open={textOpen} onClose={closeText} /> : null}
    </div>
  );
});
