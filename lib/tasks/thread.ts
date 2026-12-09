import { aqtobeDay, aqtobeWall } from "@/lib/ai/time";

import { timeAnswerOf, type TimeAnswer } from "./lifecycle";
import type { TaskMessage, TaskMessageRow } from "./query-core";

/**
 * Pure patches of a cached thread. The socket delivers a whole `task_messages` row,
 * so an UPDATE needs no refetch — and must not cause one: the answer to a question
 * arrives as an `answered_at` stamp on a message the person is looking at, and an
 * invalidate repaints the thread under their thumb (Д-2).
 */

/** Columns an UPDATE may change on a message that is already in the cache. */
type MessagePatch = Partial<TaskMessageRow> & { id: string };

/**
 * Fold an UPDATE payload into the cached thread: the row keeps its place and its
 * joined `sender` (the payload carries no names), and takes the new words, meta,
 * file and type. A row the cache does not hold changes nothing — the same array
 * comes back, so React Query keeps the reference and nothing re-renders.
 */
export function applyMessageUpdate(messages: TaskMessage[] | undefined, row: MessagePatch): TaskMessage[] | undefined {
  if (!messages) return messages;
  const index = messages.findIndex((message) => message.id === row.id);
  if (index === -1) return messages;
  const current = messages[index]!;
  const next: TaskMessage = {
    ...current,
    content: row.content !== undefined ? row.content : current.content,
    meta: row.meta !== undefined ? row.meta : current.meta,
    file_path: row.file_path !== undefined ? row.file_path : current.file_path,
    type: row.type !== undefined ? row.type : current.type,
    // the join is the client's, never the payload's
    sender: current.sender,
  };
  const copy = [...messages];
  copy[index] = next;
  return copy;
}

/* -------------------------------------------------------------------------- */
/* What a row shows: in flight, failed, or in the thread                       */
/* -------------------------------------------------------------------------- */

export type MessageState = "pending" | "failed" | "sent";

function metaOf(message: Pick<TaskMessage, "meta">): Record<string, unknown> {
  const meta = message.meta;
  return meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Record<string, unknown>) : {};
}

/**
 * A row is `pending` while it is in flight or waiting in the outbox (принцип 7: it will
 * arrive, so it stays on screen with a clock), `failed` when the server refused it — the
 * only state that asks the person to do something — and `sent` once the thread holds it.
 */
export function messageState(message: TaskMessage): MessageState {
  const meta = metaOf(message);
  if (meta.failed === true) return "failed";
  return meta.pending === true ? "pending" : "sent";
}

/** The server refused this row: it stays where it is, marked, and a tap sends it again. */
export function markFailed(messages: TaskMessage[] | undefined, id: string): TaskMessage[] | undefined {
  if (!messages) return messages;
  const index = messages.findIndex((message) => message.id === id);
  if (index === -1) return messages;
  const current = messages[index]!;
  const copy = [...messages];
  copy[index] = { ...current, meta: { ...metaOf(current), failed: true, pending: true } as TaskMessage["meta"] };
  return copy;
}

/* -------------------------------------------------------------------------- */
/* A reassigned task says «передана», not «отозвано» (D-128)                   */
/* -------------------------------------------------------------------------- */

/**
 * A system line as the screens say it. The database writes the copy of a task passed on as «Передал
 * {кто передаёт}» (D-226); the rows written before it read «Передана от X», and X there is not always
 * the one who passed it: a head's «Передать» (`meta.passed_by`) — it is, «Передал X»; a reassign
 * (`task_handover`, `meta.from_assignee_id` alone) — X is the one who had it, said as that: «Передана.
 * Прежний исполнитель — X». Any other line as written.
 */
export function systemWords(content: string | null, meta?: TaskMessage["meta"]): string {
  if (!content) return "Изменение";
  const old = /^Передана от (\S.*)$/.exec(content);
  if (!old) return content;
  return typeof metaOf({ meta: meta ?? null }).passed_by === "string" ? `Передал ${old[1]}` : `Передана. Прежний исполнитель — ${old[1]}`;
}

/**
 * The line under a thread nobody answers any more (D-142, D-226): a task taken back — «Задача отозвана —
 * переписка закрыта»; passed on to somebody else — «Задача передана — переписка закрыта». Null — the
 * thread is open. The phone's task screen and the computer's panels say it alike.
 */
export function closedThreadNote(task: { status: string; passed_to?: string | null }): string | null {
  if (task.status !== "revoked") return null;
  return task.passed_to ? "Задача передана — переписка закрыта" : "Задача отозвана — переписка закрыта";
}

/**
 * reassign_task closes the old task with a status line «revoked» and, in the same moment, a
 * line «Передана: Ерлан». The thread keeps the one that tells the truth: the status line of
 * that moment goes. A revoke on its own (no handover beside it) stays as it is.
 */
