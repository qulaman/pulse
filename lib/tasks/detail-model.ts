import { isStaleUnaccepted } from "./attention";
import { aboveLabel, aboveOf, aboveTone, checkWords, RELAY_LABEL, relayDetail, relayOf, relayTone, type Above, type Relay, type RelayReader } from "./chain";
import { canDelegate, NO_REACH, runsTask, type Reach } from "./department";
import { aboveSteps, delegatedAtOf, handoffSteps, passedByHolderOf, passedFromOf, type HandoffStep, type SubtaskTimes } from "./handoffs";
import { holderByline, runnerOf, STAGE_WORD } from "./issued";
import { handedInPartly, IN_HAND, isWorking, lastNudgeAt, latestSuggestion, latestTimeRequest, metaOf, TO_DO, type Suggestion, type TimeRequest } from "./lifecycle";
import { REASON_TONE, REASON_WORD, reasonFor, statusWord } from "./overview";
import type { TaskMessage, TaskWithPeople } from "./query-core";
import type { DeskReason } from "./reasons";
import { isOverdue, reworkCommentOf, spokenOf, unreadWordOf, type TaskStatus } from "./status-text";
import { latestDeclineReason, latestOpenQuestion, messageFlags, messageState, type MessageState } from "./thread";
import { deadlineToneOf, toneOf, type Tone } from "./tone";

/** The newest deadline change the reader has not seen yet: the capsule rolls from `from` (D-187). */
function deadlineNewsOf(messages: readonly TaskMessage[] | undefined, readerId: string, seenSeq: number | null): { from: string | null } | null {
  for (let index = (messages?.length ?? 0) - 1; index >= 0; index -= 1) {
    const message = messages![index]!;
    if (seenSeq !== null && message.seq <= seenSeq) return null;
    const meta = message.meta && typeof message.meta === "object" && !Array.isArray(message.meta) ? (message.meta as Record<string, unknown>) : {};
    if (message.type !== "system" || meta.deadline_changed !== true || message.sender_id === readerId) continue;
    return { from: typeof meta.old_deadline === "string" ? meta.old_deadline : null };
  }
  return null;
}


/**
 * The report of the person who did a passed-down task (D-223): `transition_task` copies the subtask's
 * last report into the head's task under its author's name with `meta.from_task`. The newest one of
 * the current handover — a report of an earlier round, before a return, is history.
 */
function upReportOf(messages: readonly TaskMessage[] | undefined, completedAt: string | null): TaskMessage | null {
  const since = completedAt ? new Date(completedAt).getTime() - 60_000 : Number.NEGATIVE_INFINITY;
  for (let index = (messages?.length ?? 0) - 1; index >= 0; index -= 1) {
    const message = messages![index]!;
    const meta = metaOf(message.meta);
    if (meta.from_task && meta.report === true && new Date(message.created_at).getTime() >= since) return message;
  }
  return null;
}

/**
 * A question the employee asked and nobody has answered — their own words, waiting; with where the
 * row is: on the server, still on its way, or failed — «ждёт ответа» is said of a sent one only (D-266).
 */
function openQuestionOf(messages: readonly TaskMessage[] | undefined, senderId: string): { text: string; state: MessageState } | null {
  for (let index = (messages?.length ?? 0) - 1; index >= 0; index -= 1) {
    const message = messages![index]!;
    const flags = messageFlags(message);
    if (flags.isQuestion && !flags.answered && message.sender_id === senderId && message.content) return { text: message.content, state: messageState(message) };
  }
  return null;
}

/** The live subtask of a task passed down (D-223), or the one still in its «Отменить» window. */
export type DetailDelegate = { id: string | null; status: TaskStatus; assignee?: { full_name: string } | null };

/** Where the work of a task passed down is (D-223): who does it, at which stage of the one ladder (D-194). */
export type Doing = {
  /** the subtask's id — null while the tap is still in its window and the server has not made it */
  id: string | null;
  name: string;
  /** «поручено», «в работе», «на проверке», «отказ» — the subtask's stage */
  stage: string;
  status: TaskStatus;
};

