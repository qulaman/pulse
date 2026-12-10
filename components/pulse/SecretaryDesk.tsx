"use client";

import { useIsPresent } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import { Blend } from "@/components/brand/Blend";
import { BEATS, type Beat } from "@/components/pulse/beat";
import { SEC_ACT_MS, SEC_FLARE_MS, SECRETARY_TONE, SecretaryMascot, type SecretaryFlare } from "@/components/secretary/SecretaryMascot";
import { untilLine, type DeskPhase, type DeskScene, type Urgency } from "@/lib/errands/scene";
import { haptic } from "@/lib/haptics";
import { useMascotSeason } from "@/lib/mascot/useSeason";
import { subscribeIngestLevel, useIngestStore } from "@/lib/store/ingest";
import { useDeepRest } from "@/lib/useDeepRest";
import { elapsedSince } from "@/lib/voice/stages";

/** The secretary stands in this box; the screen places the box, not its parts. */
export const DESK_W = 56;
export const DESK_H = 56;
/** Where the small mark sits inside the box: its middle, for the big face to look at. */
export const DESK_FACE = { x: 28, y: 28 };
/** The side of the small mark. */
const MARK = 48;

const EDGE = "color-mix(in srgb, var(--border) 70%, var(--text-muted))";
/** How long the way out of the frame or back takes (D-103). */
const MOVE_MS = 1_600;
/** The nod of «увидел» (D-106 §8) and the call of a question just come: two bows to the big face. */
const NOD_MS = 1_100;

const CAPTION = "absolute left-1/2 top-full mt-1 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap text-[11px] font-medium leading-3";
const BADGE = "absolute flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-bold leading-none text-bg";

// nothing round the ring comes in one frame — a sign pops out on a spring (the curve is in
// the keyframes), a new number drops in from above, a new line under the mark rises into place
const BADGE_IN = "desk-badge-in 360ms linear both";
const NUM_IN = "desk-num-in 240ms var(--ease-out) both";
const LINE_IN = "desk-line-in 220ms var(--ease-out) both";

// where the pupil goes — to the big face; down, in the bow of leaving; up to the
// left, where the request comes from
const TO_FACE = { x: -1, y: -0.2 };
const BOWED = { x: -0.5, y: 0.8 };
const TO_CARD = { x: -0.8, y: -0.6 };

// The small mark keeps the big mark's clock.
/** The loops of the small mark that go by the beat: the ring's breath, its light, its waves. */
const ON_BEAT = new Set(["bk-calm", "bk-breath", "bk-halo-beat", "bk-wave-out"]);
/** The small mark takes each beat this much after the big one: the pulse is seen passing from one to the other. */
const BEAT_LAG_MS = 280;
/** How far up from the small mark the big one is looked for: the face's box holds both. */
const CLIMB = 8;

/** The first wave of the big mark beside the desk (the nearest one up the tree, as components/pulse/beat.ts finds it). */
function bigWave(from: Element): Element | null {
  let node = from.parentElement;
  for (let step = 0; node && step < CLIMB; step++, node = node.parentElement) {
    const wave = node.querySelector(".mascot:not(.secretary-mascot) .bk-wave-1");
    if (wave) return wave;
  }
  return null;
}

/**
 * Puts the small mark's loops of this `period` on the big mark's clock, `BEAT_LAG_MS` behind it — by
 * their `startTime`, already running, as the field's loops are put (`alignField`). A big mark that
 * beats at another pace, or does not beat at all, leaves the small one its own clock; a loop already
 * on the beat, a paused one and one not started yet are left alone. Read once per call, nothing per frame.
 */
function keepBeat(root: Element, period: number): void {
  const lead = bigWave(root)
    ?.getAnimations()
    .find((one): one is CSSAnimation => one instanceof CSSAnimation && one.animationName === "bk-wave-out");
  if (!lead || lead.playState !== "running" || lead.startTime === null) return;
  if (Math.abs(Number(lead.effect?.getComputedTiming().duration) - period) > 40) return;
  const base = Number(lead.startTime) + BEAT_LAG_MS;
  const clock = document.timeline.currentTime;
  const now = clock === null ? performance.now() : Number(clock);
  for (const anim of root.getAnimations({ subtree: true })) {
    if (!(anim instanceof CSSAnimation) || anim.playState !== "running" || anim.startTime === null) continue;
    if (!ON_BEAT.has(anim.animationName)) continue;
    if (Math.abs(Number(anim.effect?.getComputedTiming().duration) - period) > 40) continue;
    const off = (((Number(anim.startTime) - base) % period) + period) % period;
    if (Math.min(off, period - off) < 2) continue;
    anim.startTime = base + Math.floor((now - base) / period) * period;
  }
}

