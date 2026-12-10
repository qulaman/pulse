import { humanAqtobe } from "@/lib/ai/time";
import { shortName } from "@/lib/people/names";
import type { Json } from "@/lib/supabase/types";
import {
  handedInPartly,
  isNudge,
  isOpenTimeRequest,
  isPartialReport,
  isWorking,
  lastNudgeAt,
  latestSuggestion,
  latestTimeRequest,
  metaOf as lifecycleMeta,
  ON_BOARD,
  suggestionOf,
  timeRequestOf,
  untilWords,
  type Suggestion,
  type TimeRequest,
} from "@/lib/tasks/lifecycle";
import { attentionOf } from "@/lib/tasks/attention";
import { staysWithDoer } from "@/lib/tasks/chain";
import { delegatesByParent } from "@/lib/tasks/department";
import type { TaskMessageRow, TaskRow, TaskWithPeople } from "@/lib/tasks/queries";
import { isOverdue, pluralRu, verdict, type TaskStatus } from "@/lib/tasks/status-text";
import { lowerFirst } from "@/lib/text/normalize";

import { greeting, quietLine, quoteTitle, type BriefTask } from "./briefing";

/**
 * The live board of Пульс: every task that is in work or waits for the director,
 * as one row per task, sorted into lanes by what it needs. Pure — no fetching, no
 * clock of its own — so lanes, event patches and the assistant's phrases are all
 * unit-tested. The state lives on the board; the assistant only says what changed.
 */

export type BoardTask = TaskWithPeople & {
  /** The employee's newest unanswered question — null when there is none. */
  question: string | null;
  /** The message that holds the question, so its «answered» update can close it. */
  question_id: string | null;
  question_at: string | null;
  /** The reason behind «Не могу», when the employee gave one. */
  decline_reason: string | null;
  /** «Нужно больше времени» still waiting for the director (D-128). */
  time_request?: TimeRequest | null;
  /** The colleague the employee suggested with the refusal (D-128). */
  suggestion?: Suggestion | null;
  /** When the director last reminded (D-128) — «напомнили в 11:20». */
  nudged_at?: string | null;
  /** The work was handed in as «сделано не всё» (D-128). */
  partial?: boolean;
  /** The director's newest words with a return for rework — the card says them, not «комментарий внутри» (D-173). */
  rework_comment?: string | null;
  /** The newest message of the thread that is not a status line — who wrote it and what. */
  last_message: BoardMessage | null;
  /** The reader's own read cursor on the thread (D-61): messages above it are unread. */
  seen_seq: number;
};

/** One row of the embedded message list the board query fetches next to each task. */
export type BoardNote = { id: string; content: string | null; meta: Json; created_at: string; sender_id?: string | null };

/** The last real message of a thread, as the board keeps it. */
export type BoardMessage = {
  id: string;
  content: string | null;
  type: string;
  sender_id: string;
  seq: number;
  created_at: string;
  /** who wrote it, when the read brought the name (D-223: a report passed up is its doer's, not the holder's) */
  sender?: { full_name: string } | null;
};

/** Messages that are part of the conversation — the status lines and system notes are not. */
export const CHAT_TYPES: readonly string[] = ["text", "voice", "photo"];

export type Lane = "overdue" | "declined" | "question" | "review" | "work";

/** D-05 order: the director reads the lanes top to bottom. */
export const LANE_ORDER: readonly Lane[] = ["overdue", "declined", "question", "review", "work"];

/** Lanes that need the director; «work» is the calm rest of the board. */
export const ATTENTION_LANES: ReadonlySet<Lane> = new Set<Lane>(["overdue", "declined", "question", "review"]);

/**
 * A task held for the morning (D-38). The director's board fetches it too — the team on Пульс
 * shows who gets what in the morning (D-139) — but it sits in no lane: nobody has it yet.
 */
export const HELD_STATUS: TaskStatus = "scheduled";

export type Lanes = Record<Lane, BoardTask[]>;

export type LaneCounts = Record<Lane, number> & { attention: number };

export function isOnBoard(status: TaskStatus): boolean {
  return ON_BOARD.includes(status);
}

const metaOf = (meta: Json): Record<string, unknown> => lifecycleMeta(meta);

