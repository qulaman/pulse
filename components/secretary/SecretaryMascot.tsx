import type { GlyphId } from "@/components/brand/mark/glyphs";
import type { ActLook, StateLook } from "@/components/brand/mark/look";
import { LITE_PX } from "@/components/brand/mark/look";
import { Mark } from "@/components/brand/mark/Mark";
import type { Daypart, DeskPhase, DeskScene, Urgency } from "@/lib/errands/scene";
import type { MascotSeason } from "@/lib/mascot/season";

/** The secretary's own colour: the brand's deeper teal. */
export const SECRETARY_TONE = "color-mix(in srgb, var(--accent-2) 82%, var(--surface-2))";
/** The mark itself is drawn brighter than the tone of the desk: it has to carry a thing inside it. */
const TONE = "var(--accent-2)";

/**
 * The one-shots of the secretary's face (D-97): «есть!» on «Принял», the small things done at
 * the desk while nobody asks, the morning arrival, the director's «спасибо».
 */
export type SecretaryAct =
  | "accept"
  | "sip"
  | "headset"
  | "headsetRight"
  | "stretch"
  | "stretchSide"
  | "clock"
  | "papers"
  | "plant"
  | "arrive"
  | "thanks";

/** How long each act takes: the screen clears it after this, the one-shots of the act last exactly this. */
export const SEC_ACT_MS: Record<SecretaryAct, number> = {
  accept: 900,
  sip: 2600,
  headset: 2200,
  // the same small things another way: the other side, a stretch to the side — so a day at the
  // desk does not repeat one take
  headsetRight: 2200,
  stretch: 2400,
  stretchSide: 2400,
  clock: 2200,
  papers: 2000,
  plant: 2800,
  arrive: 2600,
  thanks: 2600,
};

// The one-shots of the small secretary at the director's desk that are not acts of
// the secretary's own face — a request arriving in its ring, the call stepping up. Kept out of
// `SecretaryAct` on purpose: the galleries and the tests list every act by name.
/**
 * `take` — the director's request has just gone to it: a wave comes into the ring and the ring gulps;
 * `urge` — nobody has taken the request and it now calls harder: the ring kicks, one strong wave leaves.
 */
export type SecretaryFlare = "take" | "urge";

/** How long each flare plays: its one-shots last exactly this (the wave of `urge` ends at 1130 ms). */
export const SEC_FLARE_MS: Record<SecretaryFlare, number> = {
  take: 1000,
  urge: 1150,
};

const FLARES: Record<SecretaryFlare, ActLook> = {
  take: { ringAnim: "bk-a-gulp", glow: "in" },
  urge: { ringAnim: "bk-a-kick", glow: "burst" },
};

/** How long the finish after «Готово» plays: the tick stands this long. */
export const FINISH_MS = 2_200;

/** What the dot is for each errand (lib/errands/scene.ts): the thing asked for. */
export const SCENE_GLYPH: Record<DeskScene, GlyphId> = {
  coffee: "cup",
  tea: "tea",
  water: "glass",
  dnd: "dnd",
  security: "shield",
  guest: "guest",
  meeting: "meeting",
  doctor: "medic",
  come: "go",
  taxi: "car",
  print: "printer",
  lunch: "lunch",
  courier: "box",
  other: "lines",
};

const ACTS: Record<SecretaryAct, ActLook> = {
  accept: { glyph: "check", glyphAnim: "bk-a-g-pop", all: "bk-a-nod" },
  sip: { glyph: "cup", glyphAnim: "bk-a-g-bob" },
  headset: { wearAnim: "bk-a-wear-fix", lookAnim: "bk-a-lookup" },
  headsetRight: { wearAnim: "bk-a-wear-fix-r", lookAnim: "bk-a-lookup" },
  stretch: { ringAnim: "bk-a-inhale", lidAnim: "bk-a-rest" },
  stretchSide: { ringAnim: "bk-a-lean", lidAnim: "bk-a-rest" },
  clock: { glyph: "clock", glyphAnim: "bk-a-g-bob" },
  papers: { glyph: "stack", glyphAnim: "bk-a-g-shuffle" },
  plant: { glyph: "plant", glyphAnim: "bk-a-g-pop" },
  arrive: { all: "bk-a-hop2", glow: "waves" },
  thanks: { glyph: "heart", glyphAnim: "bk-a-g-beat", extra: "spark" },
};

const BREATH = "bk-breath 3.4s var(--ease-in-out) infinite";
const CALM = "bk-calm 4.6s var(--ease-in-out) infinite";
const RING = "bk-ring-ring 1.1s linear infinite";
// the small secretary's hardest call is a telephone ringing — 0.6 s of ringing, 1.1 s of
// silence, two rings to one waking beat of the mark (3.4 s) — not a shiver with no end
const RING_BURSTS = "bk-sec-ring 1.7s linear infinite";

