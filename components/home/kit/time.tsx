"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { dueFigure } from "@/lib/desk/cards";
import { barTiming, clockOf, FINAL_MS, nextTickMs, spanShort } from "@/lib/home/countdown";
import type { Tone } from "@/lib/tasks/tone";

import { HomeIcon, type HomeIconName } from "./icons";
import styles from "./kit.module.css";
import { CardHead, ToneCard } from "./parts";

/**
 * Figures with their units — «3 ч 59 мин», «1 д 3 ч»: the numbers at the size of the line, every unit
 * under half of it. The number is what is read, the unit says what it is of (the hand of the
 * computer's deadline figure, D-240).
 */
function Figures({ text }: { text: string }) {
  return (
    <>
      {text.split(/([а-яё]+)/).map((part, index) =>
        /^[а-яё]+$/.test(part) ? (
          <span key={index} className={styles.clockUnit}>
            {part}
          </span>
        ) : (
          <span key={index}>{part.trim()}</span>
        ),
      )}
    </>
  );
}

/**
 * The time to a deadline in large figures, every number with its unit (D-264): «3 ч 59 мин» inside
 * a day, «42 мин» in the last hour, «9 мин 55 с» in the last ten minutes, «40 с» in the last minute,
 * «1 д 3 ч» further out; past the deadline the minutes gone count up (`clockOf`). The one part of
 * the dashboard that redraws by itself — and it is this small component alone: its clock is its own,
 * the screen's minute clock never hears of it. It sleeps exactly till its figures change, so the
 * turn to «просрочено» lands on the deadline.
 * `size` — the height of the figures on a phone 393 px wide and wider; a narrower one gets them
 * smaller by its width, and the longest say («23 ч 59 мин») is set a step smaller on any.
 *
 * `heats` — the figures warm through the last hour with the bar under them (the leading figure of
 * a card): they stand amber from the hour's first minute, a red copy lies over them and its opacity
 * runs from nothing to full across the hour — amber, orange, red, saturated all the way; two layers
 * blended by the compositor, no colour animated.
 * `late` — the face of the card these figures stand on, when the card knows it: a card that turns
 * over at its deadline shows «просрочено» a moment after the deadline itself (`useTurn`), and its
 * figures cross to the other side of nought with it, not by their own timer.
 * `stopped` — the order was handed in: the figures stand where they were, nothing ticks or warms on.
 */
export function Countdown({
  deadlineIso,
  size = 64,
  heats = false,
  late,
  stopped = false,
  className = "",
}: {
  deadlineIso: string;
  size?: number;
  heats?: boolean;
  late?: boolean;
  stopped?: boolean;
  className?: string;
}) {
  // a new deadline is a new last hour: its timers and the start of the red layer are read at the mount
  return <CountdownRun key={deadlineIso} deadlineIso={deadlineIso} size={size} heats={heats} late={late} stopped={stopped} className={className} />;
}

function CountdownRun({ deadlineIso, size, heats, late, stopped, className }: { deadlineIso: string; size: number; heats: boolean; late: boolean | undefined; stopped: boolean; className: string }) {
  const due = new Date(deadlineIso).getTime();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [leftAtMount] = useState(() => due - Date.now());
  const { heat } = useLastHour(heats ? leftAtMount : 0);
  const left = due - nowMs;
  // the side of nought the card's face is on, while the two differ for the moment of its turn
  const clock = clockOf(late === undefined ? left : late ? Math.min(left, -1) : Math.max(left, 1));
  useEffect(() => {
    // handed in: the figures stand at the moment of it
    if (stopped) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      const now = Date.now();
      setNowMs(now);
      timer = setTimeout(wake, nextTickMs(due - now));
    };
    timer = setTimeout(wake, nextTickMs(due - Date.now()));
    return () => clearTimeout(timer);
  }, [due, stopped]);
  // two two-digit numbers («12 ч 30 мин») are the longest say: set a step smaller, they leave the deadline its room beside them
  const px = /\d\d\D+\d\d/.test(clock.big) ? size * 0.875 : size;
  const warm = heat !== null && !clock.late;
  const figures = (
    <>
      <Figures text={clock.big} />
      {clock.seconds ? (
        // the seconds of the last ten minutes: smaller than the minutes — the one thing on the card that runs
        <span className={styles.seconds}>
          {clock.seconds}
          <span className={styles.clockUnit}>с</span>
        </span>
      ) : null}
    </>
  );
  return (
    // one cell for the figures and their red copy: the two lie glyph over glyph
    <span
      className={`${styles.clock} inline-grid whitespace-nowrap ${className}`}
      style={{ fontSize: `min(${px.toFixed(1)}px, ${(px / 3.93).toFixed(2)}vw)` }}
      data-warm={warm ? "" : undefined}
      data-stopped={stopped ? "" : undefined}
    >
      <span className="col-start-1 row-start-1 inline-flex items-baseline" data-testid="home-countdown" data-late={clock.late ? "" : undefined} data-final={clock.final ? "" : undefined}>
        {figures}
      </span>
      {warm ? (
        <span className={`${styles.clockHeat} col-start-1 row-start-1 inline-flex items-baseline`} style={{ "--heat-delay": `${-heat.sinceMs}ms` } as CSSProperties} aria-hidden data-testid="home-countdown-heat">
          {figures}
        </span>
      ) : null}
    </span>
  );
}

