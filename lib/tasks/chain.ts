import { shortName } from "@/lib/people/names";

import { isWorking, ON_BOARD } from "./lifecycle";
import type { TaskStatus } from "./status-text";
import type { Tone } from "./tone";

/**
 * A chain of work passed down (D-223, D-269): the director's order → the head who holds it → the
 * person who does it. One link of the chain is read two ways, and every screen reads it here:
 *
 *   looking down — `relayOf`: an order whose work is with somebody below is «Делегирована», a stage
 *   of its own with its own colour (`relay`), on the holder's screens and on the giver's — whatever
 *   the order's own row says. Derived from the order and its live subtask; nothing is stored.
 *
 *   looking up — `aboveOf`: work its doer handed in and their head accepted is not over for the doer
 *   while the order above is open — «Ждёт проверки директора». The subtask's own row is `done`; where
 *   the order above stands is kept on it by the database (`tasks.above_status`, `tasks.above_lane`,
 *   written by SQL alone), so the doer's lists and sockets need no row they may not read.
 *
 * Pure: words, colours and the rule of what stays on a doer's screens.
 */

/* -------------------------------------------------------------------------- */
/* Looking down: the order is passed down                                      */
/* -------------------------------------------------------------------------- */

/** Where the work stands with the person it was passed to. */
export type RelayStep = "untaken" | "working" | "rework" | "handed" | "refused";

export type Relay = {
  step: RelayStep;
  /** who does the work, as a card names them: «Ерлан»; «Сотрудник» when the read brought no name */
  doer: string;
};

type Subtask = { status: TaskStatus; assignee?: { full_name: string } | null };

const STEP_OF: Partial<Record<TaskStatus, RelayStep>> = {
  scheduled: "untaken",
  sent: "untaken",
  accepted: "working",
  in_progress: "working",
  rework: "rework",
  pending_review: "handed",
  declined: "refused",
};

/**
 * The order as passed down: `delegate` — its live subtask (`delegatesByParent`). Null — nobody below
 * does it, or the order itself is out of its holder's hands (handed in, closed): then its own status
 * says where it is.
 */
export function relayOf(task: { status: TaskStatus }, delegate: Subtask | null | undefined): Relay | null {
  if (!delegate || !isWorking(task.status)) return null;
  const step = STEP_OF[delegate.status];
  return step ? { step, doer: shortName(delegate.assignee?.full_name) || "Сотрудник" } : null;
}

/** The name of the stage, on every screen. */
export const RELAY_LABEL = "Делегирована";

/** The same in a line of small words («в работе», «на проверке» beside it). */
export const RELAY_SHORT = "делегирована";

/**
 * Who reads the passed-down order: `holder` — the head who delegated it, the doer's work comes to
 * them; `above` — whoever gave the order to the holder (the director, a head above).
 */
export type RelayReader = "holder" | "above";

/**
 * Where the work stands, after the stage's name: «Ерлан · в работе», «Ерлан · сдано · проверяет
 * Марат». Said without a verb in the past, so the words fit any name. `holderName` — the head who
 * holds the order, for the reader above.
 */
export function relayDetail(relay: Relay, reader: RelayReader, holderName?: string | null): string {
  const holder = shortName(holderName ?? "") || "руководитель";
  switch (relay.step) {
    case "untaken":
      return `${relay.doer} · ждёт принятия`;
    case "working":
      return `${relay.doer} · в работе`;
    case "rework":
      return `${relay.doer} · на доработке`;
    case "handed":
      return reader === "holder" ? `${relay.doer} · сдано · ждёт вашей проверки` : `${relay.doer} · сдано · проверяет ${holder}`;
    case "refused":
      return reader === "holder" ? `${relay.doer} · отказ · решение за вами` : `${relay.doer} · отказ · решает ${holder}`;
  }
}

/** The stage in one line: «Делегирована · Ерлан · в работе». */
export function relayLine(relay: Relay, reader: RelayReader, holderName?: string | null): string {
  return `${RELAY_LABEL} · ${relayDetail(relay, reader, holderName)}`;
}

/**
 * The colour of a passed-down order. Late is red for everybody: the order is late whoever does it.
 * To its holder the doer's hand-in is his own move (amber) and a refusal is his to solve (red); to
 * the reader above both are the holder's business and the order keeps its own colour (D-224).
 */
export function relayTone(relay: Relay, reader: RelayReader, overdue: boolean): Tone {
  if (overdue) return "danger";
  if (reader === "holder" && relay.step === "handed") return "warn";
  if (reader === "holder" && relay.step === "refused") return "danger";
  return "relay";
}

