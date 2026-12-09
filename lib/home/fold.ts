import { humanAqtobe } from "@/lib/ai/time";
import type { Tone } from "@/lib/tasks/tone";

import { DUE_DAY_MS } from "./stage";

/**
 * The one hint a folded row of the home gives of what is inside (D-268): the deadline that comes
 * first among its orders — as people say it, in the colour of how close it is — and whose it is; with
 * no deadline inside, the first order's title alone. A row of work handed in has no clock: its hint
 * is a title (`clock: false`).
 */
export type FoldHint = {
  /** «сегодня 18:35», «пт 16:35»; null — nothing inside has a deadline */
  due: string | null;
  /** red past the deadline, amber inside a day, grey further out (the rule of the deadline's pill) */
  tone: Extract<Tone, "danger" | "warn" | "muted">;
  /** the order the hint is about */
  title: string;
};

type Hinted = { title: string; deadline: string | null };

export function foldHint(tasks: readonly Hinted[], now: Date, { clock = true }: { clock?: boolean } = {}): FoldHint | null {
  if (tasks.length === 0) return null;
  let first: Hinted | null = null;
  if (clock) {
    for (const task of tasks) {
      if (task.deadline && (!first || new Date(task.deadline).getTime() < new Date(first.deadline!).getTime())) first = task;
    }
  }
  if (!first) return { due: null, tone: "muted", title: tasks[0]!.title };
  const at = new Date(first.deadline!);
  const left = at.getTime() - now.getTime();
  return { due: humanAqtobe(at, now), tone: left < 0 ? "danger" : left < DUE_DAY_MS ? "warn" : "muted", title: first.title };
}

/**
 * What of a home is open by itself (D-268) — one rule: what waits for the person's tap is open, the
 * rest are rows with a number. When nothing waits, the first quiet part that holds something is
 * open, so a calm day is not a column of shut rows. `waiting` — how many things wait for the tap
 * (the «Ждут вас» tile's number); `parts` — the quiet parts in the order they stand, with how many
 * each holds. The person's own tap on a row stands over this for the day (`lib/home/memory`).
 */
export function openByDefault<K extends string>(waiting: number, parts: readonly (readonly [K, number])[]): K | null {
  if (waiting > 0) return null;
  return parts.find(([, count]) => count > 0)?.[0] ?? null;
}