function isOpenQuestion(meta: Json): boolean {
  const record = metaOf(meta);
  return record.is_question === true && !record.answered_at;
}

function isQuestionNote(meta: Json): boolean {
  return metaOf(meta).is_question === true;
}

function isDeclineNote(meta: Json): boolean {
  return metaOf(meta).decline_reason === true;
}

/**
 * The fetched shape (task + its question/decline notes, newest first) becomes a board
 * row: the newest open question, the newest reason. Called once per row per fetch.
 */
export function toBoardTask(task: TaskWithPeople, notes: BoardNote[], last: BoardMessage | null = null, seenSeq = 0): BoardTask {
  const sorted = [...notes].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  const question = sorted.find((note) => isOpenQuestion(note.meta) && note.content);
  const reason = sorted.find((note) => isDeclineNote(note.meta) && note.content);
  const rework = task.status === "rework" ? sorted.find((note) => metaOf(note.meta).rework_comment === true && note.content?.trim()) : undefined;
  return {
    ...task,
    question: question?.content ?? null,
    question_id: question?.id ?? null,
    question_at: question?.created_at ?? null,
    decline_reason: reason?.content ?? null,
    time_request: isWorking(task.status) ? latestTimeRequest(notes) : null,
    suggestion: task.status === "declined" ? latestSuggestion(notes) : null,
    nudged_at: lastNudgeAt(notes),
    partial: handedInPartly(task, notes),
    rework_comment: rework?.content?.trim() ?? null,
    last_message: last,
    seen_seq: seenSeq,
  };
}

/**
 * A word of the thread the reader has not seen: the last real message is somebody
 * else's and sits above their cursor. Whoever reads the board asks for themselves —
 * the director, the manager who also writes in the thread, the employee on Лента.
 * One's own last word is never unread, and a status line is not a word at all.
 */
export function hasUnread(task: Pick<BoardTask, "last_message" | "seen_seq">, meId: string): boolean {
  const last = task.last_message;
  return Boolean(last && CHAT_TYPES.includes(last.type) && last.sender_id !== meId && last.seq > task.seen_seq);
}

/**
 * The task carries a message for the reader: an open question, a request for time (the
 * director's to answer, D-128), or an unread word.
 */
export function hasMessage(task: BoardTask, meId: string): boolean {
  return Boolean(task.question) || Boolean(task.time_request && task.time_request.senderId !== meId) || hasUnread(task, meId);
}

/** What the card shows as the message: the open question first, a request for time, else the unread words. */
export function messageOf(task: BoardTask, meId: string, now: Date = new Date()): string | null {
  if (task.question) return task.question;
  if (task.time_request && task.time_request.senderId !== meId) return `просит срок ${untilWords(task.time_request.proposed, now)}`;
  if (!hasUnread(task, meId)) return null;
  const last = task.last_message!;
  if (last.type === "photo") return last.content ? `фото: ${last.content}` : "фото";
  if (last.type === "voice") return last.content ? `голосовое: ${last.content}` : "голосовое";
  return last.content ?? "";
}

/**
 * Where a task sits; null once it has left the board. First match wins, in D-05 order — except
 * that work handed in is «на приёмке» whatever words came with it (D-139): a report is the
 * usual way to hand in, and in the message lane it fell out of «Задачи», where the swipe up
 * accepts. Only an open question still goes first — it asks for an answer before the приёмка.
 */
export function laneOf(task: BoardTask, now: Date, meId: string): Lane | null {
  if (!isOnBoard(task.status)) return null;
  if (isOverdue(task, now)) return "overdue";
  if (task.status === "declined") return "declined";
  if (task.status === "pending_review" && !task.question) return "review";
  if (hasMessage(task, meId)) return "question";
  if (task.status === "pending_review") return "review";
  return "work";
}

/** The message lane holds asks (a question, a request for time) and plain new words; the greeting tells them apart. */
export function isAsk(task: Pick<BoardTask, "question" | "time_request">): boolean {
  return Boolean(task.question) || Boolean(task.time_request);
}

function urgency(task: BoardTask, now: Date): number {
  if (isOverdue(task, now)) return 0;
  return task.deadline ? 1 : 2;
}

