"use client";

import Link from "next/link";

import { ReactionBar } from "@/components/points/ReactionBar";
import { DeliveryStatus } from "@/components/tasks/DeliveryStatus";
import { WordBubble } from "@/components/tasks/detail/WordBubble";
import { Note, RevokedNote } from "@/components/tasks/TaskNotes";
import { Button } from "@/components/ui/Button";
import { humanAqtobe } from "@/lib/ai/time";
import { shortName } from "@/lib/people/names";
import { hasUnread, type BoardTask } from "@/lib/pulse/board";
import { isStaleUnaccepted } from "@/lib/tasks/attention";
import { RELAY_SHORT, relayDetail, relayOf, relayTone, type RelayReader } from "@/lib/tasks/chain";
import { useSubtasks } from "@/lib/tasks/department-queries";
import { delegatedPath, handoffSteps, wordAuthorOf } from "@/lib/tasks/handoffs";
import { HANDOFF_CHOICE, outsideBranch } from "@/lib/tasks/head-view";
import { grantLabel, grantNote, type BoundOwner } from "@/lib/tasks/parent-deadline";
import { useDeadlineCeiling } from "@/lib/tasks/task-cache";
import { directorBylineParts, withTail, type Delegate } from "@/lib/tasks/issued";
import { BLIND_NUDGE_HINT, firstMoveOf, isWaiting, keysBesideCall, keysFor, type DeskAction, type DeskReason, type FirstMove } from "@/lib/tasks/reasons";
import { isWorking, untilWords, type Suggestion, type TimeRequest } from "@/lib/tasks/lifecycle";
import { REASON_TONE, REASON_WORD, statusWord, stepsOf } from "@/lib/tasks/overview";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { isOverdue, wordText } from "@/lib/tasks/status-text";
import { TONE_VAR, type Tone } from "@/lib/tasks/tone";
import { usePressGuard } from "@/lib/ui/pressGuard";

import { Icon, type IconName } from "../icons";
import { QuickAnswers } from "../director/QuickAnswers";
import { pathClockOf, TaskPath } from "../detail/TaskPath";
import { CardFoot, CardHead, CardShell } from "./TaskList";

/** On a card the verbs are short: «Передать» fits a third of a phone, «Переназначить» does not. */
const LABEL: Record<DeskAction, string> = {
  approve: "Принять",
  rework: "Доработать",
  answer: "Ответить",
  insist: "Настоять",
  reassign: "Передать",
  cancel: "Отменить",
  extend: "Срок",
  revoke: "Отозвать",
  sendNow: "Отправить",
  open: "Открыть",
  remove: "Удалить",
  grant: "Согласовать",
  retime: "Другой срок",
  keep: "Оставить прежний",
  handoff: "Передать",
  nudge: "Напомнить",
  reissue: "Выдать снова",
};

const ICON: Partial<Record<DeskAction, IconName>> = {
  approve: "check",
  rework: "rotate",
  insist: "send",
  reassign: "swap",
  extend: "clock",
  revoke: "undo",
  sendNow: "send",
  cancel: "x",
  remove: "x",
  grant: "check",
  retime: "clock",
  keep: "undo",
  handoff: "swap",
  nudge: "bell",
  reissue: "send",
};

/** What the keys need from the board row besides the status (D-128). */
export type CardFlags = { question?: boolean; request?: boolean; suggestion?: boolean };

/**
 * Everything the director may do with this task — the full row of TaskCard.tsx; the keys on
 * the card are the first three of it, «Ещё» holds the rest.
 */
export function allActionsFor(task: { status: TaskWithPeople["status"] }, { request = false, suggestion = false }: CardFlags = {}): DeskAction[] {
  switch (task.status) {
    case "pending_review":
      return ["approve", "rework", "revoke", "remove"];
    case "declined":
      return suggestion ? ["handoff", "insist", "reassign", "cancel", "remove"] : ["insist", "reassign", "cancel", "remove"];
    case "sent":
    case "accepted":
    case "in_progress":
    case "rework":
      // a request for time is answered, not reminded about (D-128)
      return request ? ["grant", "retime", "keep", "reassign", "revoke", "remove"] : ["extend", "nudge", "reassign", "revoke", "remove"];
    case "scheduled":
      return ["sendNow", "extend", "revoke", "remove"];
    case "done":
    case "revoked":
      return ["reissue", "remove"];
    default:
      return ["remove"];
  }
}