/**
 * What the holder of the task presses (principle 2, three at most): the employee's keys — «Принял /
 * Уточнить / Не могу»; a head's — «Принял / Делегировать / Не могу» (D-223, D-226), «Уточнить» and «Передать» a step away in
 * «⋯»; none while the work is passed down — the row of the person doing it stands there instead.
 */
export type HolderKeys = "employee" | "head" | null;

/**
 * The order passed down, as its reader sees it (D-269): «Делегирована» and where the work stands —
 * «Ерлан · в работе», «Ерлан · сдано · ждёт вашей проверки» to the holder, «… · проверяет Марат» above.
 */
export type DetailRelay = Relay & { reader: RelayReader; detail: string; tone: Tone };

export type TaskDetailModel = {
  /** The reader is the director: what only the director has — reactions, «Удалить», the wall. */
  isDirector: boolean;
  /**
   * The reader runs this task (D-222): the director any task, a head their department's — accepts,
   * returns, recalls, moves the deadline, answers. A head reading the director's order to their
   * person only reads (`can_run_task()` in SQL is the right itself).
   */
  runs: boolean;
  /** The holder's keys, when the reader holds the task. */
  holderKeys: HolderKeys;
  /** The work is passed down: who does it now (D-223) — for the head holding it and for the director. */
  doing: Doing | null;
  /** The stage «Делегирована» of that work (D-269); null — nobody below does it, or the order is out of its holder's hands. */
  relay: DetailRelay | null;
  /**
   * The doer's own subtask their head accepted while the order above is open (D-269, `aboveOf`): not
   * closed for them — «Ждёт проверки директора», or «Возвращена на доработку»; no keys.
   */
  above: Above | null;
  /** «от Марата» — who gave a department's task, said to its holder (D-222); null — the name as always. */
  fromWords: string | null;
  /** The report of the person who did the work, copied up from the subtask (`meta.from_task`): over «Принять». */
  upReport: TaskMessage | null;
  /** Who the work went to and when (D-226): «Делегировано Стасу · 11:49», «Стас · принято · 11:52», «Передано Айгуль · …» — under the path. */
  handoffs: HandoffStep[];
  /** The new task of a pass: «передано от Марата» by the giver's name (D-226); null — not passed on by its holder. */
  passedFrom: { name: string; at: string } | null;
  /** The assignee reading their own order: who and when are said once, at the top (D-173). */
  mine: boolean;
  /** The employee's open question — the director answers it on the screen. */
  question: string | null;
  declineReason: string | null;
  /** The reader's own question, still unanswered (not the director). */
  myQuestion: string | null;
  /** Where that question is: «sent» waits for the answer, «pending» is on its way, «failed» did not go (D-266). */
  myQuestionState: MessageState | null;
  overdue: boolean;
  /** D-128: a request for time, a suggested colleague, «не всё», the last reminder — from the thread. */
  request: TimeRequest | null;
  suggestion: Suggestion | null;
  partial: boolean;
  nudgedAt: string | null;
  /** A recalled task that had been refused first keeps the refusal on its way (D-142). */
  declinedAt: string | null;
  /** The director's move on this task, if it waits for one. */
  reason: DeskReason | null;
  /** What to fix, in the director's words — the assignee's screen of a returned task. */
  reworkComment: string | null;
  /** The other side's word the reader has not seen yet (D-173); null while the cursor is asked for. */
  waiting: { message: TaskMessage; unread: boolean } | null;
  /** The stage as this reader needs it: the director's move by its name, else the state. */
  tone: Tone;
  word: string;
  /** History for this reader: «when» is the closing time, the alarm goes. */
  closed: boolean;
  /** Urgent and nobody named a time — the flag is all the «when» this task has. */
  urgentNow: boolean;
  deadlineTone: Tone;
  /**
   * What a tap on the deadline capsule does (D-187): the director moves it (`extend`, or `retime`
   * while the employee asks for time — the same sheet answers the request), the assignee asks for
   * more time on work in hand; null — the capsule only says.
   */
  deadlineMove: "extend" | "retime" | "ask" | null;
  /** The deadline moved since the assignee last read the task: the capsule rolls from the old one. */
  deadlineNews: { from: string | null } | null;
  /**
   * The people under the title, with no word for either (D-187): who gave the order when it was
   * not the reader, who does it when the reader is not the one doing it.
   */
  from: string | null;
  to: string | null;
  /** The director's words were spoken, not typed. */
  spoken: boolean;
  /** How many words, photos and recordings the conversation holds (not its status lines). */
  talk: number;
};