/** What the three figures do for a request in a phase — the secretary's own table over the mark's language. */
function lookOf({
  scene,
  phase,
  bare,
  talking,
  urgency,
  asleep,
  still,
  cheer,
  mini,
  listening,
  pace,
}: {
  /** the beat of the big mark beside the small secretary, ms — the ring of a job in hand breathes at it */
  pace: number | null;
  scene: DeskScene | null;
  phase: DeskPhase;
  bare: boolean;
  talking: boolean;
  urgency: Urgency;
  asleep: boolean;
  still: boolean;
  cheer: boolean;
  /** the small secretary beside the director's face: no headset to ring, awake and looking about at rest */
  mini: boolean;
  /** the director is saying a request into it (D-99) */
  listening: boolean;
}): StateLook {
  // The director dictates to the secretary: it listens exactly as the big mark does (STATE_LOOK.listening)
  // — the ring opens into its arcs, the dot is the three bars of the voice, the light takes the voice
  // (`--mascot-level` from an ancestor). Over whatever the ring held: the words are for it now
  if (listening) return { color: TONE, ring: "open", spin: "drift", core: "bars", glow: "voice", ringAnim: "bk-calm 2.8s var(--ease-in-out) infinite" };
  const party = cheer ? ({ extra: "confetti" } as const) : null;
  // the face is talking while the balls are out: no request in it
  if (talking) return { color: TONE, glow: "talk", blink: true, coreAnim: "bk-talk 0.9s var(--ease-in-out) infinite", ringAnim: CALM, ...party };
  if (bare) return { color: TONE, glow: "pulse", look: "wander", blink: true, ringAnim: BREATH, ...party };
  const alarm = scene === "security";
  if (phase === "asked" && scene) {
    // a request nobody took: the headset rings, the thing asked for hops; the longer it waits, the harder
    return {
      color: alarm || urgency === 2 ? "var(--danger)" : urgency === 1 ? "var(--warn)" : TONE,
      glyph: SCENE_GLYPH[scene],
      glow: "fast",
      // the small secretary rings in bursts; the secretary's own face keeps its shake
      all: urgency === 2 ? (mini ? RING_BURSTS : "bk-shake 0.3s linear infinite") : `bk-call ${urgency === 1 ? "1.3s" : "1.8s"} var(--ease-in-out) infinite`,
      ...(mini ? null : { wearAnim: RING }),
      ...(alarm ? ({ ring: "dim", comet: true } as const) : null),
      ...party,
    };
  }
  if (phase === "doing" && scene) {
    // the job: its thing in the ring, at work; the guards are called under a red light going round
    return alarm
      ? { color: "var(--danger)", ring: "dim", comet: true, glyph: "shield", glow: "fast", ...party }
      : // beside the director's mark the ring of a job in hand breathes at that mark's beat, not on a clock of its own
        { color: TONE, glyph: SCENE_GLYPH[scene], glow: "quiet", ringAnim: mini && pace ? `bk-calm ${pace}ms var(--ease-in-out) infinite` : CALM, ...party };
  }
  if (phase === "done") {
    return { color: TONE, glyph: "check", glow: "pulse", ringAnim: BREATH, halo: "bk-halo-beat 3.4s var(--ease-in-out) infinite", ...party };
  }
  // at rest: at night it dozes; on a screen nobody has touched it sits still; else it is at its desk
  if (asleep) return { color: TONE, glyph: "shut", glow: "sleep", all: "bk-sleep 5.8s var(--ease-in-out) infinite", halo: "bk-sleep-halo 5.8s var(--ease-in-out) infinite" };
  if (still) return { color: TONE, glow: "quiet", ...party };
  return { color: TONE, glow: "pulse", look: mini ? "wander" : "desk", blink: true, ringAnim: BREATH, ...party };
}

/**
 * What the secretary's ring wears (D-87): a headset — a band over the top, a cup at each side, a
 * microphone on a boom — and a bow tie under it. That is the whole difference from the mascot: the
 * same mark, in the secretary's teal, dressed for the reception. `tieOnly` — the small secretary
 * beside the director's face (D-210): the bow tie alone.
 */
