import { humanAqtobe } from "@/lib/ai/time";
import { RELAY_SHORT, relayDetail, relayTone, type Relay } from "@/lib/tasks/chain";
import { ON_BOARD, TAKEN_UP } from "@/lib/tasks/lifecycle";
import type { TaskStatus } from "@/lib/tasks/status-text";
import { TONE_VAR, toneOf } from "@/lib/tasks/tone";

/**
 * What one person's circle says on the waiting screen (D-118). Above the face the people with
 * work stand as the same circles as the idlers below it, of the same size, and three channels on
 * each never argue:
 *
 *   colour   the stage of the work — the colour the task has on «Задачи» and on its own screen
 *            (lib/tasks/tone.ts), so a tap from the circle to the task changes nothing;
 *   ring     whether the work is moving: an arc going round while it is being done, a whole
 *            ring that breathes while it waits to be taken up, closed and still when handed in,
 *            snapped on a refusal, closed in gold the moment the director accepts it; dashed
 *            and still on grey while it only waits for the morning (D-139);
 *   badge    whether there is something to read or to settle: a refusal, a question or a request
 *            for time (D-128), an unread word in the thread — one at a time, the most pressing.
 */

export type CrewTask = {
  id: string;
  title: string;
  status: TaskStatus;
  overdue: boolean;
  /** the employee's open question («Уточнить»), when there is one */
  question: string | null;
  /** the deadline the employee asks for (D-128), while the director has not answered */
  request?: string | null;
  /** an unread word in the thread */
  unread: boolean;
  /** why «Не могу» */
  reason: string | null;
  /** when a task held for the morning goes out (D-38, D-139) */
  sendAt?: string | null;
  href: string;
  /**
   * A department's task (D-222): the head gave it and runs it. It is the person's work — the circle
   * is up with it — but none of the director's business: no badge, no red, no gold (D-224).
   */
  department?: boolean;
  /** «от Марата» — who gave a department's task, as the person's card says it */
  from?: string | null;
  /**
   * The order is passed down (D-269, `relayOf`): «Делегирована» — somebody below does the work. The
   * circle wears the stage's colour and the ring of work being done; `holder` — who holds the order,
   * for the words («… · сдано · проверяет Марат»).
   */
  relay?: CrewRelay | null;
};

/** The stage «Делегирована» of a person's task, with the name of its holder. */
export type CrewRelay = Relay & { holder?: string | null };

export type Ring = "idle" | "waiting" | "spinning" | "closed" | "broken" | "done" | "held";
export type Badge = "declined" | "question" | "message" | null;

export type Look = {
  /** above the face (has work, or its last task has just been accepted) or below it */
  busy: boolean;
  ring: Ring;
  /** a CSS colour */
  tone: string;
  /** how many arcs run round the ring: the tasks in work, one to three */
  arcs: 1 | 2 | 3;
  badge: Badge;
  /** the task the circle is about — the loudest one */
  lead: CrewTask | null;
  /** a task of his has just been accepted: a flash of gold over whatever the ring is doing */
  accepted: boolean;
};

/**
 * Given out, not sent yet — it waits for the morning (D-38). The person is on the screen with
 * work, quietly: the same grey and dashed mark the task has on «Задачи» (D-139).
 */
export const HELD_CREW: TaskStatus = "scheduled";

/** A deadline is his problem only while the work is his: handed in, it waits for the director. */
export function isLate(task: CrewTask): boolean {
  return task.overdue && task.status !== "pending_review" && task.status !== "declined";
}

/**
 * Which task the ring shows when there are several: what needs the director first — a refusal,
 * a deadline gone, work handed in — then an order not taken up, a return, an order passed down
 * (D-269: somebody below is on it — next to work being done, a step louder), then work being done.
 */
export function urgencyOf(task: CrewTask): number {
  if (task.status === "declined") return 0;
  if (isLate(task)) return 1;
  if (task.status === "pending_review") return 2;
  if (task.relay) return 5;
  if (task.status === "sent") return 3;
  if (task.status === "rework") return 4;
  if (task.status === HELD_CREW) return 7;
  return 6;
}

/** The colour of a task wherever a task is drawn (lib/tasks/tone.ts); passed down — the stage's own (`relayTone`). */
export function toneFor(task: CrewTask): string {
  if (task.relay) return TONE_VAR[relayTone(task.relay, "above", isLate(task))];
  return TONE_VAR[toneOf(task.status, isLate(task))];
}