/**
 * Everything the task's own screen (D-87) derives from the task, its thread and the reader, in
 * one pure step, so the screen only draws it. `seenAtOpen` — the reader's read cursor as it stood
 * when the screen opened (`useSeenAtOpen`): `undefined` while it is still asked for.
 */
export function taskDetailModel(
  task: TaskWithPeople,
  messages: readonly TaskMessage[] | undefined,
  reader: { role: string; userId: string },
  now: Date,
  seenAtOpen: number | null | undefined,
  {
    noPush,
    reach = NO_REACH,
    delegate = null,
    lastSubtask = null,
  }: {
    /** whose pushes do not reach them (`noPushIds`): their new task is amber at once */
    noPush?: ReadonlySet<string>;
    /** what the reader reaches when heading a department (`useMyBranch`): the departments run, the people passed to */
    reach?: Reach;
    /** the live subtask of this task (`delegatesByParent`), or the one in its «Отменить» window */
    delegate?: DetailDelegate | null;
    /** the newest subtask whatever its state — its times say how the delegation went (D-226) */
    lastSubtask?: SubtaskTimes | null;
  } = {},
): TaskDetailModel {
  const isDirector = reader.role === "director";
  const who = { userId: reader.userId, role: reader.role as Parameters<typeof runsTask>[1]["role"] };
  const runs = runsTask(task, who, reach);
  // a manager opening a subordinate's task and the director keep «О задаче» whole
  const mine = !isDirector && task.assignee_id === reader.userId;
  const question = latestOpenQuestion(messages);
  const myQuestion = runs ? null : openQuestionOf(messages, reader.userId);
  const overdue = isOverdue(task, now);
  const request = isWorking(task.status) ? latestTimeRequest(messages) : null;
  const reason = runs ? reasonFor(task, question, now, Boolean(request)) : null;
  // the doer's accepted work is not history while the order above is open (D-269)
  const above = mine ? aboveOf(task) : null;
  const closed = !above && (task.status === "done" || task.status === "revoked" || (!runs && task.status === "declined"));
  const stage = reason && reason !== "question" ? reason : null;
  // the work passed down: the head's own keys step aside while somebody of the branch does it (D-223)
  const doing: Doing | null = delegate
    ? { id: delegate.id, name: delegate.assignee?.full_name ?? "", stage: STAGE_WORD[delegate.status], status: delegate.status }
    : null;
  // «Делегирована»: the holder reads it as theirs to check and solve, whoever is above as the holder's (D-269)
  const passedDown = relayOf(task, delegate);
  const relayReader: RelayReader = mine ? "holder" : "above";
  const relay: DetailRelay | null = passedDown
    ? {
        ...passedDown,
        reader: relayReader,
        detail: relayDetail(passedDown, relayReader, task.assignee?.full_name),
        tone: relayTone(passedDown, relayReader, overdue),
      }
    : null;
  // a move the reader has to make on the order itself (a request for time) beats the stage; lateness
  // is the stage's own red
  const relayWins = relay && (!stage || stage === "overdue");
  const passable = mine && canDelegate(task, who, reach.people.size > 0, Boolean(delegate));
  const holderKeys: HolderKeys = !mine || doing || above ? null : passable ? "head" : "employee";

  return {
    isDirector,
    runs,
    holderKeys,
    doing,
    relay,
    above,
    fromWords: mine ? holderByline(task) : null,
    upReport: runs && task.status === "pending_review" ? upReportOf(messages, task.completed_at) : null,
    handoffs: [
      ...handoffSteps({
        delegate: lastSubtask,
        delegatedAt: lastSubtask ? delegatedAtOf(messages, lastSubtask.id) : null,
        holder: task.assignee?.full_name ?? null,
        reader: relayReader,
        passed: task.status === "revoked" && task.passed_to ? passedByHolderOf(messages, task) : null,
        passedFrom: passedFromOf(messages),
      }),
      // the doer's accepted work: who accepted it and who checks the order above now (D-269)
      ...(above ? aboveSteps(task) : []),
    ],
    passedFrom: passedFromOf(messages),
    mine,
    question,
    declineReason: latestDeclineReason(messages),
    myQuestion: myQuestion?.text ?? null,
    myQuestionState: myQuestion?.state ?? null,
    overdue,
    request,
    suggestion: task.status === "declined" ? latestSuggestion(messages) : null,
    partial: handedInPartly(task, messages),
    nudgedAt: lastNudgeAt(messages),
    declinedAt:
      task.status === "revoked"
        ? ([...(messages ?? [])].reverse().find((message) => messageFlags(message).declineReason)?.created_at ?? null)
        : null,
    reason,
    // D-173: what the reader has to read stands at the top, where the eye lands — the return's
    // reason in the director's words, and the other side's word they have not seen yet
    reworkComment: !runs && task.status === "rework" ? reworkCommentOf(messages) : null,
    // `undefined` — the cursor is still being asked for (a cold open): the word waits for it
    // work the assignee still holds: a word from the director on it waits for them (D-173)
    waiting: mine && IN_HAND.includes(task.status) && seenAtOpen !== undefined ? unreadWordOf(messages, reader.userId, seenAtOpen) : null,
    // the holder reads a new task and a return in their own colours (`mine`); to the one who runs it a
    // new task is amber once nobody has taken it for half an hour, or at once when the holder's pushes
    // do not reach them
    tone: relayWins
      ? relay.tone
      : above
        ? aboveTone(above)
        : stage
          ? REASON_TONE[stage]
          : toneOf(task.status, overdue, { mine: mine && !doing && !runs, attention: runs && (isStaleUnaccepted(task, now) || Boolean(noPush?.has(task.assignee_id))) }),
    word: relayWins
      ? RELAY_LABEL
      : above
        ? aboveLabel(above)
        : stage
          ? REASON_WORD[stage]
          : // handed-in work waits for whoever runs it: the head, or the director (D-269, table 1.2)
            mine && !runs && task.status === "pending_review"
            ? checkWords(runnerOf(task))
            : statusWord(task, runs ? "director" : "employee", now),
    closed,
    urgentNow: !task.deadline && task.priority === "high" && !closed && !above,
    deadlineTone: deadlineToneOf(task, now),
    // the director may still move a deadline not handed in, not closed (D-187)
    deadlineMove: runs
      ? TO_DO.includes(task.status)
        ? request
          ? "retime"
          : "extend"
        : null
      : mine && task.deadline && isWorking(task.status) && !request && !doing
        ? "ask"
        : null,
    // `undefined` — the cursor is still asked for: no news until it is known
    deadlineNews: mine && seenAtOpen !== undefined && task.deadline && isWorking(task.status) ? deadlineNewsOf(messages, reader.userId, seenAtOpen) : null,
    from: task.author_id === reader.userId ? null : (task.author?.full_name ?? null),
    to: mine ? null : (task.assignee?.full_name ?? null),
    spoken: spokenOf(task),
    talk: (messages ?? []).filter((message) => message.type !== "status_change" && message.type !== "system").length,
  };
}