/** The longest sleep a browser's timer takes: past it the bar is re-mounted long before its deadline anyway. */
const MAX_TIMER_MS = 2_147_483_647;
/** How many times its place the bar may start over: the pour from full, for a bar with almost nothing left. */
const POUR_MAX = 60;
/** The last hour of a deadline: what says the time warms from its colour to red through it. */
const HEAT_MS = 3_600_000;
/** The marks inside the last hour where the bar's pulse begins and quickens: the last ten minutes (the seconds come in there too), the last minute. */
const PACE_MARKS_MS = [FINAL_MS, 60_000];

/** How the bar beats with this much time left: 0 — it does not (the hour only warms), 1 — the last ten minutes, 2 — the last minute. */
const paceOf = (leftMs: number) => PACE_MARKS_MS.filter((mark) => leftMs <= mark).length;
/**
 * The turn of a card at its deadline is two moves: it falls back till it stands edge-on (`TURN_OUT_MS`),
 * and drops back with its other face (`TURN_IN_MS`). The face changes between the two, in the very
 * commit that starts the second — so the old face is never seen coming back, however late the commit is.
 */
const TURN_OUT_MS = 170;
const TURN_IN_MS = 430;

/**
 * The last hour of one deadline, for what heats with it. `leftMs` — the time left when the caller
 * mounted (read once; a new deadline is a new mount). `heat` — null outside the hour and past the
 * deadline; inside: how long ago the hour began when the red layer was first drawn (its animation
 * starts that far in — a later render must not start its run over) and how fast the bar beats.
 * `late` — the deadline has passed; it is said `TURN_OUT_MS` after the deadline itself: a card that
 * turns over at its deadline shows its other face then (`useTurn`), and what heats changes with it
 * (a card that knows its face says it itself — `late` of `TimeBar` and `Countdown`).
 * The hour, the marks inside it and the deadline come by timers of their own — four at most.
 */
