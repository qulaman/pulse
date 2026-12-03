/**
 * «Лента дня» and «Линия дня» of the desk's «Сегодня» (D-235, D-250): the company's day read out of
 * the wall's events (`tv_events`), and the director's own day beside it. Pure: a task is one move of
 * the day, however many steps it took; the day's line stands its events in columns of a quarter of
 * an hour and the director's meetings and deadlines under its axis; the total counts each kind.
 */
import { AQTOBE_OFFSET_MS, aqtobeDay } from "@/lib/ai/time";
import { endMs } from "@/lib/calendar/agenda";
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

/** The line's caption: how much of the working day has gone, or that it has not begun or is over. */
export function dayPassedWords(now: Date): string {
  const minute = minuteOf(now);
  if (minute < DAY_FROM) return "день ещё не начался";
  if (minute >= DAY_TO) return "рабочий день закончен";
  return `прошло ${Math.round(shareOf(minute) * 100)} % рабочего дня`;
}

/** Whether now stands inside the working day, where the line draws its stroke. */
export function inWorkingDay(now: Date): boolean {
  const minute = minuteOf(now);
  return minute >= DAY_FROM && minute < DAY_TO;
}

/** «Линия дня» as a way in (D-251): the hours it offers a new order at go by half an hour. */
export const ASK_STEP = 30;

/** The hours the line offers, in minutes of the day: from the first to the last, both taken. */
export type AskRange = { from: number; to: number };

/**
 * The part of the line ahead of now that offers an hour (D-251): from the next half hour after now
 * (08:00 before the day begins) to 19:00, the line's end; null once no half hour of the working day
 * is ahead.
 */
export function askRange(now: Date): AskRange | null {
  const from = Math.max(DAY_FROM, (Math.floor(minuteOf(now) / ASK_STEP) + 1) * ASK_STEP);
  return from <= DAY_TO ? { from, to: DAY_TO } : null;
}

/** The half hour nearest a place on the line (0…1), kept inside the hours offered. */
export function askAt(share: number, range: AskRange): number {
  const minute = DAY_FROM + share * (DAY_TO - DAY_FROM);
  return askStep(Math.round(minute / ASK_STEP) * ASK_STEP, 0, range);
}

/** An offered hour moved by `steps` half hours (the arrow keys), kept inside the hours offered. */
export function askStep(minute: number, steps: number, range: AskRange): number {
  return Math.max(range.from, Math.min(range.to, minute + steps * ASK_STEP));
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** A minute of the day on the wall clock: «15:00». */
export function clockWords(minute: number): string {
  return `${pad2(Math.floor(minute / 60))}:${pad2(minute % 60)}`;
}

/**
 * What the order line starts with when an hour of the line is asked: «Сегодня в 15:00 », the caret
 * after the space so the director goes on typing («…встреча с заказчиком», «…Ерлану отправить
 * смету»). «Сегодня» is said, not left to the clock: the parser takes a bare time that has passed
 * by the moment of sending as tomorrow's, silently, while «сегодня» in the past comes back to the
 * director to confirm (lib/ai/timeref.ts).
 */
export function askWords(minute: number): string {
  return `Сегодня в ${clockWords(minute)} `;
}

/**
 * A meeting under the line's axis: where it runs on 08–19 (0…1), the lane it takes so two meetings
 * at one time never lie over each other, and how it stands to now.
 */
export type LineMeeting = { id: string; from: number; to: number; lane: 0 | 1; state: "over" | "on" | "ahead" };

/** The narrowest stretch a meeting counts as when lanes are dealt: about four minutes of the line. */
const MIN_SPAN = 0.006;

/**
 * Today's meetings on the line, the earliest first. A meeting without an end lasts an hour (`endMs`,
 * D-180); one that ends past midnight runs to the line's end, one that began before today and is
 * still on today starts from the line's beginning. A meeting that shares a stretch with
 * the one before takes the second lane; a third at once lies over the lane that frees first.
 */
export function lineMeetings(events: readonly { id: string; starts_at: string; ends_at?: string | null }[], now: Date): LineMeeting[] {
  const day = aqtobeDay(now);
  const ends = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  return events
    .filter((event) => aqtobeDay(new Date(event.starts_at)) <= day && aqtobeDay(new Date(endMs(event))) >= day)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .map((event) => {
      const start = new Date(event.starts_at);
      const end = new Date(endMs(event));
      const from = aqtobeDay(start) < day ? 0 : shareOf(minuteOf(start));
      const to = aqtobeDay(end) > day ? 1 : Math.max(from, shareOf(minuteOf(end)));
      const free = ends.findIndex((laneEnd) => from >= laneEnd);
      const lane = (free >= 0 ? free : (ends[0] ?? 0) <= (ends[1] ?? 0) ? 0 : 1) as 0 | 1;
      ends[lane] = Math.max(to, from + MIN_SPAN);
      const state = end.getTime() < now.getTime() ? "over" : start.getTime() <= now.getTime() ? "on" : "ahead";
      return { id: event.id, from, to, lane, state };
    });
}

/**
 * Marks that must each stay a mark of its own (the deadlines under the axis): their ideal places in
 * pixels, pushed apart to at least `gap` from each other. Marks that crowd together spread evenly
 * around where they meant to stand; a crowd at an end is kept inside 0…`width`. The places come back
 * in the order they were given.
 */
export function spreadMarks(at: readonly number[], width: number, gap: number): number[] {
  type Crowd = { sum: number; items: number[] };
  const startOf = (crowd: Crowd) => {
    const span = (crowd.items.length - 1) * gap;
    return Math.max(0, Math.min(Math.max(0, width - span), crowd.sum / crowd.items.length - span / 2));
  };
  const crowds: Crowd[] = [];
  for (const index of at.map((_, i) => i).sort((a, b) => (at[a] ?? 0) - (at[b] ?? 0))) {
    crowds.push({ sum: at[index] ?? 0, items: [index] });
    // a crowd that reaches into the one before it joins it, and the two stand as one
    while (crowds.length > 1) {
      const last = crowds[crowds.length - 1]!;
      const before = crowds[crowds.length - 2]!;
      if (startOf(before) + before.items.length * gap <= startOf(last)) break;
      crowds.splice(-2, 2, { sum: before.sum + last.sum, items: [...before.items, ...last.items] });
    }
  }
  const placed = new Array<number>(at.length).fill(0);
  for (const crowd of crowds) {
    const start = startOf(crowd);
    crowd.items.forEach((index, k) => {
      placed[index] = start + k * gap;
    });
  }
  return placed;
}
