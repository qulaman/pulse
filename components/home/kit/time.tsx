"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { barTiming, clockOf, nextTickMs } from "@/lib/home/countdown";
import type { Tone } from "@/lib/tasks/tone";

import { HomeIcon, type HomeIconName } from "./icons";
import styles from "./kit.module.css";
import { CardHead, ToneCard } from "./parts";

/**
 * The time to a deadline in large figures, every number with its unit (D-264): «3 ч 59 мин» inside
 * a day, «9 мин 55 с» in the last hour, «40 с» in the last minute, «1 д 3 ч» further out; past the
 * deadline the same figures count up. The one part of the dashboard that redraws by the second — and
 * it is this small component alone: its clock is its own, the screen's minute clock never hears of
 * it. It sleeps exactly till its figures change, so the turn to «просрочено» lands on the deadline.
 */
export function Countdown({ deadlineIso, size = 60, className = "" }: { deadlineIso: string; size?: number; className?: string }) {
  const due = new Date(deadlineIso).getTime();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const clock = clockOf(due - nowMs);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      const now = Date.now();
      setNowMs(now);
      timer = setTimeout(wake, nextTickMs(due - now));
    };
    timer = setTimeout(wake, nextTickMs(due - Date.now()));
    return () => clearTimeout(timer);
  }, [due]);
  // the figures large, the units half their size: the number is what is read, the unit says what it is of
  const unit = { fontSize: Math.round(size * 0.46), marginLeft: Math.round(size * 0.05), marginRight: Math.round(size * 0.14), letterSpacing: 0 };
  return (
    <span className={`${styles.clock} inline-flex items-baseline whitespace-nowrap ${className}`} style={{ fontSize: size }} data-testid="home-countdown" data-late={clock.late ? "" : undefined}>
      {clock.big.split(/([а-яё]+)/).map((part, index) =>
        /^[а-яё]+$/.test(part) ? (
          <span key={index} style={unit}>
            {part}
          </span>
        ) : (
          <span key={index}>{part.trim()}</span>
        ),
      )}
      {clock.seconds ? (
        // the seconds of the last hour: smaller and quieter than the minutes, and beating
        <span className={styles.seconds} style={{ fontSize: Math.round(size * 0.52), color: "var(--text-muted)" }}>
          {clock.seconds}
          <span style={{ ...unit, fontSize: Math.round(size * 0.36), marginRight: 0 }}>с</span>
        </span>
      ) : null}
    </span>
  );
}

/** The longest sleep a browser's timer takes: past it the bar is re-mounted long before its deadline anyway. */
const MAX_TIMER_MS = 2_147_483_647;
/** How many times its place the bar may start over: the pour from full, for a bar with almost nothing left. */
const POUR_MAX = 60;

/**
 * The bar of time left, from handing an order out to its deadline (D-264): full when the order is
 * handed out, nothing at the deadline. It is tied to its right end — the deadline — and the other
 * end comes towards it. Mounting, it pours from full down to where the clock is; from there it goes
 * on with the clock by itself — one CSS animation as long as the whole way, started as long ago as
 * the order was handed out, drawn by the compositor (no script ticks, nothing redraws). At the
 * deadline it turns full and hatched, and the hatch drifts. `i` — its place in the screen's entrance cascade.
 */
export function TimeBar({
  startIso,
  deadlineIso,
  tone,
  height = 12,
  i = 0,
  className = "",
}: {
  startIso: string;
  deadlineIso: string;
  tone: Tone;
  height?: number;
  i?: number;
  className?: string;
}) {
  return (
    <span className={`${styles.tone} ${styles.bar} block ${className}`} data-tone={tone} style={{ height }} aria-hidden data-testid="home-timebar">
      {/* a new deadline is a new way: the run starts over from its own start */}
      <BarRun key={`${startIso}|${deadlineIso}`} startIso={startIso} deadlineIso={deadlineIso} i={i} />
    </span>
  );
}

function BarRun({ startIso, deadlineIso, i }: { startIso: string; deadlineIso: string; i: number }) {
  // read once per way: the animation carries the clock from here on
  const [timing] = useState(() => barTiming(startIso, deadlineIso, new Date()));
  const leftMs = timing ? timing.totalMs - timing.elapsedMs : 0;
  const [late, setLate] = useState(leftMs <= 0);
  // the deadline comes while the bar is on the screen: it turns over at that moment
  useEffect(() => {
    if (!timing || late || leftMs > MAX_TIMER_MS) return;
    const timer = setTimeout(() => setLate(true), leftMs);
    return () => clearTimeout(timer);
  }, [timing, late, leftMs]);
  if (!timing) return null;
  if (late) {
    return (
      <span className={styles.barFill} data-late="">
        <span className={styles.barHatch} />
      </span>
    );
  }
  const run = { "--bar-total": `${timing.totalMs}ms`, "--bar-delay": `${-timing.elapsedMs}ms` } as CSSProperties;
  return (
    <span className={styles.barPour} style={{ "--i": i, "--bar-from": Math.min(timing.totalMs / leftMs, POUR_MAX) } as CSSProperties}>
      <span className={styles.barFill} style={run} />
    </span>
  );
}