export function withoutPassedRevoke(messages: TaskMessage[]): TaskMessage[] {
  const handovers = messages.filter((message) => message.type === "system" && typeof metaOf(message).reassigned_to === "string");
  if (handovers.length === 0) return messages;
  const moments = new Set(handovers.map((message) => Math.floor(new Date(message.created_at).getTime() / 1000)));
  return messages.filter(
    (message) =>
      !(
        message.type === "status_change" &&
        metaOf(message).new_status === "revoked" &&
        moments.has(Math.floor(new Date(message.created_at).getTime() / 1000))
      ),
  );
}

/* -------------------------------------------------------------------------- */
/* Days                                                                        */
/* -------------------------------------------------------------------------- */

/** «Сегодня» / «Вчера» / «14.09» — the separator between the days of a thread. */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const day = aqtobeDay(new Date(iso));
  const today = aqtobeDay(now);
  if (day === today) return "Сегодня";
  if (day === today - 1) return "Вчера";
  const wall = aqtobeWall(new Date(iso));
  const date = `${String(wall.getUTCDate()).padStart(2, "0")}.${String(wall.getUTCMonth() + 1).padStart(2, "0")}`;
  const nowWall = aqtobeWall(now);
  return wall.getUTCFullYear() === nowWall.getUTCFullYear() ? date : `${date}.${wall.getUTCFullYear()}`;
}

/** True when a separator belongs above this row: the first one, or a new Aqtobe day. */
export function startsNewDay(previous: TaskMessage | undefined, current: TaskMessage): boolean {
  if (!previous) return true;
  return aqtobeDay(new Date(previous.created_at)) !== aqtobeDay(new Date(current.created_at));
}

/* -------------------------------------------------------------------------- */
/* What the meta of a message means — the thread and the cards read the same   */
/* -------------------------------------------------------------------------- */

export type MessageFlags = {
  isQuestion: boolean;
  answered: boolean;
  declineReason: boolean;
  reworkComment: boolean;
  /** The words of a handover: they arrive inside transition_task (D-64 §3). */
  report: boolean;
  /** D-128: the handover was «сделано не всё» */
  partial: boolean;
  /** D-128: «Прошу срок до …» and how it was answered (null while it waits) */
  timeRequest: boolean;
  timeAnswer: TimeAnswer | null;
  /** D-128: the director's word to the new person of a reassigned task */
  handoffNote: boolean;
  newStatus: string | null;
};

export function messageFlags(message: TaskMessage): MessageFlags {
  const meta = message.meta;
  const record =
    meta && typeof meta === "object" && !Array.isArray(meta)
      ? (meta as Record<string, unknown>)
      : {};

  return {
    isQuestion: record.is_question === true,
    answered: Boolean(record.answered_at),
    declineReason: record.decline_reason === true,
    reworkComment: record.rework_comment === true,
    report: record.report === true,
    partial: record.report === true && record.partial === true,
    timeRequest: record.time_request === true,
    timeAnswer: timeAnswerOf(message.meta),
    handoffNote: record.handoff_note === true,
    newStatus: typeof record.new_status === "string" ? record.new_status : null,
  };
}

/** How long a voice message is, as the sender's device measured it (D-66); older rows have none. */
export function durationOf(message: Pick<TaskMessage, "meta">): number | null {
  const value = (message.meta as { duration_ms?: unknown } | null)?.duration_ms;
  return typeof value === "number" && value > 0 ? value : null;
}

/** The newest decline reason of the thread — the card shows it next to «Отказ». */
export function latestDeclineReason(messages: readonly TaskMessage[] | undefined): string | null {
  for (let index = (messages?.length ?? 0) - 1; index >= 0; index -= 1) {
    const message = messages![index]!;
    if (messageFlags(message).declineReason && message.content) return message.content;
  }
  return null;
}

/** The newest question still waiting for the director — the card offers quick answers. */
export function latestOpenQuestion(messages: readonly TaskMessage[] | undefined): string | null {
  for (let index = (messages?.length ?? 0) - 1; index >= 0; index -= 1) {
    const message = messages![index]!;
    const flags = messageFlags(message);
    if (flags.isQuestion && !flags.answered && message.content) return message.content;
  }
  return null;
}

/**
 * Where the read cursor of a thread on screen stands: the newest message the server has numbered. A row
 * still on its way (or refused) carries a stand-in number between two real ones (`seq + 0.5`) and is
 * not the server's yet — `mark_thread_read` takes a whole number only (D-266). 0 — nothing to mark.
 */
export function readCursorOf(messages: readonly TaskMessage[] | undefined): number {
  let cursor = 0;
  for (const message of messages ?? []) {
    if (messageState(message) !== "sent" || !Number.isInteger(message.seq)) continue;
    if (message.seq > cursor) cursor = message.seq;
  }
  return cursor;
}
