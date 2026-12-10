"use client";

import { motion } from "motion/react";

import { stepTime } from "@/components/tasks/list/TaskList";
import { handoffTime, type HandoffAnchor, type HandoffStep } from "@/lib/tasks/handoffs";
import { isWorking } from "@/lib/tasks/lifecycle";
import { timeLeft, type Step } from "@/lib/tasks/overview";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { TONE_VAR, type Tone } from "@/lib/tasks/tone";

import styles from "./TaskPath.module.css";

/**
 * Passed stages are green — done is the one thing green says; the stage the task stands at is
 * plain text-white — it is not done yet, and never the brand colour, which a client may have green
 * (D-194); amber and red say the stage needs someone, orange — that the work is back for rework.
 */
const COLOR: Record<Step["state"], string> = {
  done: "var(--state-done)",
  current: "var(--text)",
  todo: "var(--border)",
  warn: "var(--warn)",
  redo: "var(--redo)",
  bad: "var(--danger)",
};

const EASE = [0.2, 0, 0, 1] as const;
/** The path draws itself station by station when the screen opens — a breath, never a wait. */
const STAGGER = 0.09;

/** The ring round the station the task waits at: how much of the time to the deadline is gone. */
export type PathClock = { used: number; color: string };

/** How much of the time to the deadline is gone — the ring of the station the work waits at. */
export function pathClockOf(task: TaskWithPeople, now: Date): PathClock | null {
  if (!task.deadline || !isWorking(task.status)) return null;
  const left = timeLeft(task, now);
  return left.used === null ? null : { used: left.used, color: TONE_VAR[left.tone] };
}

const RING = 26;
const RING_STROKE = 2.5;
const RING_R = (RING - RING_STROKE) / 2;

/**
 * The life of the task on its own screen and on the open cards of the lists (D-187): the four
 * stations of `stepsOf` as a line that draws itself, the stations passed pop in with a tick, the
 * one the task waits at breathes — and,
 * when there is a deadline, wears a ring that fills as its time runs out (amber in the last day,
 * full and red once it is behind). That ring is the «сколько осталось» the screen used to say in a
 * line of its own under the buttons; the date itself is the capsule's, or the card head's. A station that changes its
 * state while the screen is open plays its entrance again. Transform and opacity only, but the
 * ring's arc (one small path).
 *
 * A task passed down has a fifth station, «Делегирована» (`delegatedPath`): five names do not fit
 * five equal columns of a phone, so each station then takes room by the length of its name. While
 * the task waits there it wears the colour of the stage (`relay` — `relayTone` of the reader, D-269).
 */
export function TaskPath({
  steps,
  now,
  clock,
  branch = NO_BRANCH,
  relay = null,
}: {
  steps: readonly Step[];
  now: Date;
  clock: PathClock | null;
  branch?: readonly HandoffStep[];
  relay?: Tone | null;
}) {
  const five = steps.length > 4;
  const weights = weightsOf(steps);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  // the middle of each station, as a share of the path's width: the branches hang from there
  const middles = new Map(steps.map((step, index) => [step.key, (weights.slice(0, index).reduce((sum, weight) => sum + weight, 0) + weights[index]! / 2) / total] as const));
  return (
    <>
    <ol className="@container grid" style={{ gridTemplateColumns: weights.map((weight) => `minmax(0, ${weight}fr)`).join(" ") }} data-testid="task-steps" data-stations={steps.length}>
      {steps.map((step, index) => {
        const next = steps[index + 1];
        const reached = step.state !== "todo";
        const waiting = step.state === "current" || step.state === "warn" || step.state === "redo" || step.state === "bad";
        const color = relay && waiting && step.key === "delegated" ? TONE_VAR[relay] : COLOR[step.state];
        // the line runs lit only between two stations the task has passed
        const joined = Boolean(next) && step.state === "done" && next!.state !== "todo";
        const delay = index * STAGGER;
        return (
          <li
            key={step.key}
            className="relative flex min-w-0 flex-col items-center text-center"
            data-step={step.key}
            data-state={step.state}
            data-tone={relay && waiting && step.key === "delegated" ? relay : undefined}
          >
            {next ? (
              // from this station's middle to the next one's: half of each column
              <span
                aria-hidden
                className="absolute left-1/2 top-[12px] h-[2px] overflow-hidden rounded-full bg-[var(--border)] opacity-80"
                style={{ width: `${((weights[index]! + weights[index + 1]!) / (2 * weights[index]!)) * 100}%` }}
              >
                {joined ? (
                  <motion.span
                    key={`${step.key}:${next.state}`}
                    className="block h-full w-full origin-left rounded-full"
                    style={{ background: COLOR.done }}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.34, ease: EASE, delay: delay + 0.12 }}
                  />
                ) : null}
              </span>
            ) : null}

            <span aria-hidden className="relative flex h-[26px] w-[26px] items-center justify-center">
              {waiting ? (
                <>
                  {/* the breath of the station the task waits at: CSS on the compositor, never a JS
                      loop for as long as the screen is open (TaskPath.module.css) */}
                  <span
                    className={`absolute inset-[5px] rounded-full ${styles.breath}`}
                    style={{ background: color, animationDelay: `${(delay + 0.5).toFixed(2)}s` }}
                    data-testid="task-breath"
                  />
                  {clock ? <Ring clock={clock} delay={delay} /> : null}
                </>
              ) : null}
              <motion.span
                key={`${step.key}:${step.state}`}
                className="relative flex h-[14px] w-[14px] items-center justify-center rounded-full"
                style={{
                  background: reached && !waiting ? color : "var(--surface)",
                  border: `2px solid ${reached ? color : "var(--border)"}`,
                }}
                initial={reached ? { scale: 0.4, opacity: 0 } : false}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 520, damping: 22, delay }}
              >
                {step.state === "done" ? (
                  <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="var(--bg)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                ) : waiting ? (
                  <span className="h-[5px] w-[5px] rounded-full" style={{ background: color }} />
                ) : null}
              </motion.span>
            </span>

            <span
              className={`mt-1 max-w-full truncate leading-4 ${five ? FIVE_LABEL : FOUR_LABEL} ${waiting ? "font-semibold" : ""}`}
              style={{ color: waiting ? color : reached ? "var(--text)" : "var(--text-muted)" }}
            >
              {step.label}
            </span>
            <span className="nums mt-0.5 h-[14px] max-w-full truncate px-0.5 text-[11px] leading-[14px] text-muted">{step.at ? stepTime(step.at, now) : ""}</span>
          </li>
        );
      })}
    </ol>
    {branchesOf(branch).map((group) => (
      <Branch key={group[0]!.anchor} steps={group} now={now} left={middles.get(ANCHOR_STATION[group[0]!.anchor]) ?? middles.get("work") ?? 0.375} />
    ))}
    </>
  );
}