/**
 * The buttons of the open card: the keys of D-80 without «Открыть» (the thread has its own
 * link) and «Ответить» (a question has its own chips); a card left with one button takes
 * the next allowed action, so «Передать» stands next to «Продлить» on a question too. The
 * desk's buttons are these; the phone's list and the task's screen take `listKeysFor` and
 * `screenKeysFor` (D-187), where the deadline is pressed where it is said.
 */
export function cardKeysFor(task: TaskWithPeople, flags: CardFlags, now: Date): DeskAction[] {
  const keys: DeskAction[] = keysFor(task, {
    question: flags.question,
    request: flags.request,
    suggestion: flags.suggestion,
    overdue: isOverdue(task, now),
    waiting: isWaiting(task, now),
  }).filter((key) => key !== "open" && key !== "answer");
  for (const action of allActionsFor(task, flags)) {
    if (keys.length >= 2 || action === "remove") break;
    if (!keys.includes(action)) keys.push(action);
  }
  return keys;
}

/** A task the director may still move whose «when» is on the card: a deadline, or «срочно» (D-187). */
export function whenDoorOf(task: { status: TaskWithPeople["status"]; deadline: string | null; priority?: string | null }): boolean {
  const movable = task.status === "scheduled" || isWorking(task.status);
  return movable && (Boolean(task.deadline) || task.priority === "high");
}

/**
 * The phone's keys where the deadline has a door of its own (D-187): «Отозвать» lives in «Ещё»
 * / «⋯», a step away from a slip of the thumb; «Срок» leaves the row while the deadline can be
 * pressed where it is said — but for a late task, where a new date IS the move («Перенести»).
 * The move the task waits for stays first; the rest come in one order on every task
 * («Напомнить» before «Передать»), however the row was filled.
 */
function keysWithDoor(task: TaskWithPeople, flags: CardFlags, now: Date, door: boolean): DeskAction[] {
  const overdue = isOverdue(task, now);
  const off = (key: DeskAction) => key === "open" || key === "answer" || key === "revoke" || key === "remove" || (key === "extend" && door && !overdue);
  const row = keysFor(task, { question: flags.question, request: flags.request, suggestion: flags.suggestion, overdue, waiting: isWaiting(task, now) });
  const keys = row.filter((key) => !off(key));
  const all = allActionsFor(task, flags);
  for (const action of all) {
    if (keys.length >= 2) break;
    if (!off(action) && !keys.includes(action)) keys.push(action);
  }
  const lead = row[0] !== undefined && keys[0] === row[0] ? keys.slice(0, 1) : [];
  return [...lead, ...keys.slice(lead.length).sort((a, b) => all.indexOf(a) - all.indexOf(b))];
}

/** The open card of the phone's «Задачи»: the head's «when» is the door when there is one. */
export function listKeysFor(task: TaskWithPeople, flags: CardFlags, now: Date): DeskAction[] {
  return keysWithDoor(task, flags, now, whenDoorOf(task));
}

/** The task's own screen: its capsule is always the door (the director's empty slot included). */
export function screenKeysFor(task: TaskWithPeople, flags: CardFlags, now: Date): DeskAction[] {
  return keysWithDoor(task, flags, now, true);
}

/** On the task's own screen a late task's new date is a verb, not the noun of the list. */
export const SCREEN_LABEL: Partial<Record<DeskAction, string>> = { extend: "Перенести" };

/**
 * The loud button: only a move that closes the director's turn — accept, insist, grant, hand
 * over, send a held task now (D-129), or a late task's new date.
 */
export function isPrimaryKey(key: DeskAction, reason: DeskReason | null): boolean {
  return (
    key === "approve" ||
    key === "insist" ||
    key === "grant" ||
    key === "handoff" ||
    key === "sendNow" ||
    (key === "extend" && reason === "overdue")
  );
}

