import type { CSSProperties } from "react";

import { isOverdue, type TaskStatus } from "./status-text";

/**
 * One colour per state, shared by everything that draws a task: the rail on the left of
 * a card, its faint tint and the pill around the deadline (docs/DESIGN.md §1.3 — the colours of
 * state belong to task status and nothing else).
 *
 * The map of states (one for the whole product — the phone, the desk, the wall):
 *
 *   blue   `fresh`  — a new order on its holder's own screen: «Ожидает принятия», their tap is next
 *   green  `ok`     — taken and in work, going in time; done well
 *   amber  `warn`   — time presses or somebody waits: a deadline inside a day; handed-in work on the
 *                     screen of whoever checks it; an order nobody has taken for half an hour and
 *                     pushes that do not reach — on the screen of whoever gave it; a question
 *   red    `danger` — late, refused
 *   orange `redo`   — returned for rework, on every screen
 *   lime   `relay`  — passed down: the holder answers for it, somebody below does the work
 *                     (`lib/tasks/chain.ts`) — on the holder's screens and on the giver's
 *   gold   `gold`   — closed, points
 *   grey   `muted`  — waits for the other side and asks the reader for nothing: an order just given
 *                     (to whoever gave it), work handed in (to its holder); held, recalled
 *
 * Six stages of the holder's home dashboard — six colours, so «Принял» always repaints the card:
 * blue → green, amber or red; «Выполнено» → grey. The accent is the client's brand colour and may be
 * green itself: it never says a state — a pilot with a green brand would read «не принята» as
 * «в работе» (lib/brand-color.ts keeps a new brand colour away from the colours of state).
 */

export type Tone = "accent" | "ok" | "warn" | "danger" | "muted" | "gold" | "fresh" | "redo" | "relay";

export const TONE_VAR: Record<Tone, string> = {
  accent: "var(--accent)",
  ok: "var(--ok)",
  warn: "var(--warn)",
  danger: "var(--danger)",
  muted: "var(--text-muted)",
  gold: "var(--gold)",
  fresh: "var(--fresh)",
  redo: "var(--redo)",
  relay: "var(--relay)",
};

/**
 * `mine` — the reader holds the task. Their two stages that wait for a tap wear their own colours —
 * a new order blue, a return orange — and keep them past the deadline: the deadline's own pill is
 * red, the stage word stays «новая» / «на доработке» (`statusWord`), and «Принял» then repaints the
 * card whatever the clock says. Work they handed in is grey: it waits for the other side.
 *
 * `attention` — the not yet taken task needs whoever gave it now: nobody has taken it for
 * ACCEPT_GRACE_MS or the holder's pushes do not reach (lib/tasks/attention.ts). Without it a new
 * task is grey to them — nobody has answered yet, nothing is done.
 */
export function toneOf(status: TaskStatus, overdue: boolean, { mine = false, attention = false }: { mine?: boolean; attention?: boolean } = {}): Tone {
  if (mine) {
    if (status === "sent") return "fresh";
    if (status === "rework") return "redo";
    if (status === "pending_review") return "muted";
  }
  if (overdue) return "danger";
  switch (status) {
    case "sent":
      return attention ? "warn" : "muted";
    case "accepted":
    case "in_progress":
      return "ok";
    case "pending_review":
      return "warn";
    case "rework":
      return "redo";
    case "done":
      return "gold";
    case "declined":
      return "danger";
    default:
      return "muted";
  }
}

const DAY = 24 * 3_600_000;

/**
 * The pill around a deadline: red past it, amber inside a day, grey further out — a calm time is
 * not a state, and the brand colour (a client's, sometimes green) would read as «всё сделано».
 */
export function deadlineToneOf(task: { deadline: string | null; status: TaskStatus }, now: Date = new Date()): Tone {
  if (!task.deadline) return "muted";
  if (isOverdue(task, now)) return "danger";
  return new Date(task.deadline).getTime() - now.getTime() < DAY ? "warn" : "muted";
}

/** Border and background of a tinted pill in this tone. */
export function pillStyle(tone: Tone): { color: string; borderColor: string; background: string } {
  return {
    color: TONE_VAR[tone],
    borderColor: `color-mix(in srgb, ${TONE_VAR[tone]} 40%, transparent)`,
    background: `color-mix(in srgb, ${TONE_VAR[tone]} 10%, transparent)`,
  };
}

/**
 * A stacked bar's tones: the tones of the map, plus `wait` — not answered yet (not accepted, the report not in
 * yet): grey and HOLLOW, so a bar of nothing but waiting reads as empty, never as full.
 */
export type BarTone = Tone | "wait";

const BAR_VAR: Record<BarTone, string> = { ...TONE_VAR, wait: "var(--state-wait)" };

/** One segment of a stacked bar: filled in its tone, `wait` drawn as an outline, `muted` dimmed. */
export function segmentStyle(tone: BarTone, { first = false, last = false }: { first?: boolean; last?: boolean } = {}): CSSProperties {
  const radius = { borderRadius: first || last ? 999 : 2 };
  if (tone === "wait") {
    return { ...radius, background: "transparent", boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${BAR_VAR.wait} 70%, transparent)` };
  }
  return { ...radius, background: BAR_VAR[tone], opacity: tone === "muted" ? 0.55 : 1 };
}

/** The legend's dot of a segment: a ring for `wait`, a filled dot otherwise. */
export function dotStyle(tone: BarTone): CSSProperties {
  if (tone === "wait") return { background: "transparent", boxShadow: `inset 0 0 0 1.5px ${BAR_VAR.wait}` };
  return { background: BAR_VAR[tone], opacity: tone === "muted" ? 0.55 : 1 };
}