function useLastHour(leftMs: number): { heat: { sinceMs: number; pace: number } | null; late: boolean } {
  const [late, setLate] = useState(leftMs <= 0);
  const [heat, setHeat] = useState<{ sinceMs: number; pace: number } | null>(() => (leftMs > 0 && leftMs <= HEAT_MS ? { sinceMs: HEAT_MS - leftMs, pace: paceOf(leftMs) } : null));
  useEffect(() => {
    if (leftMs <= 0 || leftMs > MAX_TIMER_MS) return;
    const due = Date.now() + leftMs;
    const timers = [setTimeout(() => setLate(true), leftMs + TURN_OUT_MS)];
    for (const mark of [HEAT_MS, ...PACE_MARKS_MS]) {
      if (leftMs <= mark) continue;
      timers.push(
        setTimeout(() => {
          const left = Math.max(0, due - Date.now());
          setHeat((was) => ({ sinceMs: was?.sinceMs ?? Math.max(0, HEAT_MS - left), pace: paceOf(Math.min(left, mark)) }));
        }, leftMs - mark),
      );
    }
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, [leftMs]);
  return { heat: late ? null : heat, late };
}

/**
 * The bar of time left, from handing an order out to its deadline (D-264): full when the order is
 * handed out, nothing at the deadline. It is tied to its right end — the deadline — and the other
 * end comes towards it. Mounting, it pours from full down to where the clock is; from there it goes
 * on with the clock by itself — one CSS animation as long as the whole way, started as long ago as
 * the order was handed out, drawn by the compositor (no script ticks, nothing redraws).
 *
 * The last hour is alive, and calm till its end: the time gone — the bar's track — fills with red,
 * a layer whose opacity runs from nothing to full across the hour (no colour is animated), while the
 * time left stays the bright end the red closes on; so the bar never reads as an empty tube, and at
 * the deadline it is the same red, full and hatched, with the hatch drifting. Only the last ten
 * minutes beat like a pulse — with the seconds of the figures — and quicker in the last minute.
 * `late` — the face of the card the bar stands on, when the card knows it (see `Countdown`).
 * `stopped` — the order was handed in: the bar stands where it was. `i` — its place in the screen's entrance cascade.
 */
export function TimeBar({
  startIso,
  deadlineIso,
  tone,
  height = 12,
  i = 0,
  late,
  stopped = false,
  className = "",
}: {
  startIso: string;
  deadlineIso: string;
  tone: Tone;
  height?: number;
  i?: number;
  late?: boolean;
  stopped?: boolean;
  className?: string;
}) {
  // a new deadline is a new way: the run starts over from its own start
  return <BarRun key={`${startIso}|${deadlineIso}`} startIso={startIso} deadlineIso={deadlineIso} tone={tone} height={height} i={i} late={late} stopped={stopped} className={className} />;
}

function BarRun({ startIso, deadlineIso, tone, height, i, late: face, stopped, className }: { startIso: string; deadlineIso: string; tone: Tone; height: number; i: number; late: boolean | undefined; stopped: boolean; className: string }) {
  // read once per way: the animation carries the clock from here on
  const [timing] = useState(() => barTiming(startIso, deadlineIso, new Date()));
  const leftMs = timing ? timing.totalMs - timing.elapsedMs : 0;
  const hour = useLastHour(leftMs);
  // a card that turns at its deadline says which face is up; a bar on its own goes by its own clock
  const late = face ?? hour.late;
  const heat = late ? null : hour.heat;
  const heatStyle = heat ? ({ "--heat-delay": `${-heat.sinceMs}ms` } as CSSProperties) : undefined;
  return (
    <span
      className={`${styles.tone} ${styles.bar} block ${className}`}
      data-tone={tone}
      data-hot={heat && heat.pace > 0 && !stopped ? heat.pace : undefined}
      data-stopped={stopped ? "" : undefined}
      style={{ height }}
      aria-hidden
      data-testid="home-timebar"
    >
      {!timing ? null : late || leftMs <= 0 ? (
        <span className={styles.barFill} data-late="">
          <span className={styles.barHatch} />
        </span>
      ) : (
        <>
          {/* the time gone warms to red through the hour: by the last minutes the time left is a sliver, and the bar is not an empty tube */}
          {heat ? <span className={styles.barHeatTrack} style={heatStyle} data-testid="home-timebar-heat" /> : null}
          <span className={styles.barPour} style={{ "--i": i, "--bar-from": Math.min(timing.totalMs / leftMs, POUR_MAX) } as CSSProperties}>
            <span className={styles.barFill} data-ember={heat ? "" : undefined} style={{ "--bar-total": `${timing.totalMs}ms`, "--bar-delay": `${-timing.elapsedMs}ms` } as CSSProperties} />
          </span>
        </>
      )}
    </span>
  );
}

/** The clock stepped over the deadline this long ago at most: the card was seen turning late, not found late. */
const TURN_WINDOW_MS = 2_000;

/**
 * The turn of a card at its deadline (D-264): in the second the countdown comes to nought the card
 * turns over like a flap of a departure board and its other face is «Просрочено». The screen's clock
 * steps over the deadline (`useHomeNow` wakes there) — the card falls back with its old face till
 * it stands edge-on (`out`), and there, in one commit, gets its other face and the move back
 * (`in`): `now` is the clock to draw the face with (a moment before the deadline while the old face
 * stands), `turning` — the move that plays (`.turn[data-turn]`), null in rest. The second move starts
 * with the commit that brings the new face, so a busy thread only holds the card edge-on a little
 * longer — the old face never comes back, and where the card stood a red plate shows through meanwhile,
 * not a hole. Only a deadline that passes under the eyes turns the card: one found late, or moved
 * into the past from the other side, changes as any news does. About 0,6 s, `transform` only; the
 * card is the same height on both faces.
 */
export function useTurn(now: Date, deadlineIso: string | null, enabled = true): { now: Date; turning: Turning | null } {
  const due = deadlineIso ? new Date(deadlineIso).getTime() : null;
  const past = due !== null && due <= now.getTime();
  const [seen, setSeen] = useState({ past, due });
  const [turn, setTurn] = useState<{ n: number; due: number; phase: Turning } | null>(null);
  const [count, setCount] = useState(0);
  if (seen.past !== past || seen.due !== due) {
    if (enabled && due !== null && seen.due === due && past && now.getTime() - due < TURN_WINDOW_MS) {
      setCount(count + 1);
      setTurn({ n: count + 1, due, phase: "out" });
    }
    setSeen({ past, due });
  }
  const playing = turn?.n ?? 0;
  const phase = turn?.phase ?? null;
  useEffect(() => {
    if (playing === 0 || phase === null) return;
    // each move is timed from the commit that started it
    const timer =
      phase === "out"
        ? setTimeout(() => setTurn((was) => (was && was.n === playing ? { ...was, phase: "in" } : was)), TURN_OUT_MS)
        : setTimeout(() => setTurn((was) => (was && was.n === playing ? null : was)), TURN_IN_MS);
    return () => clearTimeout(timer);
  }, [playing, phase]);
  const holding = turn !== null && turn.phase === "out" && turn.due === due;
  return { now: holding ? new Date(turn.due - 1) : now, turning: phase };
}

/** The two moves of a card's turn at its deadline: falling back edge-on with the old face, dropping back with the new. */
export type Turning = "out" | "in";

/** The class and the attribute of a card that turns at its deadline — for the box `useTurn` is asked for (the card is its child). */
export function turnAttrs(turning: Turning | null): { className: string; "data-turn": Turning | undefined } {
  return { className: styles.turn, "data-turn": turning ?? undefined };
}

/**
 * A deadline as a figure, the hand of the computer's cards (D-240): the hour large and its day small
 * over it — «сегодня» over «19:00»; a date past the week large with its hour over it. `tone` — the
 * colour of how close it is; grey — the figure is plain text.
 */
function DueFigure({ caption, tone, loud, deadlineIso, late }: { caption: string; tone: Tone; loud: boolean; /** with it the hour warms to red through the last hour, in step with the figures beside it */ deadlineIso?: string; late?: boolean }) {
  const due = dueFigure(caption);
  const hour = <span className="col-start-1 row-start-1">{due ? due.figure : caption}</span>;
  return (
    <span className="flex shrink-0 flex-col items-end" data-testid="home-time-due">
      {due ? <span className="nums text-[12px] font-medium leading-4 text-muted">{due.word}</span> : null}
      <span className={`${styles.tone} ${loud ? styles.toneText : "text-text"} nums inline-grid font-display text-[22px] font-bold leading-[26px] tracking-[-0.02em]`} data-tone={tone}>
        {hour}
        {deadlineIso && !late ? <DueHeat key={deadlineIso} deadlineIso={deadlineIso}>{hour}</DueHeat> : null}
      </span>
    </span>
  );
}

/** The red copy over the deadline's hour: through the last hour it comes through, as over the figures of the countdown. */
function DueHeat({ deadlineIso, children }: { deadlineIso: string; children: ReactNode }) {
  const [leftAtMount] = useState(() => new Date(deadlineIso).getTime() - Date.now());
  const { heat } = useLastHour(leftAtMount);
  if (!heat) return null;
  return (
    <span className={`${styles.clockHeat} col-start-1 row-start-1 grid`} style={{ "--heat-delay": `${-heat.sinceMs}ms` } as CSSProperties} aria-hidden>
      {children}
    </span>
  );
}

/**
 * A deadline on one line, for a card of a list — the computer's «сегодня до 18:00» (D-240, D-251):
 * the day small, the hour large; a date past the week large with «до 18:00» after it. Past the
 * deadline — how late, the same way: «просрочено на» small, «1 ч 35 мин» large. In the colour of how
 * close the deadline is (`tone`; grey — plain text).
 */
export function DueLine({ deadline, now, caption, tone, late = false, testId = "home-due-line" }: { deadline: Date; now: Date; /** the deadline as people say it: «сегодня 18:00» */ caption: string; tone: Tone; late?: boolean; testId?: string }) {
  const due = late ? null : dueFigure(caption);
  const day = due && /^\d{1,2}:\d{2}$/.test(due.figure);
  const small = "nums text-[13px] font-medium leading-[18px] text-muted";
  const large = `${styles.tone} ${tone === "muted" ? "text-text" : styles.toneText} ${styles.dueFigure} nums font-display text-[22px] font-bold leading-[26px] tracking-[-0.02em]`;
  return (
    <span className="inline-flex shrink-0 items-baseline gap-1.5 whitespace-nowrap" data-testid={testId}>
      {late ? (
        <>
          <span className={small}>просрочено на</span>
          <span className={large} data-tone={tone}>
            <Figures text={spanShort(deadline.getTime() - now.getTime())} />
          </span>
        </>
      ) : !due ? (
        <span className={small}>срок {caption}</span>
      ) : day ? (
        <>
          <span className={small}>{due.word} до</span>
          <span className={large} data-tone={tone}>
            {due.figure}
          </span>
        </>
      ) : (
        <>
          <span className={large} data-tone={tone}>
            {due.figure}
          </span>
          <span className={small}>до {due.word}</span>
        </>
      )}
    </span>
  );
}

/**
 * A deadline as the dashboard draws it (D-264) — on the deadline card and on the main deed alike.
 * One figure leads the card: the time left, counted down in the largest figures of the screen. At
 * the right edge, in the height of those figures, what they are read with: the small word of what
 * they count («до срока», «просрочено») and under it the deadline itself the way the computer's
 * cards say it — the day over the hour. The figure stands on the bar of that time, which shortens
 * towards the deadline. The block is as tall as its figure and its bar: the main key of the card
 * stays on the first screen under it. `late` — the deadline has passed: the figures count up in the
 * deadline's colour and the word says so. `loud` — the deadline is close or gone: the hour wears the
 * tone. When the order was handed out and the way to more time stand in the card's last line — `TimeFoot`.
 */
export function TimeLeft({
  deadlineIso,
  startIso,
  tone,
  dueCaption,
  late = false,
  loud = false,
  size = 64,
  barHeight = 14,
  i = 0,
  stopped = false,
  className = "",
  testId,
}: {
  deadlineIso: string;
  /** where the bar starts: when the order was handed out */
  startIso: string;
  tone: Tone;
  /** the deadline as people say it: «сегодня 18:00» */
  dueCaption: string;
  late?: boolean;
  loud?: boolean;
  /** the height of the figures */
  size?: number;
  barHeight?: number;
  i?: number;
  /** the order was handed in: the figures and the bar stand where they were */
  stopped?: boolean;
  className?: string;
  testId?: string;
}) {
  return (
    // the clock wears the deadline's own colour, which is not always its card's (`DeadlineCard timeTone`)
    <div className={`${styles.tone} ${className}`} data-tone={tone} data-testid={testId}>
      {/* the row is as tall as the largest figures whatever stands in it: «12 ч 30 мин» is set a little smaller */}
      <div className="flex items-end justify-between gap-2" style={{ minHeight: size }}>
        <Countdown deadlineIso={deadlineIso} size={size} heats late={late} stopped={stopped} className={late ? styles.toneText : ""} />
        <span className="flex shrink-0 flex-col items-end">
          <span className={`${late ? styles.toneText : "text-muted"} mb-0.5 text-[13px] font-medium leading-4`} data-testid="home-time-words">
            {late ? "просрочено" : "до срока"}
          </span>
          <DueFigure caption={dueCaption} tone={tone} loud={loud} deadlineIso={stopped ? undefined : deadlineIso} late={late} />
        </span>
      </div>
      <TimeBar startIso={startIso} deadlineIso={deadlineIso} tone={tone} height={barHeight} i={i} late={late} stopped={stopped} className="mt-2" />
    </div>
  );
}

/**
 * The last line of a card with a deadline: when the order was handed out and, at its right end,
 * `door` — the quiet way to more time (D-187). It stands under the card's keys and keeps its room
 * without the door, so a card is as tall before «Принял» as after and nothing is left empty for it.
 */
export function TimeFoot({ startCaption, door, className = "" }: { /** «выдана вчера 14:00» */ startCaption?: string | null; /** «Нужно больше времени» */ door?: ReactNode; className?: string }) {
  return (
    <div className={`nums flex min-h-[24px] items-center justify-between gap-2 text-[12px] leading-4 text-muted ${className}`} data-testid="home-time-ends">
      <span className="min-w-0 truncate">{startCaption}</span>
      {door}
    </div>
  );
}

/**
 * The deadline card (D-264): a deadline counted down in large figures over the bar of the time
 * left, in the colour of its state. The head and the figures lead to `href` (the order itself);
 * `action` stands under the bar (the order's keys), and under it the card's last line: when the order
 * was handed out and `door` at its right end («Нужно больше времени»). `flashKey` — the deadline moved: one flash.
 */
export function DeadlineCard({
  tone,
  timeTone = tone,
  icon,
  label,
  meta,
  kicker,
  title,
  href,
  deadlineIso,
  startIso,
  dueCaption,
  startCaption,
  loud = false,
  late = false,
  door,
  action,
  flashKey = 0,
  i = 0,
  stopped = false,
  testId = "home-deadline",
}: {
  tone: Tone;
  /** the colour of the clock and its bar when it is not the card's own: the deadline of an order that still wears its stage (a new one, a return) */
  timeTone?: Tone;
  icon: HomeIconName;
  /** the state in words, the word of the card's colour: «Срок близко», «Просрочено», «Ожидает принятия» */
  label: string;
  /** who it is from, quietly beside the state: «от Тимура» */
  meta?: string | null;
  /** a line over the state — why this card stands apart, when the state does not say it («Ближайший срок») */
  kicker?: ReactNode;
  /** whose deadline: the order's title */
  title: string;
  href?: string;
  deadlineIso: string;
  /** where the bar starts: when the order was handed out */
  startIso: string;
  /** the deadline as people say it: «сегодня 18:00» */
  dueCaption: string;
  /** in the card's last line: «выдана вчера 14:00» */
  startCaption?: string | null;
  /** the deadline is close or gone: the card calls */
  loud?: boolean;
  /** the deadline has passed: the words over the figures say so */
  late?: boolean;
  /** the quiet way to more time, at the right end of the card's last line */
  door?: ReactNode;
  action?: ReactNode;
  flashKey?: number;
  i?: number;
  /** the order was handed in: the clock stands */
  stopped?: boolean;
  testId?: string;
}) {
  const head = (
    <CardHead
      icon={icon}
      tone={tone}
      label={label}
      meta={meta}
      kicker={kicker}
      labelTestId="home-deadline-stage"
      ping={loud}
      title={
        <span className="mt-0.5 flex items-start gap-1 font-display text-[17px] font-bold leading-[22px] tracking-[-0.015em] text-text">
          <span className="line-clamp-2 min-w-0">{title}</span>
          {href ? (
            <span className="mt-[3px] shrink-0 text-muted">
              <HomeIcon name="arrow" size={16} />
            </span>
          ) : null}
        </span>
      }
    />
  );
  const clock = <TimeLeft deadlineIso={deadlineIso} startIso={startIso} tone={timeTone} dueCaption={dueCaption} late={late} loud={loud} i={i} stopped={stopped} className="mt-3.5" />;
  return (
    <ToneCard tone={tone} weight={loud ? "loud" : "normal"} flashKey={flashKey} className="p-4" testId={testId}>
      {href ? (
        <Link href={href} prefetch={false} className="relative block transition-transform duration-[120ms] ease-out active:scale-[0.985]">
          {head}
          {clock}
          <HapticSwitch />
        </Link>
      ) : (
        <>
          {head}
          {clock}
        </>
      )}
      {/* what the card is pressed for stands under the bar: the order's own keys */}
      {action}
      <TimeFoot startCaption={startCaption} door={door} className="mt-2" />
    </ToneCard>
  );
}