/** Within a lane: overdue first, then the nearest deadline, undated last, newest first. */
export function compareUrgency(a: BoardTask, b: BoardTask, now: Date): number {
  const rank = urgency(a, now) - urgency(b, now);
  if (rank !== 0) return rank;
  if (a.deadline && b.deadline && a.deadline !== b.deadline) return a.deadline < b.deadline ? -1 : 1;
  return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;
}

export function emptyLanes(): Lanes {
  return { overdue: [], declined: [], question: [], review: [], work: [] };
}

export function lanesOf(rows: readonly BoardTask[], now: Date, meId: string): Lanes {
  const lanes = emptyLanes();
  for (const task of rows) {
    const lane = laneOf(task, now, meId);
    if (lane) lanes[lane].push(task);
  }
  for (const lane of LANE_ORDER) lanes[lane].sort((a, b) => compareUrgency(a, b, now));
  return lanes;
}

export function countsOf(lanes: Lanes): LaneCounts {
  const counts = {
    overdue: lanes.overdue.length,
    declined: lanes.declined.length,
    question: lanes.question.length,
    review: lanes.review.length,
    work: lanes.work.length,
  };
  return { ...counts, attention: counts.overdue + counts.declined + counts.question + counts.review };
}

/* -------------------------------------------------------------------------- */
/* Patching the board from Realtime payloads — no refetch on the hot path      */
/* -------------------------------------------------------------------------- */

/**
 * Columns a task event may change on a row that is already on the board. `above_*` — where the order
 * above stands, on a subtask its doer's head has accepted (D-269, written by SQL alone): a payload of a
 * row read before the columns existed simply has none of them, and the row keeps reading them as none.
 */
const PATCHABLE = [
  "status",
  "deadline",
  "title",
  "body",
  "priority",
  "accepted_at",
  "completed_at",
  "closed_at",
  "updated_at",
  "above_status",
  "above_lane",
] as const satisfies readonly (keyof TaskRow)[];

/**
 * A `tasks` row arrived over the socket. Known row: patch it in place (a closed task
 * keeps its row with the closed status so the tile can say goodbye — the caller prunes
 * it). Unknown row, or a new assignee: the joined names are not in the payload, so the
 * answer is «refetch» — but for a subtask of an order the board holds (D-223): it stands at once, made
 * of the payload with the names the phone knows (`nameOf`, then the board's own rows), so the order
 * reads «Делегирована» in the frame it was passed down; names still missing — the caller reads them
 * (`wantsNames`) while the row stands. Unknown and already closed: nothing to do.
 *
 * `doer` — the person's own board (D-269): it also holds work their head has accepted while the order
 * above is open (`staysWithDoer`) — such a row turned `done` stays on it with its stage, and an unknown
 * one is read; the chain closing above (`above_status` gone) is that row's closing.
 */
export function applyTaskChange(
  board: readonly BoardTask[],
  row: Partial<TaskRow> & { id: string },
  { held = false, doer = false, nameOf }: { held?: boolean; doer?: boolean; nameOf?: NameOf } = {},
): BoardTask[] | "refetch" | null {
  const index = board.findIndex((task) => task.id === row.id);
  if (index === -1) {
    if (row.status && doer) return staysWithDoer({ status: row.status, above_status: row.above_status, above_lane: row.above_lane }) ? "refetch" : null;
    // the director's board takes tasks held for the morning too (D-139)
    if (row.status && !isOnBoard(row.status) && !(held && row.status === HELD_STATUS)) return null;
    // an order on the board passed down (D-223): its subtask stands at once, from the payload
    const parent = row.delegated_from ? board.find((task) => task.id === row.delegated_from) : undefined;
    const born = parent ? withPeopleOf(row, (id) => nameOf?.(id) ?? knownName(board, id)) : null;
    return born ? [...board, toBoardTask(born, [])] : "refetch";
  }
  const current = board[index]!;
  if (row.assignee_id && row.assignee_id !== current.assignee_id) return "refetch";
  let changed = false;
  const next: BoardTask = { ...current };
  for (const key of PATCHABLE) {
    if (!(key in row)) continue;
    const value = row[key];
    if (value === undefined || value === current[key]) continue;
    (next as Record<string, unknown>)[key] = value;
    changed = true;
  }
  // a declined task that is sent again («Настоять») starts clean
  if (changed && next.status !== "declined" && current.status === "declined") {
    next.decline_reason = null;
    next.suggestion = null;
  }
  // a request for time lives while the work is in hand; «не всё» — while it waits for приёмка
  if (changed && !isWorking(next.status)) next.time_request = null;
  if (changed && next.status !== "pending_review") next.partial = false;
  if (!changed) return null;
  const copy = [...board];
  copy[index] = next;
  return copy;
}