/**
 * The first key that carries its own words (D-128) — «Согласовать · до завтра 10:00»,
 * «Передать · Ерлан» — takes a row of its own; the rest share the row below. `ceiling` — a subtask's
 * bound (D-242): a request past it is «Согласовать срок…», which opens the choice and promises no date.
 */
export function wideLabelOf(key: DeskAction, request: TimeRequest | null, suggestion: Suggestion | null, now: Date, ceiling: string | null = null): string | null {
  if (key === "grant" && request) return grantLabel(request.proposed, ceiling, now);
  if (key === "handoff" && suggestion) return `Передать · ${shortName(suggestion.name)}`;
  return null;
}

/**
 * The buttons of a task — the same row on the card and on the task's own screen.
 * `reach` — the holder's pushes do not reach them (`firstMoveOf`): «Позвонить» takes the reminder's place and
 * stands first, or, with no number known, «Напомнить» stays with the honest line under it.
 */
export function DirectorKeys({
  keys: given,
  reason,
  request,
  suggestion,
  now,
  onPress,
  labels: screenLabels,
  reach = null,
  onlyIds = null,
  ceiling = null,
  size,
}: {
  keys: DeskAction[];
  reason: DeskReason | null;
  request: TimeRequest | null;
  suggestion: Suggestion | null;
  now: Date;
  onPress: (key: DeskAction) => void;
  /** A screen's own words for a key (the task's screen says «Перенести»). */
  labels?: Partial<Record<DeskAction, string>>;
  reach?: FirstMove;
  /** Whom the reader may give work to — a head's branch (D-222); absent — anybody (the director). */
  onlyIds?: ReadonlySet<string> | null;
  /** A subtask's bound: no later than its order's date, and whose the order is (D-242); null — none. */
  ceiling?: { at: string; owner: BoundOwner } | null;
  /** The home dashboard's keys (D-264): the leading key 52 px high, the rest 48, in the dashboard's radii — the size of the employee's keys there. */
  size?: "lg";
}) {
  const call = reach?.kind === "call" ? reach : null;
  const keys = call ? keysBesideCall(given) : given;
  // a key that took a pressed one's place — the next card's «Принять», «Выдать снова» — waits out the double tap (D-266)
  const guard = usePressGuard(keys.join());
  if (keys.length === 0 && !call) return null;
  // a colleague the head may not give work to: the key does not promise him — «Передать…» opens the choice (D-226)
  const outside = suggestion !== null && outsideBranch(suggestion, onlyIds) !== null;
  const labels = outside ? { ...screenLabels, handoff: HANDOFF_CHOICE } : screenLabels;
  const wide = !call && keys.length > 0 ? wideLabelOf(keys[0]!, request, outside ? null : suggestion, now, ceiling?.at ?? null) : null;
  // a request past the order's date: the key promised none, the date asked is said quietly beside it (D-242)
  const asked = request && keys.includes("grant") ? grantNote(request.proposed, ceiling?.at ?? null, now, ceiling?.owner) : null;
  const rest = wide ? keys.slice(1) : keys;
  const button = (key: DeskAction, index: number, label: string, cols: number) => {
    const primary = index === 0 && isPrimaryKey(key, reason);
    const danger = key === "remove" || key === "cancel";
    return (
      <Button
        key={key}
        data-testid={`task-action-${key}`}
        variant={primary ? "primary" : danger ? "ghost" : "secondary"}
        className={`!px-2 whitespace-nowrap ${size === "lg" ? (index === 0 ? "!min-h-[52px] !rounded-[16px] !text-[16px] !leading-[22px]" : "!min-h-[48px] !rounded-[14px] !text-[14px]") : "!text-[14px]"} ${danger ? "!text-danger/85" : ""}`}
        icon={cols < 3 && (cols === 1 || label.length <= 12) && ICON[key] ? <Icon name={ICON[key] as IconName} size={16} /> : undefined}
        onClick={() => onPress(key)}
      >
        {label}
      </Button>
    );
  };
  const cols = rest.length + (call ? 1 : 0);
  const grid = (list: DeskAction[], offset: number) => (
    <div className={`grid gap-2 ${cols === 3 ? "grid-cols-3" : cols === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
      {call ? (
        <Button
          key="call"
          data-testid="task-action-call"
          variant="secondary"
          className={`!px-2 whitespace-nowrap !text-[14px] ${size === "lg" ? "!min-h-[48px] !rounded-[14px]" : ""}`}
          icon={cols < 3 ? <Icon name="phone" size={16} /> : undefined}
          onClick={() => {
            window.location.href = `tel:${call.tel}`;
          }}
        >
          Позвонить
        </Button>
      ) : null}
      {list.map((key, index) => button(key, index + offset, key === "remove" ? "Удалить" : (labels?.[key] ?? LABEL[key]), cols))}
    </div>
  );
  return (
    <div className={`${size === "lg" ? "mt-3" : "mt-4"} flex flex-col gap-2`} {...guard}>
      {wide ? <div className="grid">{button(keys[0]!, 0, wide, 1)}</div> : null}
      {rest.length > 0 || call ? grid(rest, (wide ? 1 : 0) + (call ? 1 : 0)) : null}
      {asked ? (
        <p className="text-center text-[13px] leading-[18px] text-muted" data-testid="task-grant-note">
          {asked}
        </p>
      ) : null}
      {reach?.kind === "blind" ? (
        <p className="text-center text-[13px] leading-[18px] text-warn" data-testid="task-blind-nudge">
          {BLIND_NUDGE_HINT}
        </p>
      ) : null}
    </div>
  );
}

/** The director's notes of D-128 on a task: a request for time, «не всё», who took over, a reminder. */
export function LifecycleNotes({
  task,
  request,
  suggestion,
  partial,
  nudgedAt,
  now,
}: {
  task: TaskWithPeople;
  request: TimeRequest | null;
  suggestion: Suggestion | null;
  partial: boolean;
  nudgedAt: string | null;
  now: Date;
}) {
  return (
    <>
      {request ? (
        <Note tone="warn" icon={<Icon name="clock" size={15} />}>
          Просит срок {untilWords(request.proposed, now)}
          {request.words ? ` · «${request.words}»` : ""}
          {/* the old date to weigh the new one against; none — nothing to compare, the capsule says it */}
          {task.deadline ? <span className="text-muted"> · сейчас {humanAqtobe(new Date(task.deadline), now)}</span> : null}
        </Note>
      ) : null}
      {suggestion && task.status === "declined" ? (
        <Note tone="muted" icon={<Icon name="swap" size={15} />}>
          Предлагает передать: {suggestion.name}
        </Note>
      ) : null}
      {partial && task.status === "pending_review" ? (
        <Note tone="warn" icon={<Icon name="hand" size={15} />}>
          Сдано не всё — что осталось, в отчёте
        </Note>
      ) : null}
      {nudgedAt && isWorking(task.status) ? (
        <p className="mt-2 flex items-center gap-1.5 text-[13px] leading-4 text-muted" data-testid="nudged">
          <Icon name="bell" size={13} />
          Напомнили<span className="nums">{humanAqtobe(new Date(nudgedAt), now)}</span>
        </p>
      ) : null}
    </>
  );
}

/**
 * A card of the director's list. Closed: the state mark, the title, «when», who and the
 * state. Open: the description, the employee's question with one-tap answers, a refusal
 * or the last word of the thread, the four steps of the task, and up to three buttons —
 * the director moves the task without opening the thread (D-80 §3 kept).
 */
export function DirectorTaskCard({
  task,
  row,
  reason,
  meId,
  open,
  now,
  onToggle,
  onAction,
  onAnswer,
  onMore,
  showPerson = true,
  reacted = false,
  canReact = false,
  pointsEnabled = false,
  noPush,
  phone = null,
  delegate = null,
  quiet = null,
  canRemove = true,
  vacant = null,
  groupHead = null,
  onlyIds = null,
  cardId,
  tail = null,
}: {
  task: TaskWithPeople;
  /** The board row: question, refusal reason, last word, read cursor. Closed tasks have none. */
  row: BoardTask | undefined;
  /** The head passed this task down (D-223): its live subtask — the stage «Делегирована» (D-269); its id opens it. */
  delegate?: (Delegate & { id?: string | null }) | null;
  reason: DeskReason | null;
  meId: string;
  open: boolean;
  now: Date;
  onToggle: () => void;
  onAction: (action: DeskAction, task: TaskWithPeople) => void;
  onAnswer: (task: TaskWithPeople, text: string | null, deadlineIso?: string) => void;
  /** «Ещё» with the keys the card already shows, so the sheet does not offer them twice */
  onMore: (task: TaskWithPeople, shown?: readonly DeskAction[]) => void;
  showPerson?: boolean;
  /** The director's reaction is on this task (D-133): the card wears a gold outline. */
  reacted?: boolean;
  /** The reaction row under the keys: handed in or accepted, or already reacted to. */
  canReact?: boolean;
  pointsEnabled?: boolean;
  /** Whose pushes do not reach them (`noPushIds`): the card turns amber and offers a call (`firstMoveOf`). */
  noPush?: ReadonlySet<string>;
  /** The holder's phone, when the company has it. */
  phone?: string | null;
  /**
   * The reader sees the task and does not run it — the director's order to a head's person on the
   * head's «Отдел» (D-222): this word by the name («от директора»), no keys, no «Ещё», no door.
   */
  quiet?: string | null;
  /** «Удалить» is the director's (D-222): a head's «Ещё» goes without it. */
  canRemove?: boolean;
  /** A department's task that waits for the director — nobody heads its branch (D-224): the department's name, said by the holder. */
  vacant?: string | null;
  /** The card stands under its department's row, which names the head (D-224): his own order says only the holder. */
  groupHead?: string | null;
  /** Whom the reader may give work to — a head's branch (D-222): a suggested colleague outside it is «Передать…»; absent — anybody. */
  onlyIds?: ReadonlySet<string> | null;
  /** The card's own id where the same task stands twice on a screen — its copy under «Отделы» (D-241); absent — the task's id. */
  cardId?: string;
  /** A quiet word after the people of the card — «от вас»: the director's own task standing in a department (D-241). */
  tail?: string | null;
}) {
  const question = row?.question ?? null;
  const request = row?.time_request && isWorking(task.status) ? row.time_request : null;
  // a subtask's request past its order's date is no one-press «Согласовать» (D-242)
  const ceiling = useDeadlineCeiling(task);
  // an open card says how the work went down, as the task's screen does (D-226): the newest subtask
  // whatever its state — the work accepted below is still «Делегирована» on the path, and its report
  // is its doer's. Read only while the card is open
  const subtasks = useSubtasks(task.id, open && !quiet);
  const lastSubtask = subtasks.data?.[0] ?? null;
  const suggestion = task.status === "declined" ? (row?.suggestion ?? null) : null;
  const flags: CardFlags = { question: Boolean(question), request: Boolean(request), suggestion: Boolean(suggestion) };
  const unread = row ? hasUnread(row, meId) : false;
  const keys = quiet ? [] : listKeysFor(task, flags, now);
  const reach = quiet ? null : firstMoveOf(task, keys, { noPush, phone });
  const more = quiet ? [] : allActionsFor(task, flags).filter((action) => !keys.includes(action) && (canRemove || action !== "remove"));
  const move: DeskAction = request ? "retime" : "extend";
  const whenDoor = !quiet && whenDoorOf(task)
    ? {
        label: task.deadline ? `Сдать ${humanAqtobe(new Date(task.deadline), now)}. Изменить` : "Срочно, время не названо. Назначить",
        onPress: () => onAction(move, task),
      }
    : null;
  const closed = task.status === "done" || task.status === "revoked";
  const last = row?.last_message ?? null;
  const lastText = last ? wordText(last) : "";
  const lastName = last ? wordAuthorOf(last, task, meId, subtasks.data ?? []) : "";
  // who gave it and who has it (D-222, D-224): «Асхат → Ерлан», «Ерлан · Склад · без руководителя» — in
  // parts, so a narrow row cuts the giver before the holder; null — the holder as always. A task passed
  // down names its holder only: who does the work is the stage's word (D-269)
  const byline = quiet ? `${shortName(task.assignee?.full_name) || "без исполнителя"} · ${quiet}` : withTail(directorBylineParts(task, delegate, vacant, groupHead, meId), task, tail);
  // «Делегирована» (D-269): the order's work is with somebody below — to the holder it is theirs to check
  // and solve, to whoever is above it is the holder's (`relayTone`)
  const relay = relayOf(task, delegate);
  const relayReader: RelayReader = task.assignee_id === meId ? "holder" : "above";
  const relayColour: Tone | null = relay ? relayTone(relay, relayReader, isOverdue(task, now)) : null;
  // the reader's own move on the order (a request for time) beats the stage; lateness is its red
  const relayWins = relay && (!reason || reason === "question" || reason === "overdue");
  // the queue's own word leads the row: «на проверке», «отказ», «просрочена» say what to do; a
  // question keeps the stage and adds its own flag; a task passed down is «делегирована · Ерлан» —
  // the step («в работе», «сдано · проверяет Марат») is the open card's: the closed row has no room for it
  const word = relayWins
    ? `${RELAY_SHORT} · ${relay.doer}`
    : reason && reason !== "question"
      ? REASON_WORD[reason]
      : statusWord(task, "director", now);
  // «не принята» is grey while it is fresh and amber once nobody has taken it for half an hour —
  // never the brand colour, which a client may have green (D-194); amber at once when the holder's
  // pushes do not reach them — nobody can tell them about it
  const stale = isStaleUnaccepted(task, now) || (task.status === "sent" && Boolean(noPush?.has(task.assignee_id)));
  const wordTone =
    relayWins && relayColour
      ? relayColour
      : reason && reason !== "question"
        ? REASON_TONE[reason]
        : task.status === "sent" && !isOverdue(task, now)
          ? stale
            ? "warn"
            : "muted"
          : undefined;
  // the card that opened by itself in a decided one's place: the rest of a double tap lands on nothing (D-266)
  const guard = usePressGuard(open);

  return (
    <CardShell
      id={cardId ?? task.id}
      open={open}
      closed={closed}
      onToggle={onToggle}
      testId="sent-task"
      status={task.status}
      headData={relay ? { "data-stage": "relay", "data-relay-step": relay.step } : undefined}
      reacted={reacted}
      whenDoor={whenDoor}
      guard={guard}
      head={
        <CardHead
          task={task}
          now={now}
          open={open}
          person={showPerson ? (task.assignee?.full_name ?? "без исполнителя") : null}
          word={word}
          wordTone={wordTone}
          question={Boolean(question)}
          unread={unread && !question}
          closed={closed}
          attention={stale}
          glyphTone={relayWins ? relayColour : null}
          byline={byline}
        />
      }
    >
      <div className="pl-[34px]">
        {task.body ? <p className="whitespace-pre-line text-[15px] leading-[21px] text-text/85">{task.body}</p> : null}

        {question ? (
          <div className={task.body ? "mt-3" : ""}>
            <Note tone="warn" icon={<Icon name="question" size={15} />}>
              «{question}»
            </Note>
            <QuickAnswers
              question={question}
              deadline={task.deadline}
              now={now}
              onAnswer={(answer) => onAnswer(task, answer.text, answer.deadlineIso)}
              onWords={() => onAnswer(task, null)}
            />
          </div>
        ) : null}

        {task.status === "declined" ? (
          <Note tone="danger" icon={<Icon name="hand" size={15} />}>
            Отказ{row?.decline_reason ? `: ${row.decline_reason}` : ""}
          </Note>
        ) : null}
        {task.status === "rework" ? (
          <Note tone="redo" icon={<Icon name="rotate" size={15} />}>
            На доработке — ждём новый отчёт
          </Note>
        ) : null}
        {task.status === "revoked" ? <RevokedNote task={task} /> : null}
        <LifecycleNotes task={task} request={request} suggestion={suggestion} partial={Boolean(row?.partial)} nudgedAt={row?.nudged_at ?? null} now={now} />

        {last && lastText && !question && !request ? <WordBubble name={lastName} text={lastText} at={last.created_at} now={now} unread={unread} brief /> : null}

        {/* the step of «Делегирована» (D-269): who does the work and where it stands — a tap opens the subtask */}
        {relay && relayColour ? (
          <RelayRow
            text={relayDetail(relay, relayReader, task.assignee?.full_name)}
            tone={relayColour}
            step={relay.step}
            href={delegate?.id ? `/tasks/${delegate.id}` : null}
            className={task.body || question || last ? "mt-3" : ""}
          />
        ) : null}
      </div>

      <div className="mt-4">
        {/* the date is the head's; the steps say how much of the time is gone (D-187) */}
        <TaskPath
          {...delegatedPath(stepsOf(task, now), lastSubtask || delegate ? handoffSteps({ delegate: lastSubtask ?? delegate, holder: task.assignee?.full_name ?? null, reader: relayReader }) : [])}
          now={now}
          clock={pathClockOf(task, now)}
          relay={relayColour}
        />
      </div>

      {/* D-32: until it is accepted, the push receipt in words — «не открывал с 9:14» */}
      {task.status === "sent" && !quiet ? (
        <div className="-mt-0.5 flex justify-center">
          <DeliveryStatus taskId={task.id} status={task.status} assigneeId={task.assignee_id} onSendNow={() => onAction("sendNow", task)} />
        </div>
      ) : null}

      <DirectorKeys
        keys={keys}
        reason={reason}
        request={request}
        suggestion={suggestion}
        now={now}
        onPress={(key) => onAction(key, task)}
        labels={whenDoor ? SCREEN_LABEL : undefined}
        reach={reach}
        onlyIds={onlyIds}
        ceiling={ceiling}
      />

      {canReact ? <ReactionBar taskId={task.id} pointsEnabled={pointsEnabled} className="mt-3" /> : null}

      <CardFoot
        href={`/tasks/${task.id}`}
        extra={
          more.length > 0 ? (
            <button
              type="button"
              onClick={() => onMore(task, keys)}
              data-testid="task-more"
              className="flex min-h-[40px] items-center gap-1.5 rounded-[10px] px-2 text-[14px] font-semibold text-muted transition-colors duration-[120ms] active:bg-white/[0.05]"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <circle cx="5.5" cy="12" r="1.7" />
                <circle cx="12" cy="12" r="1.7" />
                <circle cx="18.5" cy="12" r="1.7" />
              </svg>
              Ещё
            </button>
          ) : null
        }
      />
    </CardShell>
  );
}

/**
 * The step of the stage «Делегирована» in a row of its own (D-269): «Ерлан · в работе», «Ерлан · сдано ·
 * проверяет Марат», in the stage's colour (`relayTone`) — on the open card of the list and on the task's
 * screen, in the place of the holder's keys. `href` — the subtask, when it exists: a tap opens it (the
 * head decides there); null while the delegation is still in its «Отменить» window.
 */
export function RelayRow({
  text,
  tone,
  step,
  href,
  className = "",
  testId = "card-relay",
  dataStage,
}: {
  text: string;
  tone: Tone;
  step: string;
  href: string | null;
  className?: string;
  testId?: string;
  dataStage?: string;
}) {
  const color = TONE_VAR[tone];
  const box = `${className} flex min-h-[44px] w-full items-center gap-2 rounded-[12px] border px-3 text-[14px] font-medium`;
  const style = { color, borderColor: `color-mix(in srgb, ${color} 32%, transparent)`, background: `color-mix(in srgb, ${color} 7%, transparent)` };
  const inner = (
    <>
      <Icon name="swap" size={16} />
      <span className="min-w-0 flex-1 truncate text-left">{text}</span>
      {href ? <Icon name="open" size={14} /> : null}
    </>
  );
  return href ? (
    <Link href={href} className={`${box} transition-colors duration-[120ms] active:bg-surface-2`} style={style} data-testid={testId} data-stage={dataStage} data-relay-step={step} data-tone={tone}>
      {inner}
    </Link>
  ) : (
    <p className={box} style={style} data-testid={testId} data-stage={dataStage} data-relay-step={step} data-tone={tone}>
      {inner}
    </p>
  );
}

export { LABEL as ACTION_LABEL, ICON as ACTION_ICON };
