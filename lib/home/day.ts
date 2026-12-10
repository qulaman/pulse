import { addDays, isoWeekday, mondayOf, todayYmd, ymdAt, type Ymd } from "@/lib/datetime/calendar";
import { isOpenFor } from "@/lib/pulse/employee";
import { aboveOf } from "@/lib/tasks/chain";
import type { TaskStatus } from "@/lib/tasks/status-text";
import { deadlineToneOf, type Tone } from "@/lib/tasks/tone";

/**
 * The person's day and week on the home dashboard (D-264): the ring «3 из 5 · сдано на сегодня» and the strip
 * of seven days with the deadlines on them. Pure; every day here is the Aqtobe wall-clock day
 * (lib/datetime/calendar.ts).
 */

type DayTask = { id: string; status: TaskStatus; deadline: string | null; completed_at: string | null; above_status?: TaskStatus | null; above_lane?: string | null };

export type DayProgress = {
  /** handed in today — on review now or already accepted */
  done: number;
  /** what the day asked for: `done` and what it still asks for (`asksToday`) */
  total: number;
  /** done / total, 0..1; 0 with nothing asked */
  share: number;
  /** something was handed in today and the person holds no order at all — neither today's nor a later one */
  closed: boolean;
};

const handedIn = (task: DayTask) => task.status === "pending_review" || task.status === "done";

/**
 * Whether an order still in the person's hands is one the day asks for: its deadline is today or
 * earlier — or it was sent back for rework, whenever it is due: a return waits for the person now,
 * and a ring that says «на сегодня всё сдано ✓» over a card that says «Доработка» would argue with it.
 */
function asksToday(task: DayTask, today: Ymd): boolean {
  if (!isOpenFor(task)) return false;
  return task.status === "rework" || (task.deadline !== null && ymdAt(new Date(task.deadline)) <= today);
}

/**
 * «Сделано N из M» for today. `done` — the orders handed in today («в срок» is the hand-in, not the
 * director's acceptance, D-110: an order handed in yesterday and accepted today is yesterday's).
 * `total` — those plus what the day still asks for (`asksToday`): what is in the person's hands with
 * a deadline today or earlier, and what was sent back. Work due later is not today's debt — the ring
 * would never close on a person with a long order — but handed in today it counts on both sides.
 * Each order once, whatever list it came from (the board and «Мои дела» overlap). The day is closed
 * («всё сдано») only with nothing left in the person's hands, whenever it is due: over two orders in
 * work the words would read as «можно домой» and argue with the cards under it.
 */
export function dayProgress(tasks: readonly DayTask[], now: Date): DayProgress {
  const today = todayYmd(now);
  const seen = new Set<string>();
  let done = 0;
  let left = 0;
  let inHand = 0;
  for (const task of tasks) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);
    if (handedIn(task)) {
      // on review with no hand-in time yet: the tap of a moment ago, the server's stamp is on its way —
      // the ring adds at once, not after the next read (principle 1a)
      const justNow = task.status === "pending_review" && !task.completed_at;
      if (justNow || (task.completed_at && ymdAt(new Date(task.completed_at)) === today)) done += 1;
      continue;
    }
    if (!isOpenFor(task)) continue;
    inHand += 1;
    if (asksToday(task, today)) left += 1;
  }
  const total = done + left;
  return { done, total, share: total > 0 ? done / total : 0, closed: total > 0 && inHand === 0 };
}

/**
 * What the ring's «N из M» is a count of, said under it: the figures alone do not say what M is —
 * «3 из 5 · сдано на сегодня». «всё сдано» stands only on a closed day; with today's part done and
 * later work still in hand the words say exactly that much, «на сегодня всё сдано».
 */
export function dayCaption(progress: DayProgress): string {
  if (progress.total === 0) return "на сегодня сроков нет";
  if (progress.closed) return "всё сдано";
  if (progress.done === progress.total) return "на сегодня всё сдано";
  return "сдано на сегодня";
}

/**
 * What the ring of the day still asks for — the orders its «из M» counts and that are not handed in:
 * the ring's tap shows exactly these («На сегодня · осталось 2»). The most pressing first: by
 * deadline, a return without one last. Each order once.
 */
export function dayLeft<T extends DayTask>(tasks: readonly T[], now: Date): T[] {
  const today = todayYmd(now);
  const seen = new Set<string>();
  const left: T[] = [];
  for (const task of tasks) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);
    if (!handedIn(task) && asksToday(task, today)) left.push(task);
  }
  const due = (task: T) => (task.deadline ? new Date(task.deadline).getTime() : Number.POSITIVE_INFINITY);
  return left.sort((a, b) => due(a) - due(b));
}

/** The head of the ring's sheet: «На сегодня · осталось 2». */
export function dayLeftTitle(left: number): string {
  return `На сегодня · осталось ${left}`;
}

export type WeekDot = { id: string; tone: Tone };

export type WeekDay = {
  ymd: Ymd;
  /** «пн» … «вс» */
  label: string;
  /** the day of the month */
  day: number;
  today: boolean;
  past: boolean;
  /** the deadlines of the day, the most pressing first */
  dots: WeekDot[];
};

const WEEKDAYS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"] as const;

/** Red before amber before the calm ones: the first dot of a day is the one that matters. */
const DOT_RANK: Record<Tone, number> = { danger: 0, warn: 1, redo: 2, fresh: 2, muted: 2, accent: 2, relay: 2, gold: 3, ok: 3 };

/**
 * The week from Monday with the deadlines of the person's orders on their days. An order still in
 * hand wears its deadline's own colour (`deadlineToneOf`: red past it, amber inside a day, grey
 * further out); one handed in is green — done as far as the person goes, and so is one their head has
 * accepted while the order above is open (D-269). Closed, refused and recalled orders leave no dot.
 */
export function weekOf(tasks: readonly DayTask[], now: Date): WeekDay[] {
  const today = todayYmd(now);
  const monday = mondayOf(today);
  const byDay = new Map<Ymd, WeekDot[]>();
  const seen = new Set<string>();
  for (const task of tasks) {
    if (seen.has(task.id) || !task.deadline) continue;
    const open = isOpenFor(task);
    if (!open && task.status !== "pending_review" && !aboveOf(task)) continue;
    seen.add(task.id);
    const ymd = ymdAt(new Date(task.deadline));
    const dots = byDay.get(ymd) ?? [];
    dots.push({ id: task.id, tone: open ? deadlineToneOf(task, now) : "ok" });
    byDay.set(ymd, dots);
  }
  return WEEKDAYS.map((label, index) => {
    const ymd = addDays(monday, index);
    const dots = (byDay.get(ymd) ?? []).slice().sort((a, b) => DOT_RANK[a.tone] - DOT_RANK[b.tone]);
    return { ymd, label, day: Number(ymd.slice(8, 10)), today: ymd === today, past: ymd < today, dots };
  });
}

/** Whether a day of the strip is a working one by the usual week — Saturday and Sunday are drawn quieter. */
export function isWeekend(ymd: Ymd): boolean {
  return isoWeekday(ymd) >= 6;
}