/**
 * A department's task on the director's screen (D-224): the stage it is at, never an alarm — a
 * refusal, a deadline gone, work handed in are the head's to settle, so they colour nothing here.
 */
function quietRing(task: CrewTask): Ring {
  if (task.status === "pending_review") return "closed";
  if (task.status === "sent" || task.status === "declined") return "waiting";
  return "spinning";
}

function quietTone(task: CrewTask): string {
  // passed down further: the stage's colour, never its red (D-269)
  if (task.relay) return "var(--relay)";
  return TAKEN_UP.has(task.status) || task.status === "pending_review" ? "var(--ok)" : "var(--text-muted)";
}

/** Among a department's tasks: work in hand first, then handed in, then not taken up yet. */
function quietUrgency(task: CrewTask): number {
  if (TAKEN_UP.has(task.status)) return 0;
  if (task.status === "pending_review") return 1;
  return 2;
}

/**
 * The circle of one person, from his tasks. A task that has just been accepted (`done`) is
 * passed in only for that moment — the screen decides how long the gold lasts. A department's
 * task keeps him up with work and adds to the arcs, but the colour, the ring's alarm and the badge
 * belong to the director's own tasks; with nothing but a department's work the circle is quiet.
 */
export function lookOf(tasks: CrewTask[]): Look {
  // on the board and still the director's business: a refusal is his to settle
  const open = tasks.filter((t) => ON_BOARD.includes(t.status));
  const own = open.filter((t) => !t.department);
  const done = tasks.find((t) => t.status === "done" && !t.department) ?? null;
  const held = tasks.find((t) => t.status === HELD_CREW) ?? null;
  const moving = open.filter((t) => TAKEN_UP.has(t.status)).length;
  const arcs = Math.max(1, Math.min(3, moving)) as 1 | 2 | 3;
  if (!open.length) {
    // the last one accepted: the ring closes in gold before the circle goes back down
    if (done) return { busy: true, ring: "done", tone: "var(--gold)", arcs: 1, badge: null, lead: done, accepted: true };
    // only what waits for the morning: up with work, grey and still (D-139)
    if (held) return { busy: true, ring: "held", tone: "var(--text-muted)", arcs: 1, badge: null, lead: held, accepted: false };
    return { busy: false, ring: "idle", tone: "var(--text-muted)", arcs: 1, badge: null, lead: null, accepted: false };
  }
  if (!own.length) {
    const lead = [...open].sort((a, b) => quietUrgency(a) - quietUrgency(b))[0]!;
    return { busy: true, ring: quietRing(lead), tone: quietTone(lead), arcs, badge: null, lead, accepted: done !== null };
  }
  const lead = [...own].sort((a, b) => urgencyOf(a) - urgencyOf(b))[0]!;
  // passed down: the work is being done below — the ring of work in motion (D-269)
  const ring: Ring =
    lead.status === "declined"
      ? "broken"
      : lead.status === "pending_review"
        ? "closed"
        : lead.status === "sent" && !lead.relay
          ? "waiting"
          : "spinning";
  const badge: Badge = own.some((t) => t.status === "declined")
    ? "declined"
    : own.some((t) => t.question || t.request)
      ? "question"
      : own.some((t) => t.unread)
        ? "message"
        : null;
  return { busy: true, ring, tone: toneFor(lead), arcs, badge, lead, accepted: done !== null };
}

/**
 * The stage of a task in the card, in the director's words — words that fit any name. Passed down:
 * «делегирована · Ерлан · в работе» (D-269).
 */
export function wordOf(task: CrewTask): string {
  const late = isLate(task) ? "просрочена · " : "";
  if (task.relay && task.status !== "pending_review" && task.status !== "declined" && task.status !== "done") {
    return `${late}${RELAY_SHORT} · ${relayDetail(task.relay, "above", task.relay.holder)}`;
  }
  switch (task.status) {
    case "sent":
      return `${late}выдана, ещё не принята`;
    case "accepted":
    case "in_progress":
      return `${late}в работе`;
    case "rework":
      return `${late}на доработке`;
    case "pending_review":
      return "сдана, ждёт проверки";
    case "declined":
      return task.reason ? `не может: ${task.reason}` : "не может";
    case "done":
      return "принята";
    case "scheduled":
      return task.sendAt ? `уйдёт ${humanAqtobe(new Date(task.sendAt))}` : "отправлю позже";
    default:
      return "";
  }
}