/** The passed-down order waits for its holder's own move: the doer handed in or refused. */
export function relayCallsHolder(relay: Relay): boolean {
  return relay.step === "handed" || relay.step === "refused";
}

/* -------------------------------------------------------------------------- */
/* Looking up: the work is accepted, the order above is still open             */
/* -------------------------------------------------------------------------- */

/** Who checks the order above: the director, or a head (`tasks.above_lane`). */
export type AboveLane = "director" | "head";

/** What a subtask's row says of the order above (`tasks.above_status`, `tasks.above_lane` — SQL writes them). */
export type AboveTask = { status: TaskStatus; above_status?: TaskStatus | null; above_lane?: string | null };

/**
 * The statuses of the order above that keep accepted work on its doer's screens: handed in and
 * waiting to be checked, or back in its holder's hands — returned, taken again, refused by the holder
 * (the one above decides) or sent to them once more. Closed above — the work is closed too: every
 * status but `done` and `revoked`, which the base never keeps on the row (`task_above_of`).
 */
export const ABOVE_OPEN: readonly TaskStatus[] = ["pending_review", "rework", "accepted", "in_progress", "declined", "sent"];

export type Above =
  /** the order above waits to be checked: by the director, or by a head above */
  | { kind: "review"; by: AboveLane }
  /** the order above came back to its holder: what happens to the work is theirs to say */
  | { kind: "returned" };

/**
 * Where the order above stands, for work its doer's head has accepted. Null — the task is not such
 * work (not accepted yet, nothing above, the chain settled): its own status says everything.
 */
export function aboveOf(task: AboveTask): Above | null {
  if (task.status !== "done" || !task.above_status || !ABOVE_OPEN.includes(task.above_status)) return null;
  if (task.above_status === "pending_review") return { kind: "review", by: task.above_lane === "head" ? "head" : "director" };
  return { kind: "returned" };
}

/**
 * The task is on its doer's screens — the home, «Дела», the number of the day: in hand, handed in,
 * refused (`ON_BOARD`), or accepted by their head while the order above is still open.
 */
export function staysWithDoer(task: AboveTask): boolean {
  return ON_BOARD.includes(task.status) || aboveOf(task) !== null;
}

/** «Ждёт проверки руководителя» / «Ждёт проверки директора» — handed-in work, by who checks it. */
export function checkWords(by: AboveLane): string {
  return by === "head" ? "Ждёт проверки руководителя" : "Ждёт проверки директора";
}

/** The stage of accepted work on its doer's screens. */
export function aboveLabel(above: Above): string {
  return above.kind === "review" ? checkWords(above.by) : "Возвращена на доработку";
}

/** The quiet line under that stage: what has already happened, what is next. */
export function aboveNote(above: Above): string {
  return above.kind === "review" ? "Руководитель принял работу" : "Что делать дальше, скажет руководитель";
}

/** Russian «one» of a count: 1, 21, 101 — not 11. */
const isOne = (count: number) => count % 10 === 1 && count % 100 !== 11;

/**
 * Handed-in work said as a count, for a line over several cards (D-269): one — its own words
 * («Ждёт проверки директора»); several — «2 ждут проверки директора», or «2 ждут проверки» when both a
 * head and the director check them (`by` null). `counted` — the figure even for one («1 ждёт проверки
 * директора»), beside another count in the same line.
 */
export function checksWords(count: number, by: AboveLane | null, { counted = false }: { counted?: boolean } = {}): string {
  if (count === 1 && by && !counted) return checkWords(by);
  const who = by === "head" ? " руководителя" : by === "director" ? " директора" : "";
  return `${count} ${isOne(count) ? "ждёт" : "ждут"} проверки${who}`;
}

/** Accepted work whose order above went back, as a count: «Возвращена на доработку», «2 возвращены на доработку». */
export function returnedWords(count: number, { counted = false }: { counted?: boolean } = {}): string {
  return count === 1 && !counted ? aboveLabel({ kind: "returned" }) : `${count} ${isOne(count) ? "возвращена" : "возвращены"} на доработку`;
}

/** Waiting for the other side is grey; an order sent back above is the orange of a return. */
export function aboveTone(above: Above): Tone {
  return above.kind === "review" ? "muted" : "redo";
}

/**
 * The PostgREST `or` of a doer's own board: what is on the board, and accepted work whose order above
 * is open (`staysWithDoer`, the same rule as a filter).
 */
export const DOER_BOARD_FILTER = `status.in.(${ON_BOARD.join(",")}),and(status.eq.done,above_status.in.(${ABOVE_OPEN.join(",")}))`;
