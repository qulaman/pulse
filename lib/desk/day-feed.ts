/**
 * «Лента дня» of the desk's «Сегодня» (D-235): the company's day read out of the wall's events
 * (`tv_events`). Pure: a task is one move of the day, however many steps it took; the day's line
 * stands its events in columns of a quarter of an hour; the total counts each kind.
 */
import { AQTOBE_OFFSET_MS, aqtobeDay } from "@/lib/ai/time";
import { lineOf, type TvEvent, type TvKind, type TvLine } from "@/lib/tv/feed";

/** The steps of a task the wall tells, in the order a task takes them. */
export const STAGES = ["task_sent", "task_accepted", "task_review", "task_done"] as const;
export type StageKind = (typeof STAGES)[number];

export function isStage(kind: TvKind): kind is StageKind {
  return (STAGES as readonly string[]).includes(kind);
}

/** An event of the day as the desk reads it: the wall's line and the task it is about. */
export type DayLine = TvLine & { taskId: string | null };

/** The events of the day `now` stands in, the newest first. */
export function dayLines(events: readonly TvEvent[], now: Date): DayLine[] {
  const day = aqtobeDay(now);
  return events
    .map((event) => ({ ...lineOf(event, false), taskId: event.task_id ?? null }))
    .filter((line) => aqtobeDay(line.at) === day)
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

export type DayStep = { id: string; kind: StageKind; at: Date };

/**
 * One row of the feed. A task is one move with the steps it took today, the oldest first; anything
 * else (points, an announcement, a reward, a meeting) is a move of its own.
 */
export type DayMove =
  | { type: "task"; key: string; id: string; ids: string[]; at: Date; name: string; title: string | null; taskId: string | null; steps: DayStep[]; stage: StageKind }
  | { type: "line"; key: string; id: string; ids: string[]; at: Date; line: DayLine };

/** The task a line is about: its id, or — an event that carries none — the person and the title. */
function taskKeyOf(line: DayLine): string {
  return line.taskId ? `task:${line.taskId}` : `task:${line.name}|${line.detail ?? ""}`;
}

/**
 * The day's moves, the latest first: every step of one task folds into its row, which stands where
 * its last step puts it and says how far the task got.
 */
export function dayMoves(lines: readonly DayLine[]): DayMove[] {
  const moves: DayMove[] = [];
  const tasks = new Map<string, Extract<DayMove, { type: "task" }>>();
  // the newest first: the first line of a task met is its last step
  for (const line of [...lines].sort((a, b) => b.at.getTime() - a.at.getTime())) {
    if (!isStage(line.kind)) {
      moves.push({ type: "line", key: line.id, id: line.id, ids: [line.id], at: line.at, line });
      continue;
    }
    const key = taskKeyOf(line);
    const step: DayStep = { id: line.id, kind: line.kind, at: line.at };
    const known = tasks.get(key);
    if (known) {
      known.steps.unshift(step);
      known.ids.push(line.id);
      continue;
    }
    const move: DayMove = { type: "task", key, id: line.id, ids: [line.id], at: line.at, name: line.name, title: line.detail, taskId: line.taskId, steps: [step], stage: line.kind };
    tasks.set(key, move);
    moves.push(move);
  }
  return moves;
}

/** Whether a move has an event of the kind: a task — any of its steps. */
export function moveHas(move: DayMove, kind: TvKind): boolean {
  return move.type === "task" ? move.steps.some((step) => step.kind === kind) : move.line.kind === kind;
}

/** The kinds the day's total counts, in the order it says them. */
export const TALLY_KINDS = ["task_sent", "task_accepted", "task_review", "task_done", "points"] as const;
export type TallyKind = (typeof TALLY_KINDS)[number];
export type DayTally = { kind: TallyKind; count: number; amount: number };

/** The day in figures: how many of each kind happened (points — their sum too); a kind with none is left out. */
export function dayTally(lines: readonly DayLine[]): DayTally[] {
  return TALLY_KINDS.map((kind) => {
    const of = lines.filter((line) => line.kind === kind);
    return { kind, count: of.length, amount: of.reduce((sum, line) => sum + (line.amount ?? 0), 0) };
  }).filter((entry) => entry.count > 0);
}

/** The line of the working day: 08:00–19:00 in columns of a quarter of an hour. */
export const DAY_FROM = 8 * 60;
export const DAY_TO = 19 * 60;
export const SLOT_MINUTES = 15;
export const SLOTS = (DAY_TO - DAY_FROM) / SLOT_MINUTES;

/** Minutes since midnight on the Aqtobe wall clock (a fixed +05:00). */
export function minuteOf(at: Date): number {
  return Math.floor((at.getTime() + AQTOBE_OFFSET_MS) / 60_000) % 1440;
}

/** Where a minute of the day stands on the 08–19 line, 0…1, clamped to its ends. */
export function shareOf(minute: number): number {
  return Math.max(0, Math.min(1, (minute - DAY_FROM) / (DAY_TO - DAY_FROM)));
}

/** A quarter of an hour with something in it: its events, the oldest at the bottom. */
export type PulseColumn = { slot: number; lines: DayLine[] };

/** The day's events by their quarter of an hour, left to right; one before 08:00 or after 19:00 stands at that end. */
export function pulseColumns(lines: readonly DayLine[]): PulseColumn[] {
  const bySlot = new Map<number, DayLine[]>();
  for (const line of [...lines].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const slot = Math.max(0, Math.min(SLOTS - 1, Math.floor((minuteOf(line.at) - DAY_FROM) / SLOT_MINUTES)));
    const list = bySlot.get(slot);
    if (list) list.push(line);
    else bySlot.set(slot, [line]);
  }
  return [...bySlot.entries()].sort((a, b) => a[0] - b[0]).map(([slot, list]) => ({ slot, lines: list }));
}