/** A person's full name by their id, when the phone knows it (the people's list it holds); null — not known. */
export type NameOf = (personId: string) => string | null | undefined;

/** A name the rows already carry: whoever is the assignee or the author of one of them. */
export function knownName(rows: readonly TaskWithPeople[], personId: string): string | null {
  for (const task of rows) {
    if (task.assignee_id === personId && task.assignee) return task.assignee.full_name;
    if (task.author_id === personId && task.author) return task.author.full_name;
  }
  return null;
}

/**
 * A task row from a socket's payload with its people's names (`nameOf`; null — not known yet). Only a
 * whole row — an INSERT's payload is one, under the subscription's RLS — makes one; a part of a row
 * makes none. Columns a payload of an older base lacks read as none.
 */
export function withPeopleOf(row: Partial<TaskRow> & { id: string }, nameOf: NameOf): TaskWithPeople | null {
  const { company_id, author_id, assignee_id, title, status, created_at } = row;
  if (!company_id || !author_id || !assignee_id || !title || !status || !created_at) return null;
  const person = (id: string | null | undefined) => {
    const name = id ? nameOf(id) : null;
    return name ? { full_name: name } : null;
  };
  return {
    ...(row as TaskRow),
    above_status: row.above_status ?? null,
    above_lane: row.above_lane ?? null,
    assignee: person(assignee_id),
    author: person(author_id),
    passed: person(row.passed_to),
  };
}

/** A row put in from a payload whose people are not all known yet: one read brings their names, the row stands meanwhile. */
export function wantsNames(rows: readonly TaskWithPeople[], taskId: string): boolean {
  const task = rows.find((one) => one.id === taskId);
  return Boolean(task && ((task.assignee_id && !task.assignee) || (task.author_id && !task.author)));
}

/**
 * The subtasks of one order (D-223, `useSubtasks`), newest first, patched from a payload of their
 * filtered socket: a known row takes the payload's columns and keeps its names; a new one stands at
 * once with the names the phone knows. A new assignee nobody here knows by name — «refetch».
 */
export function applySubtaskChange(
  rows: readonly TaskWithPeople[],
  row: Partial<TaskRow> & { id: string },
  nameOf: NameOf,
  limit = 20,
): TaskWithPeople[] | "refetch" | null {
  const names: NameOf = (id) => nameOf(id) ?? knownName(rows, id);
  const index = rows.findIndex((task) => task.id === row.id);
  if (index === -1) {
    const born = withPeopleOf(row, names);
    if (!born) return "refetch";
    return [born, ...rows].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0)).slice(0, limit);
  }
  const current = rows[index]!;
  let assignee = current.assignee;
  if (row.assignee_id && row.assignee_id !== current.assignee_id) {
    const name = names(row.assignee_id);
    if (!name) return "refetch";
    assignee = { full_name: name };
  }
  const next: TaskWithPeople = { ...current, ...row, assignee, author: current.author, passed: current.passed };
  const same = (Object.keys(row) as (keyof TaskWithPeople)[]).every((key) => next[key] === current[key]) && assignee === current.assignee;
  if (same) return null;
  const copy = [...rows];
  copy[index] = next;
  return copy;
}

/** The director has seen the thread up to `seq` (a reply, «Прочитал», the thread opened). */
export function applyRead(board: readonly BoardTask[], taskId: string, seq: number): BoardTask[] | null {
  const index = board.findIndex((task) => task.id === taskId);
  if (index === -1 || board[index]!.seen_seq >= seq) return null;
  const copy = [...board];
  copy[index] = { ...board[index]!, seen_seq: seq };
  return copy;
}

/** A closed row was announced and its goodbye is over: drop it. */
export function withoutTask(board: readonly BoardTask[], taskId: string): BoardTask[] {
  return board.filter((task) => task.id !== taskId);
}

/**
 * A `task_messages` row arrived: a question opens (insert), closes (its answered_at
 * update) or a decline reason lands. Rows of tasks not on the board are ignored.
 */