const NO_BRANCH: readonly HandoffStep[] = [];

/** Four stations share the width equally, as ever; five take it by the length of their names. */
function weightsOf(steps: readonly Step[]): number[] {
  return steps.length > 4 ? steps.map((step) => Math.max(step.label.length, 6) + 1) : steps.map(() => 1);
}

/**
 * Five names in a row: a size smaller than the four, and one more on the narrowest phones (the
 * path itself is the container) — whole words, never «Делегиро…».
 */
/** Four names: on the narrowest phones «На проверке» stays whole rather than «На провер…». */
const FOUR_LABEL = "px-0.5 text-[12px] @max-[310px]:px-0 @max-[310px]:text-[11px] @max-[310px]:tracking-[-0.01em]";
const FIVE_LABEL = "text-[11px] @max-[325px]:text-[10px] @max-[325px]:tracking-[-0.01em]";

/** The station a branch hangs from — the closing one shares the second's place (room for the words). */
const ANCHOR_STATION: Record<HandoffAnchor, string> = { handed: "handed", work: "work", delegated: "delegated", review: "review", closed: "work" };

/** The handoffs by the station they hang from, in the order they came. */
function branchesOf(steps: readonly HandoffStep[]): HandoffStep[][] {
  const groups = new Map<HandoffAnchor, HandoffStep[]>();
  for (const step of steps) groups.set(step.anchor, [...(groups.get(step.anchor) ?? []), step]);
  return [...groups.values()];
}

/**
 * Who the work went to and when (D-226), hanging from its station: a thin line down from the
 * station and the handoffs on it, each a dot in its state's colour and «Делегировано Стасу · 11:49».
 * Part of the path, drawn with it — not a table of its own.
 */
function Branch({ steps, now, left }: { steps: readonly HandoffStep[]; now: Date; left: number }) {
  // Under «Делегирована» and «На проверке» the list stands centred on the station: it is near the
  // middle of the path, and a list hung to its right had half the width — «вчера 15:12» was cut off.
  const centred = steps[0]!.anchor === "delegated" || steps[0]!.anchor === "review";
  const half = Math.min(left, 1 - left);
  const list = (
    <ol className={`relative flex flex-col gap-1 ${centred ? "mx-auto w-fit max-w-full" : ""}`} data-testid="task-handoffs" data-anchor={steps[0]!.anchor}>
      {steps.map((step, index) => {
        const color = COLOR[step.state];
        return (
          <motion.li
            key={step.key}
            className="relative flex min-w-0 items-center gap-2 border-l-2 pl-3 text-[13px] leading-[18px]"
            style={{ borderColor: "var(--border)" }}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: EASE, delay: 0.4 + index * STAGGER }}
          >
            <span aria-hidden className="absolute -left-[5px] h-2 w-2 rounded-full" style={{ background: color }} />
            <span className="min-w-0 truncate" style={{ color: step.state === "bad" || step.state === "warn" || step.state === "redo" ? color : "var(--text)" }} data-handoff={step.key}>
              {step.text}
              {/* a step that says where the work stands now has no time */}
              {step.at ? <span className="nums text-muted"> · {handoffTime(step.at, now)}</span> : null}
            </span>
          </motion.li>
        );
      })}
    </ol>
  );
  return (
    <div
      className="mt-1 pb-0.5"
      style={centred ? { marginLeft: `${((left - half) * 100).toFixed(2)}%`, width: `${(half * 200).toFixed(2)}%` } : { paddingLeft: `calc(${(left * 100).toFixed(2)}% - 1px)` }}
    >
      {list}
    </div>
  );
}

function Ring({ clock, delay }: { clock: PathClock; delay: number }) {
  const used = Math.max(0.04, Math.min(1, clock.used));
  return (
    <svg className="absolute inset-0 -rotate-90" width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} data-testid="task-clock" data-used={used.toFixed(2)}>
      <circle cx={RING / 2} cy={RING / 2} r={RING_R} fill="none" stroke="var(--border)" strokeWidth={RING_STROKE} opacity={0.55} />
      <motion.circle
        cx={RING / 2}
        cy={RING / 2}
        r={RING_R}
        fill="none"
        stroke={clock.color}
        strokeWidth={RING_STROKE}
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: used }}
        transition={{ duration: 0.7, ease: EASE, delay: delay + 0.15 }}
      />
    </svg>
  );
}