/**
 * The secretary on the waiting screen (D-85, D-207, D-210): not a circle among the idlers and not a
 * ball on the orbit, but a small mark of its own to the right of the big one — the mascot's mark in
 * the secretary's teal, a bow tie under the ring, nothing beside it. A tap turns it to the big face
 * (and the big face's eye to it), and only then do the errand buttons come out over the head.
 *
 * Everything the director asked for lives inside its ring, where the dot was: the thing asked for
 * hopping until somebody takes it — amber, then red, the longer it waits — the thing at work once
 * somebody has, a tick after «Готово». Round the ring only what the ring cannot say: a green tick
 * of «увидел», the count of requests in the air, «?» of a question, and under it one line — the
 * minutes promised, «ждёт связи» or «не на месте». Everything moves on transform and opacity.
 *
 * Stepped away («не на месте»), the mark slides out and an empty ring is left; back, it slides in.
 * After «Готово» it leans over to the big face with the tick.
 */
export function SecretaryDesk({
  attending,
  count,
  tone,
  label,
  scene = null,
  phase = "rest",
  urgency = 0,
  away = null,
  seen = false,
  waiting = 0,
  etaLeft = null,
  asking = false,
  listening = false,
  acceptKey = 0,
  peeking = false,
  onTheWay = 0,
  beat = "awake",
  face = "",
  onTap,
  onHold,
}: {
  /** bumped the moment somebody takes a request (useDeskFocus): the mark nods once with a tick */
  acceptKey?: number;
  /** turned to the big face: the eye goes left, nothing of its own in the ring */
  attending: boolean;
  /** errands in the air right now — a small badge at the ring */
  count: number;
  /** the badge colour: waiting for somebody to take it, or taken */
  tone: string;
  label: string;
  /** What the secretaries are doing about the director's requests right now (D-97): the thing in the ring. */
  scene?: DeskScene | null;
  phase?: DeskPhase;
  urgency?: Urgency;
  /** every secretary has stepped away — until when (D-99): an empty ring, a caption */
  away?: string | null;
  /**
   * the secretary has opened the request nobody has taken yet (D-106 §8): a nod to the big
   * face the moment it happens, then a tick at the ring; null — not known yet (loading)
   */
  seen?: boolean | null;
  /** requests kept on the phone without network (D-106): «ждёт связи» under the mark */
  waiting?: number;
  /** minutes left of what the secretary promised on «Принял»; the line under the mark counts them down */
  etaLeft?: number | null;
  /** the secretary has asked something and waits for the director's answer */
  asking?: boolean;
  /**
   * the director is saying a request to the secretary right now: it listens as the big mark does —
   * the ring open, the dot the bars of the voice, the voice's level; the time runs under it
   */
  listening?: boolean;
  /** the mark is being pulled to the right and the secretary is looking out: its eye is on the big face */
  peeking?: boolean;
  /** requests on their way to the server right now; one more — the secretary catches it */
  onTheWay?: number;
  /** the beat of the big mark beside it (components/pulse/beat.ts): the small one breathes after it */
  beat?: Beat;
  /** the big mark's state — a new one starts that mark's clock anew, and the small one takes it again */
  face?: string;
  onTap: () => void;
  /** holding the mark: the director says a request to the secretary in his own words (D-99) */
  onHold?: (down: boolean) => void;
}) {
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const release = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    if (held.current) {
      held.current = false;
      onHold?.(false);
      return true;
    }
    return false;
  };
  // the screen has let the secretary go and it is on its way out (SecretarySlot): it leaves with a bow
  const leaving = !useIsPresent();
  const handing = phase === "done" && !attending;
  // «ушёл / вернулся»: the moment the presence turns, the mark slides out of the frame or back —
  // the empty ring is shown only once the way out is over
  const [seenAway, setSeenAway] = useState(Boolean(away));
  const [move, setMove] = useState<"leave" | "arrive" | null>(null);
  if (seenAway !== Boolean(away)) {
    setSeenAway(Boolean(away));
    setMove(away ? "leave" : "arrive");
  }
  useEffect(() => {
    if (!move) return;
    const timer = setTimeout(() => setMove(null), MOVE_MS);
    return () => clearTimeout(timer);
  }, [move]);
  const gone = Boolean(away) && move !== "leave";
  // «увидел»: the nod plays on the turn from unseen to seen, not on a screen opened after it —
  // the first value known (after loading, or for a new request) is only where counting starts
  const saw = seen === true && phase === "asked";
  const [sawBefore, setSawBefore] = useState<boolean | null>(seen === null ? null : saw);
  const [nod, setNod] = useState(false);
  if (seen === null) {
    if (sawBefore !== null) setSawBefore(null);
  } else if (sawBefore === null) {
    setSawBefore(saw);
  } else if (sawBefore !== saw) {
    setSawBefore(saw);
    if (saw) setNod(true);
  }
  useEffect(() => {
    if (!nod) return;
    const timer = setTimeout(() => setNod(false), NOD_MS);
    return () => clearTimeout(timer);
  }, [nod]);
  const nodding = nod && saw && !move && !attending;
  // a question for the director has just come — the same two bows to the big face call him,
  // as the «?» pops out at the ring. A question the desk was drawn with is not news (adjusted during render)
  const [askedBefore, setAskedBefore] = useState(asking);
  const [hail, setHail] = useState(false);
  if (askedBefore !== asking) {
    setAskedBefore(asking);
    if (asking) setHail(true);
  }
  useEffect(() => {
    if (!hail) return;
    const timer = setTimeout(() => setHail(false), NOD_MS);
    return () => clearTimeout(timer);
  }, [hail]);
  const hailing = hail && asking && !move && !attending;
  // «Принял»: somebody has taken the request — the mark nods once with a tick in its ring, where the
  // thing asked for has just stopped hopping. The value it was drawn with is not news (adjusted during render)
  const [acceptSeen, setAcceptSeen] = useState(acceptKey);
  const [accepting, setAccepting] = useState(false);
  if (acceptSeen !== acceptKey) {
    setAcceptSeen(acceptKey);
    setAccepting(true);
  }
  useEffect(() => {
    if (!accepting) return;
    const timer = setTimeout(() => setAccepting(false), SEC_ACT_MS.accept);
    return () => clearTimeout(timer);
  }, [accepting]);
  // the desk's own one-shots (`SecretaryFlare`). A request has just left for the
  // secretary — it catches it: a wave into the ring, a gulp, the mark knocked back a little. Nobody
  // has taken the request and it now calls harder — a kick of the ring and one strong wave mark the
  // step. The values the desk was drawn with are not news (adjusted during render)
  const [flare, setFlare] = useState<{ kind: SecretaryFlare; n: number } | null>(null);
  const [waySeen, setWaySeen] = useState(onTheWay);
  if (waySeen !== onTheWay) {
    setWaySeen(onTheWay);
    if (onTheWay > waySeen) setFlare({ kind: "take", n: (flare?.n ?? 0) + 1 });
  }
  const [urgencySeen, setUrgencySeen] = useState(urgency);
  if (urgencySeen !== urgency) {
    setUrgencySeen(urgency);
    if (urgency > urgencySeen && phase === "asked") setFlare({ kind: "urge", n: (flare?.n ?? 0) + 1 });
  }
  useEffect(() => {
    if (!flare) return;
    const timer = setTimeout(() => setFlare(null), SEC_FLARE_MS[flare.kind]);
    return () => clearTimeout(timer);
  }, [flare]);
  const catching = flare?.kind === "take" && !move && !listening;
  // deep rest (nobody has touched the screen for minutes): a mark with nothing to show stops where
  // it is (D-119); anything the director should see (a request, a job, a way out) keeps moving
  const deep = useDeepRest();
  const season = useMascotSeason();
  const frozen = deep && phase === "rest" && !attending && !move && !nodding && !hailing && !listening && !accepting && !flare && !peeking && !leaving;
  // out of the frame or in; the nod; the small hop of turning round to the big face; or, after
  // «Готово», the lean over to the big face with the tick and back (D-97). A mark listening to the
  // director stays where it is: its ring tells it
  const motion = listening
    ? "none"
    : move
      ? `${move === "leave" ? "bk-d-leave" : "bk-d-arrive"} ${MOVE_MS}ms ease-in-out both`
      : nodding || hailing
        ? // two bows to the big face, the second let go on a spring (the curves are in the keyframes)
          `bk-d-nod ${NOD_MS}ms ease-in-out both`
        : catching
          ? // knocked back by the request as its card flies in (SecretaryCard: 260 ms), and springs back
            "bk-d-catch 520ms linear 180ms both"
          : attending
            ? // it leans to the big face a beat after that face's eye has gone to it, and stays leaning while it is asked
              "bk-d-turn 420ms ease-out 90ms both"
            : handing
              ? // a wind-up, a dart to the big face, the tick held out, and back on a spring
                "bk-d-handoff 2.2s linear both"
              : "none";

  // The voice reaches the listening mark as it reaches the big one: `--mascot-level` on its own box,
  // painted straight from the microphone ~20 times a second, never through React state (D-126)
  const markRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const recordingStartedAt = useIngestStore((s) => (listening ? s.recordingStartedAt : null));
  useEffect(() => {
    if (!listening) return;
    const node = markRef.current;
    let last = 0;
    const off = subscribeIngestLevel((value) => {
      const now = performance.now();
      if (now - last < 50) return;
      last = now;
      node?.style.setProperty("--mascot-level", Math.min(1, Math.max(0, value)).toFixed(3));
    });
    return () => {
      off();
      node?.style.removeProperty("--mascot-level");
    };
  }, [listening]);
  // the time of the dictation under the mark, painted into the node twice a second
  useEffect(() => {
    if (!listening) return;
    const paint = () => {
      if (timerRef.current) timerRef.current.textContent = elapsedSince(recordingStartedAt);
    };
    paint();
    const id = setInterval(paint, 500);
    return () => clearInterval(id);
  }, [listening, recordingStartedAt]);
  // whenever the small mark's loops or the big mark's clock are new, the small one takes the
  // big one's beat — a moment after the change, so the read of the animations never lands in the
  // frame of a tap (it would make the browser work the styles out in the middle of the commit)
  const period = BEATS[beat].ms;
  useEffect(() => {
    const root = markRef.current;
    if (!root || frozen) return;
    const timer = setTimeout(() => keepBeat(root, period), 160);
    return () => clearTimeout(timer);
  }, [period, face, phase, scene, attending, listening, gone, move, frozen]);
  // the promise under the mark, as one string: a new minute is a new line that rises into place
  const etaText = etaLeft === null ? "" : etaLeft > 0 ? `${etaLeft} мин` : etaLeft >= -1 ? "вот-вот" : `+${-etaLeft} мин`;
  return (
    <button
      type="button"
      // a tap asks with the buttons; a hold (≥350 ms) records a request in the director's own
      // words; the keyboard still gets the tap
      onClick={(event) => {
        if (event.detail === 0) onTap();
      }}
      onPointerDown={() => {
        held.current = false;
        if (!onHold) return;
        holdTimer.current = setTimeout(() => {
          holdTimer.current = null;
          held.current = true;
          // the same answer in the hand as the big mark's hold: the microphone is opening
          haptic([15, 30, 15]);
          onHold(true);
        }, 350);
      }}
      onPointerUp={() => {
        if (!release()) onTap();
      }}
      onPointerCancel={() => void release()}
      onContextMenu={(event) => event.preventDefault()}
      aria-label={label}
      aria-pressed={attending}
      data-testid="secretary-desk"
      data-attending={attending ? "1" : "0"}
      className={`relative block transition-transform duration-[120ms] active:scale-[0.96] ${frozen ? "sec-paused" : ""}`}
      data-away={away ? "1" : "0"}
      style={{
        width: DESK_W,
        height: DESK_H,
        touchAction: "none",
        // iOS: a hold to dictate must not open the callout menu or the magnifier (D-106 §9)
        WebkitTouchCallout: "none",
        WebkitTapHighlightColor: "transparent",
        WebkitUserSelect: "none",
        userSelect: "none",
      }}
    >
      {gone ? (
        // nobody there (D-99): an empty ring where the mark was, the caption says until when
        <svg aria-hidden width={DESK_W} height={DESK_H} viewBox={`0 0 ${DESK_W} ${DESK_H}`} className="absolute inset-0 overflow-visible" data-testid="desk-empty">
          <circle cx={DESK_FACE.x} cy={DESK_FACE.y} r="18" fill="none" stroke={EDGE} strokeWidth="1.8" strokeDasharray="2.6 4.8" strokeLinecap="round" />
        </svg>
      ) : null}

      {/* the small mark: the secretary's own (D-87, D-207) — what was asked is in its ring */}
      <span
        ref={markRef}
        hidden={gone}
        // `desk-mark` — the name the stylesheet delays this mark's glance by
        className="desk-mark absolute block"
        style={{ left: DESK_FACE.x - MARK / 2, top: DESK_FACE.y - MARK / 2, width: MARK, height: MARK, "--accent": SECRETARY_TONE } as CSSProperties}
        data-testid="desk-secretary"
        data-move={move ?? undefined}
        data-nod={nodding ? "1" : undefined}
        data-listening={listening ? "1" : undefined}
      >
        {/* a turn from one of these to another starts from where the last one left the mark */}
        <Blend k={motion} origin="50% 100%" html>
          <span className="block" style={{ transformOrigin: "50% 100%", animation: motion }}>
            <SecretaryMascot
              mini
              season={season}
              size={MARK}
              // turned to the big face it shows nothing of its own; on the way out or in — the look of the way
              scene={move || attending ? null : scene}
              phase={move || attending ? "rest" : phase}
              urgency={urgency}
              listening={listening}
              // «Принял»: the nod with a tick, over the thing now at work
              act={accepting && !listening && !move ? "accept" : null}
              // a request caught, a call stepped up — never over «Принял»
              flare={flare && !accepting && !listening && !move ? flare.kind : null}
              // the ring of a job in hand breathes at the big mark's beat
              pace={period}
              // the way it goes; the big face while it nods or hands the job over; else it looks about —
              // listening, its dot is the voice, not a pupil. Leaving, the eye goes down with the bow;
              // looking out, it is on the big face; catching a request, it looks up to where the card comes from
              look={
                listening
                  ? null
                  : move
                    ? { x: move === "leave" ? 1 : -1, y: 0 }
                    : leaving
                      ? BOWED
                      : catching
                        ? TO_CARD
                        : attending || nodding || hailing || handing || peeking
                          ? TO_FACE
                          : null
              }
            />
          </span>
        </Blend>
        {saw ? (
          // «увидел»: a green tick at the ring — the secretary is on it, nobody has taken it yet
          // it pops out as the first bow goes down, not in the frame the news came in
          <span
            className={`${BADGE} -bottom-1 -left-1 h-4 min-w-4 px-0`}
            style={{ background: "var(--ok)", boxShadow: "0 0 0 2px var(--bg)", animation: "desk-badge-in 360ms linear 180ms both" }}
            data-testid="desk-seen"
          >
            <svg aria-hidden width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 5.3 4.1 7.3 8 3" />
            </svg>
          </span>
        ) : null}
        {asking ? (
          // a question waits for the director's answer: «?» at the ring
          // it pops out, then glows
          <span
            className={`${BADGE} -left-1.5 -top-1.5 h-4 min-w-4 px-0 font-black`}
            style={{ background: "var(--warn)", animation: `${BADGE_IN}, smc-glow 1.2s ease-in-out infinite` }}
            data-testid="desk-question"
          >
            ?
          </span>
        ) : null}
      </span>

      {/* how many errands are in the air — the number the ball used to carry */}
      {count > 0 ? (
        // the badge pops out, a new number drops in from above, the colour of «взяли» comes over 240 ms
        <span
          className={`nums ${BADGE} -right-1 -top-1`}
          style={{ background: tone, boxShadow: "0 0 0 2px var(--bg)", animation: BADGE_IN, transition: "background-color 240ms var(--ease-out)" }}
          data-testid="secretary-count"
        >
          <span key={count} className="block" style={{ animation: NUM_IN }}>
            {count}
          </span>
        </span>
      ) : null}

      {/* one line under the mark: what the ring cannot say — first of all, while the director dictates,
          that it listens and for how long (the big mark says nothing of a recording that is not its own) */}
      {listening ? (
        <span className={`nums ${CAPTION}`} style={{ color: "var(--text)" }} data-testid="desk-listening">
          Слушаю
          <span ref={timerRef} className="text-muted">
            0:00
          </span>
        </span>
      ) : waiting > 0 ? (
        // kept on the phone, it goes by itself once the network is back (D-106)
        <span className={CAPTION} style={{ color: "var(--warn)" }} data-testid="desk-waiting">
          <span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: "var(--warn)", animation: "smc-glow 1.2s ease-in-out infinite" }} />
          ждёт связи{waiting > 1 ? ` · ${waiting}` : ""}
        </span>
      ) : away ? (
        <span className={CAPTION} style={{ color: "var(--warn)" }}>
          не на месте {untilLine(away)}
        </span>
      ) : etaLeft !== null && phase === "doing" && !attending ? (
        // the promise counting down: «4 мин», then «вот-вот», then late in the warning colour
        <span className={`nums ${CAPTION} font-bold`} style={{ color: etaLeft < -1 ? "var(--warn)" : "var(--text)" }} data-testid="desk-eta">
          {/* each new minute rises into place */}
          <span key={etaText} className="block" style={{ animation: LINE_IN }}>
            {etaText}
          </span>
        </span>
      ) : null}
    </button>
  );
}