export function applyMessage(
  board: readonly BoardTask[],
  message: Pick<TaskMessageRow, "id" | "task_id" | "content" | "meta" | "created_at"> & Partial<Pick<TaskMessageRow, "type" | "sender_id" | "seq">>,
  meId: string,
): BoardTask[] | null {
  const index = board.findIndex((task) => task.id === message.task_id);
  if (index === -1) return null;
  const current = board[index]!;
  let next: BoardTask | null = null;

  // any real message becomes the thread's last word; my own word also moves my cursor
  if (message.type && CHAT_TYPES.includes(message.type) && message.sender_id && typeof message.seq === "number") {
    if (!current.last_message || message.seq > current.last_message.seq) {
      const last: BoardMessage = { id: message.id, content: message.content, type: message.type, sender_id: message.sender_id, seq: message.seq, created_at: message.created_at };
      next = { ...current, last_message: last, seen_seq: message.sender_id === meId ? Math.max(current.seen_seq, message.seq) : current.seen_seq };
    }
  }
  const base = next ?? current;

  if (isQuestionNote(message.meta)) {
    if (isOpenQuestion(message.meta) && message.content) {
      // the newest open question wins; the same one again is not a change
      if (current.question_id === message.id) return next ? withRow(board, index, next) : null;
      if (current.question_at && current.question_at > message.created_at) return next ? withRow(board, index, next) : null;
      next = { ...base, question: message.content, question_id: message.id, question_at: message.created_at };
    } else if (current.question_id === message.id) {
      next = { ...base, question: null, question_id: null, question_at: null };
    }
  } else if (isDeclineNote(message.meta) && message.content && message.content !== current.decline_reason) {
    next = { ...base, decline_reason: message.content, suggestion: suggestionOf(message.meta) };
  } else if (metaOf(message.meta).time_request === true) {
    // a request opens (insert) or is answered (its update); the newest open one wins
    if (isOpenTimeRequest(message.meta)) {
      const request = timeRequestOf({ ...message, sender_id: message.sender_id ?? null });
      if (request && (!current.time_request || current.time_request.at <= request.at) && current.time_request?.id !== request.id) {
        next = { ...base, time_request: request };
      }
    } else if (current.time_request?.id === message.id) {
      next = { ...base, time_request: null };
    }
  } else if (isNudge(message.meta) && message.created_at !== current.nudged_at) {
    next = { ...base, nudged_at: message.created_at };
  } else if (isPartialReport(message.meta) && !current.partial) {
    next = { ...base, partial: true };
  } else if (metaOf(message.meta).rework_comment === true && message.content?.trim() && message.content.trim() !== current.rework_comment) {
    // the words come with the return itself: the card says them as soon as the task turns to rework (D-173)
    next = { ...base, rework_comment: message.content.trim() };
  }

  if (!next) return null;
  return withRow(board, index, next);
}

function withRow(board: readonly BoardTask[], index: number, row: BoardTask): BoardTask[] {
  const copy = [...board];
  copy[index] = row;
  return copy;
}

/* -------------------------------------------------------------------------- */
/* What the assistant says                                                     */
/* -------------------------------------------------------------------------- */

export type SpeechTone = "danger" | "warn" | "ok" | "muted";

/**
 * `source` marks a phrase that is not about a task — a tap on it opens no thread.
 * `message` marks a word in a task's thread, as opposed to a change of the task itself:
 * the employee's thought opens «Сообщения» for it, not «Дела» (D-110).
 */
export type Phrase = { text: string; tone: SpeechTone; source?: "ether" | "calendar" | "errand"; message?: true; kind?: BoardEventKind };

/**
 * What happened to a task on the board, as the director's face plays it (tasks/020): the text
 * says it in words, the kind picks the face's act. The director's own steps are here too — a tap
 * on «Принять» lands in the board like a change from another phone.
 */
export type BoardEventKind =
  | "new"
  | "accepted"
  | "handed"
  | "declined"
  | "done"
  | "rework"
  | "revoked"
  | "resent"
  | "question"
  | "answered"
  | "message"
  | "moved"
  | "passed"
  // «Отменить» on the director's own tap (D-139): the board coming back is not news
  | "undone";

