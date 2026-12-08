/**
 * The words and figures of time on the home dashboard (D-264): how long until a deadline, how late
 * it is, and how much of the way from handing out to the deadline is gone. Pure — the deadline
 * card, the cards' time chips and the bars read these; the tests pin the edges.
 */

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const two = (n: number) => String(n).padStart(2, "0");

/**
 * A span said short: «40 мин», «2 ч 14 мин», «3 ч», «1 д 3 ч», «12 д». Under a minute is «1 мин» —
 * a chip never says «0 мин» about a deadline that has not come.
 */
export function spanShort(ms: number): string {
  const total = Math.max(1, Math.round(Math.abs(ms) / MINUTE));
  if (total < 60) return `${total} мин`;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours < 24) return minutes > 0 ? `${hours} ч ${minutes} мин` : `${hours} ч`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest > 0 ? `${days} д ${rest} ч` : `${days} д`;
}

/** «2 ч 14 мин» while there is time, «просрочено на 40 мин» once it is gone. `leftMs` — deadline minus now. */
export function countdownWords(leftMs: number): string {
  return leftMs > 0 ? spanShort(leftMs) : `просрочено на ${spanShort(leftMs)}`;
}

export type Clock = {
  /** the deadline has passed: the figures count up from it */
  late: boolean;
  /** the large figures with their units: «3 ч 59 мин», «9 мин» in the last hour, «40 с» in the last minute, «1 д 3 ч» past a day */
  big: string;
  /** the seconds beside the minutes of the last hour — «55» of «9 мин 55 с»; null everywhere else */
  seconds: string | null;
  /** whether a second changes what is shown — the counter ticks only then */
  ticks: boolean;
};

/**
 * The figures of the deadline card, every number with its unit — «9:55» would read as ten hours.
 * Inside a day the clock runs: «3 ч 59 мин»; in the last hour the seconds come in, «9 мин 55 с»;
 * in the last minute they are all there is, «40 с». Past a day a clock would be noise — «1 д 3 ч»
 * stands still and changes by the hour. Past the deadline the same figures count up.
 */
export function clockOf(leftMs: number): Clock {
  const late = leftMs <= 0;
  const abs = Math.abs(leftMs);
  if (abs >= DAY) return { late, big: spanShort(abs), seconds: null, ticks: false };
  // a countdown shows the second it is in («1 с» until the deadline itself); time past it counts whole seconds
  const total = late ? Math.floor(abs / SECOND) : Math.ceil(abs / SECOND);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  // the minutes keep two figures beside the hours, so the line does not change its width every ten minutes
  if (hours > 0) return { late, big: `${hours} ч ${two(minutes)} мин`, seconds: null, ticks: true };
  if (minutes > 0) return { late, big: `${minutes} мин`, seconds: two(seconds), ticks: true };
  return { late, big: `${seconds} с`, seconds: null, ticks: true };
}

/**
 * How long until the figures of `clockOf` change: the counter sleeps till that moment and not a
 * tick longer, so «просрочено» comes at the deadline itself and not at the next whole second of
 * the phone's own clock. Past a day the figures change by the hour — a minute is often enough.
 */
export function nextTickMs(leftMs: number): number {
  if (Math.abs(leftMs) >= DAY) return MINUTE;
  // counting down, the figure changes when a whole second is left; counting up, when one more is gone
  return leftMs > 0 ? ((leftMs - 1) % SECOND) + 1 : SECOND - (-leftMs % SECOND);
}

/**
 * The next moment the clock alone changes how a card looks — the stage, the colour, the words
 * beside the figures: a deadline itself («просрочено») and the marks before it (`marksMs` — a day
 * for «срок близко», an hour for what burns). The screen's minute clock would be up to a minute
 * late for each; the screen wakes at this moment instead. null — nothing ahead.
 */
export function nextEdgeMs(deadlines: readonly (string | null | undefined)[], nowMs: number, marksMs: readonly number[] = [DAY, HOUR]): number | null {
  let next: number | null = null;
  for (const iso of deadlines) {
    if (!iso) continue;
    const due = new Date(iso).getTime();
    if (Number.isNaN(due)) continue;
    for (const edge of [due, ...marksMs.map((mark) => due - mark)]) {
      // a mark the clock stands on has not been stepped over yet: the look changes just past it
      if (edge >= nowMs && (next === null || edge < next)) next = edge;
    }
  }
  return next;
}

/**
 * How much of the time from handing the order out to its deadline is gone, 0..1 — the same start
 * as the foot of the task's own screen (`timeLeft`, `created_at`). 1 once it is late; null without
 * a deadline (no bar). The bar draws what is left: one minus this.
 */
export function elapsedShare(startIso: string, deadlineIso: string | null, now: Date): number | null {
  const timing = barTiming(startIso, deadlineIso, now);
  if (!timing) return null;
  return Math.min(1, Math.max(0, timing.elapsedMs / timing.totalMs));
}

/**
 * Where an order's time starts: the moment it reached the person. An order held for the morning
 * reaches them when it is sent (`scheduled_send_at`), not when it was said — the rule of «не
 * принята давно» (`sentAtOf`). A held order sent ahead of its time loses that mark and starts at
 * `created_at`: the exact moment is the database's alone (`task_sent_at`).
 */
export function startIsoOf(task: { created_at: string; scheduled_send_at?: string | null }): string {
  return task.scheduled_send_at ?? task.created_at;
}

export type BarTiming = {
  /** the whole way, from handing out to the deadline — never 0 */
  totalMs: number;
  /** how far along it the clock is; past `totalMs` once late */
  elapsedMs: number;
};

/**
 * The bar's own clock: the whole way and how far along it is — a CSS animation of `totalMs` started
 * `elapsedMs` ago draws the bar without a tick of script. An order handed out after its own deadline
 * (or at it) has no way to go: a minute stands in for it, already gone.
 */
export function barTiming(startIso: string, deadlineIso: string | null, now: Date): BarTiming | null {
  if (!deadlineIso) return null;
  const end = new Date(deadlineIso).getTime();
  const start = new Date(startIso).getTime();
  if (Number.isNaN(end) || Number.isNaN(start)) return null;
  if (end <= start) return { totalMs: MINUTE, elapsedMs: MINUTE };
  return { totalMs: end - start, elapsedMs: Math.max(0, now.getTime() - start) };
}