function Headset({ tieOnly = false }: { tieOnly?: boolean }) {
  const light = "color-mix(in srgb, currentColor 30%, #e6f2ef)";
  return (
    <svg viewBox="-80 -80 160 160" aria-hidden data-prop={tieOnly ? "tie" : "headset"}>
      {tieOnly ? null : (
        <>
          <path d="M -58 -12 A 59.5 59.5 0 0 1 58 -12" fill="none" stroke={light} strokeWidth="3" strokeLinecap="round" />
          <rect x="-66" y="-14" width="11" height="28" rx="5.5" fill={light} />
          <rect x="55" y="-14" width="11" height="28" rx="5.5" fill={light} />
          <path d="M 61 13 Q 64 47 38 54" fill="none" stroke={light} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="34" cy="55" r="4.8" fill="currentColor" stroke="var(--bg)" strokeWidth="1.6" />
        </>
      )}
      <path d="M 0 63 L -12.5 55 V 71 Z M 0 63 L 12.5 55 V 71 Z" fill={light} stroke={light} strokeWidth="2.4" strokeLinejoin="round" />
      <circle cx="0" cy="63" r="3.4" fill="currentColor" stroke="var(--bg)" strokeWidth="1.4" />
    </svg>
  );
}

/**
 * The secretary's own face (D-87, D-97, D-207): the mark of the mascot in the secretary's teal, with
 * a headset and a bow tie — the receptionist of the family. Its dot shows the director's request:
 *   rest    at the desk: eyes on the work with a glance up now and then; a small act once in a
 *           while — a sip, the headset set right, a stretch, a look at the clock, the papers
 *           squared, the plant watered; at night (outside the delivery window) it dozes
 *   asked   a request nobody took: the headset rings, the thing asked for is in the ring and the
 *           mark hops, «+N» at its shoulder for the ones behind; the longer it waits the harder it
 *           calls — faster and amber, then shaking and red
 *   doing   the job: its thing in the ring, at work — a cup steaming, a car on the road, a sheet
 *           out of the printer; the guards are called under a red light going round the ring
 *   done    after «Готово»: a tick
 * `bare` drops the request (the face is talking while the balls are out); `mini` is the small
 * secretary at the director's desk. Drawn by the mark's engine (components/brand/mark/Mark.tsx):
 * transform and opacity only, CSS keyframes.
 */
export function SecretaryMascot({
  scene,
  phase,
  size = 128,
  talking = false,
  bare = false,
  mini = false,
  act = null,
  urgency = 0,
  queue = 0,
  daypart = "day",
  look = null,
  cheer = false,
  still = false,
  season = null,
  listening = false,
  flare = null,
  pace = null,
}: {
  scene: DeskScene | null;
  phase: DeskPhase;
  size?: number;
  /** a one-shot of the small secretary's own (see `SecretaryFlare`); an act outranks it */
  flare?: SecretaryFlare | null;
  /** the beat of the mark it stands beside, ms (components/pulse/beat.ts) — `mini` only */
  pace?: number | null;
  talking?: boolean;
  bare?: boolean;
  /** the director is saying a request into it (D-99): it listens, as the big mark does */
  listening?: boolean;
  /** the small secretary beside the director's face (D-210): no headset — the bow tie alone; its own request only, no small acts */
  mini?: boolean;
  act?: SecretaryAct | null;
  urgency?: Urgency;
  queue?: number;
  daypart?: Daypart;
  /** where the pupil goes and holds, −1..1 on each axis (the desk turned to the director's face) */
  look?: { x: number; y: number } | null;
  /** a quick job was just closed — confetti (the caller asks only after the D-40 gate) */
  cheer?: boolean;
  /**
   * The deep rest of a screen nobody has touched for minutes (D-119): the secretary sits still —
   * no waves, no glances. Anything asked of the secretary ends it.
   */
  still?: boolean;
  /** a holiday of the company's calendar to dress for (D-119) — over the headset band */
  season?: MascotSeason | null;
  /** kept for the screens that asked for the room of a job: the mark has no room, the thing is in the ring */
  room?: boolean;
}) {
  const rest = !bare && phase === "rest";
  // the director's voice wakes it: a sleeper cannot listen
  const asleep = rest && daypart === "night" && !listening;
  // an avatar plays no acts; neither does a sleeper, nor a listener — its dot is the voice
  const doing = size < LITE_PX || asleep || listening ? null : act;
  // a flare plays where an act would, and only when no act does
  const flaring = doing || size < LITE_PX || asleep || listening ? null : flare;
  const state = listening ? "listening" : bare ? (talking ? "talking" : "bare") : asleep ? "asleep" : phase;
  const waiting = !bare && !listening && phase === "asked" && queue > 0;
  return (
    <Mark
      kind="secretary"
      state={state}
      act={doing}
      size={size}
      look={lookOf({ scene, phase, bare, talking, urgency, asleep, still, cheer, mini, listening, pace })}
      part={doing ? ACTS[doing] : flaring ? FLARES[flaring] : null}
      ms={doing ? SEC_ACT_MS[doing] : flaring ? SEC_FLARE_MS[flaring] : 0}
      gaze={look}
      season={season}
      wear={<Headset tieOnly={mini} />}
      badge={waiting ? <span className="nums">+{queue}</span> : null}
    />
  );
}