/** The assignee as the director calls them — first name, nominative, never declined; «Ерлан Б.» beside a namesake (D-146). */
export function whoOf(task: Pick<BoardTask, "assignee">): string {
  return shortName(task.assignee?.full_name) || "Без исполнителя";
}

const QUESTION_MAX = 80;

function shortQuestion(words: string): string {
  const clean = words.trim();
  return clean.length > QUESTION_MAX ? `${clean.slice(0, QUESTION_MAX - 1).trimEnd()}…` : clean;
}

/**
 * One phrase for one change of one task — the assistant comments on what just
 * happened, the tile shows the state. Every verb agrees with «задача», never with
 * the person («задача сдана», not «Марат сдал»): names give no gender. `delegate` — the order's
 * live subtask (`delegatesByParent`): taken in work by passing it down is «делегирована», not «принята».
 */
export function describeChange(
  prev: BoardTask | undefined,
  next: BoardTask | undefined,
  now: Date,
  meId: string,
  delegate?: Pick<TaskWithPeople, "assignee"> | null,
): Phrase | null {
  if (!prev && !next) return null;
  if (!prev && next) {
    if (!isOnBoard(next.status)) return null;
    // a row that comes in already handed in or refused — a department's task whose branch has nobody
    // heading it reaches the director at that moment (D-224) — is news of that, not of a new order
    if (next.status === "pending_review" || next.status === "declined") return describeChange({ ...next, status: "accepted" }, next, now, meId);
    return { text: `${whoOf(next)}: новая задача ${quoteTitle(next.title)}`, tone: "muted", kind: "new" };
  }
  if (prev && !next) return null; // pruned after its goodbye — the goodbye was said on the status change
  const before = prev!;
  const after = next!;
  const who = whoOf(after);
  const title = quoteTitle(after.title);

  if (after.status !== before.status) {
    switch (after.status) {
      case "accepted":
      case "in_progress": {
        if (!delegate) return { text: `${who}: задача ${title} принята в работу`, tone: "muted", kind: "accepted" };
        const doer = shortName(delegate.assignee?.full_name);
        return { text: `${who}: задача ${title} делегирована${doer ? `, делает ${doer}` : ""}`, tone: "muted", kind: "accepted" };
      }
      case "pending_review":
        return { text: `${who}: задача ${title} сдана, на проверке`, tone: "ok", kind: "handed" };
      case "declined": {
        const reason = after.decline_reason ? `: ${lowerFirst(after.decline_reason.trim())}` : "";
        const suggested = after.suggestion ? ` · предлагает: ${shortName(after.suggestion.name)}` : "";
        return { text: `${who} не может ${title}${reason}${suggested}`, tone: "warn", kind: "declined" };
      }
      case "done":
        return { text: `Принято: ${title}`, tone: "ok", kind: "done" };
      case "rework":
        return { text: `${who}: задача ${title} на доработке`, tone: "warn", kind: "rework" };
      case "revoked":
        return { text: `Задача ${title} отозвана`, tone: "muted", kind: "revoked" };
      case "sent":
        return before.status === "declined"
          ? { text: `${who}: задача ${title} отправлена снова`, tone: "muted", kind: "resent" }
          : { text: `${who}: новая задача ${title}`, tone: "muted", kind: "new" };
      default:
        return null;
    }
  }
  if (after.status === "declined" && after.decline_reason && after.decline_reason !== before.decline_reason) {
    const suggested = after.suggestion ? ` · предлагает: ${shortName(after.suggestion.name)}` : "";
    return { text: `${who} не может ${title}: ${lowerFirst(after.decline_reason.trim())}${suggested}`, tone: "warn", kind: "declined" };
  }
  if (after.time_request && after.time_request.id !== before.time_request?.id && after.time_request.senderId !== meId) {
    return { text: `${who} просит срок по ${title}: ${untilWords(after.time_request.proposed, now)}`, tone: "warn", kind: "question" };
  }
  if (after.question && after.question_id !== before.question_id) {
    return { text: `${who} спрашивает по ${title}: «${shortQuestion(after.question)}»`, tone: "warn", kind: "question" };
  }
  if (!after.question && before.question) {
    return { text: `${who}: вопрос по ${title} закрыт`, tone: "muted", kind: "answered" };
  }
  if (hasUnread(after, meId) && after.last_message!.id !== before.last_message?.id && after.last_message!.id !== after.question_id) {
    const words = messageOf(after, meId) ?? "";
    return { text: `${who} пишет по ${title}: «${shortQuestion(words)}»`, tone: "warn", kind: "message" };
  }
  if (after.deadline !== before.deadline) {
    const when = after.deadline ? `до ${humanAqtobe(new Date(after.deadline), now)}` : "без срока";
    return { text: `${who}: задача ${title} ${when}`, tone: "muted", kind: "moved" };
  }
  if (after.assignee_id !== before.assignee_id) {
    return { text: `Задача ${title} передана: ${who}`, tone: "muted", kind: "passed" };
  }
  return null;
}