/**
 * A deadline as the dashboard draws it (D-264) — on the deadline card and on the main deed alike:
 * the time left in large figures with the words of what they count beside them, under them the bar
 * of that time shortening towards the deadline, and under the bar its two ends named — when the
 * order was handed out on the left, the deadline on the right. `late` — the deadline has passed:
 * the figures count up and the words say so. `loud` — the deadline is close or gone: it wears the tone.
 */
export function TimeLeft({
  deadlineIso,
  startIso,
  tone,
  dueCaption,
  startCaption,
  late = false,
  loud = false,
  size = 60,
  barHeight = 14,
  i = 0,
  className = "",
  testId,
}: {
  deadlineIso: string;
  /** where the bar starts: when the order was handed out */
  startIso: string;
  tone: Tone;
  /** the deadline as people say it: «сегодня 18:00» */
  dueCaption: string;
  /** under the bar's left end: «выдана вчера 14:00» */
  startCaption?: string | null;
  late?: boolean;
  loud?: boolean;
  /** the height of the figures */
  size?: number;
  barHeight?: number;
  i?: number;
  className?: string;
  testId?: string;
}) {
  return (
    <div className={className} data-testid={testId}>
      <div className="flex items-baseline justify-between gap-3">
        <Countdown deadlineIso={deadlineIso} size={size} />
        <span className={`${styles.tone} ${late ? styles.toneText : "text-muted"} shrink-0 text-[13px] font-medium leading-4`} data-tone={tone} data-testid="home-time-words">
          {late ? "просрочено" : "до срока"}
        </span>
      </div>
      <TimeBar startIso={startIso} deadlineIso={deadlineIso} tone={tone} height={barHeight} i={i} className="mt-2.5" />
      <p className="nums mt-1.5 flex items-baseline justify-between gap-3 text-[12px] leading-4 text-muted" data-testid="home-time-ends">
        <span className="min-w-0 truncate">{startCaption}</span>
        <span className={`${styles.tone} ${loud ? styles.toneText : "text-text/85"} shrink-0 font-semibold`} data-tone={tone}>
          срок {dueCaption}
        </span>
      </p>
    </div>
  );
}

/**
 * The deadline card (D-264): a deadline counted down in large figures over the bar of the time
 * left, in the colour of its state. The head and the figures lead to `href` (the order itself);
 * `action` stands under the bar (the order's keys, «Нужно больше времени»). `flashKey` — the deadline moved: one flash.
 */
export function DeadlineCard({
  tone,
  icon,
  label,
  title,
  href,
  deadlineIso,
  startIso,
  dueCaption,
  startCaption,
  loud = false,
  late = false,
  action,
  flashKey = 0,
  i = 0,
  testId = "home-deadline",
}: {
  tone: Tone;
  icon: HomeIconName;
  /** the state in words: «Срок близко», «Просрочено», «Ближайший срок» */
  label: string;
  /** whose deadline: the order's title */
  title: string;
  href?: string;
  deadlineIso: string;
  /** where the bar starts: when the order was handed out */
  startIso: string;
  /** the deadline as people say it: «сегодня 18:00» */
  dueCaption: string;
  /** under the bar's left end: «выдана вчера 14:00» */
  startCaption?: string | null;
  /** the deadline is close or gone: the card calls */
  loud?: boolean;
  /** the deadline has passed: the words beside the figures say so */
  late?: boolean;
  action?: ReactNode;
  flashKey?: number;
  i?: number;
  testId?: string;
}) {
  const head = (
    <CardHead
      icon={icon}
      tone={tone}
      label={label}
      ping={loud}
      title={
        <span className="mt-0.5 flex items-center gap-1 font-display text-[17px] font-bold leading-[22px] tracking-[-0.015em] text-text">
          <span className="truncate">{title}</span>
          {href ? (
            <span className="shrink-0 text-muted">
              <HomeIcon name="arrow" size={16} />
            </span>
          ) : null}
        </span>
      }
    />
  );
  const clock = <TimeLeft deadlineIso={deadlineIso} startIso={startIso} tone={tone} dueCaption={dueCaption} startCaption={startCaption} late={late} loud={loud} size={60} i={i} className="mt-3" />;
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
      {/* what the card is pressed for stands under the bar: the order's own keys, the way to more time */}
      {action}
    </ToneCard>
  );
}