/**
 * Every change between two boards, in board order — the last one is what the assistant says.
 * `undone` — a task whose tap the director has just taken back (D-139): its row coming back
 * («сдана» again, a deleted one reappearing as «новая») is said as what it is — «Отменено».
 * `delegates` — the live subtasks of the whole board by their order (`delegatesByParent`): a screen that
 * speaks of a part of the board (the director's own lane, D-224) hands them in; by default `next`'s own.
 */
export function describeChanges(
  prev: readonly BoardTask[],
  next: readonly BoardTask[],
  now: Date,
  meId: string,
  undone?: (taskId: string) => boolean,
  delegates?: ReadonlyMap<string, Pick<TaskWithPeople, "assignee">>,
): Phrase[] {
  const before = new Map(prev.map((task) => [task.id, task]));
  const live = delegates ?? delegatesByParent(next);
  const phrases: Phrase[] = [];
  for (const task of next) {
    const was = before.get(task.id);
    if (undone?.(task.id) && (!was || was.status !== task.status)) {
      phrases.push({ text: `Отменено: ${quoteTitle(task.title)}`, tone: "muted", kind: "undone" });
      continue;
    }
    const phrase = describeChange(was, task, now, meId, live.get(task.id));
    if (phrase) phrases.push(phrase);
  }
  return phrases;
}

export function toBriefTask(task: BoardTask): BriefTask {
  return {
    id: task.id,
    title: task.title,
    deadline: task.deadline,
    assignee: task.assignee?.full_name ? shortName(task.assignee.full_name) : null,
    assigneeId: task.assignee_id,
    taken: task.status !== "sent",
  };
}

/**
 * What the assistant says on opening (and on a tap on its face): the greeting and
 * where things stand — the verdict when something needs the director, the quiet line
 * with what is in work otherwise.
 */
export function openingLine(lanes: Lanes, now: Date, directorName: string, noPush?: ReadonlySet<string>): Phrase {
  const counts = countsOf(lanes);
  const hello = greeting(now, directorName);
  if (counts.attention === 0) {
    // the calm lane may still hold what needs the director — an order untaken for half an hour,
    // pushes that do not reach, a deadline within the hour: the one verdict says it, not «тихо»
    const verdict = attentionOf(lanes.work, { now, noPush, reasons: new Map() });
    if (!verdict.ok && verdict.words) return { text: `${hello} ${verdict.words}.`, tone: "warn" };
    const open = [...lanes.work].map(toBriefTask);
    return { text: `${hello} ${quietLine(open, now)}`, tone: "ok" };
  }
  // a question is a question; a report or a word in the thread is a message (D-139)
  const asks = lanes.question.filter(isAsk).length;
  const line = verdict({ overdue: counts.overdue, declined: counts.declined, questions: asks, messages: counts.question - asks, review: counts.review });
  return { text: `${hello} ${line.text}.`, tone: line.tone };
}

/** A title quoted the assistant's way — for sheets and toasts of the deck. */
export const quoteTitleOf = quoteTitle;

/** The short lane word on a tile, lower case, in the SHORT_STATUS voice. */
export const LANE_WORD: Record<Lane, string> = {
  overdue: "просрочена",
  declined: "отказ",
  question: "сообщение",
  review: "на проверке",
  work: "в работе",
};

/** «В работе · 6 задач» — the collapsed row of the calm lane. */
export function workRowLabel(count: number): string {
  return `В работе · ${count} ${pluralRu(count, ["задача", "задачи", "задач"])}`;
}
