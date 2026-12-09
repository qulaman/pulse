"use client";

import { PassedReactionNote, ReactionBadge } from "@/components/points/ReactionBar";
import { AudioOriginal } from "@/components/tasks/AudioOriginal";
import { WordBubble } from "@/components/tasks/detail/WordBubble";
import { Note, RevokedNote, TimeRequestNote, TranscriptSpoiler } from "@/components/tasks/TaskNotes";
import { humanAqtobe } from "@/lib/ai/time";
import { shortName } from "@/lib/people/names";
import { hasUnread, type BoardTask } from "@/lib/pulse/board";
import { bossText, delegateStage, holderByline, type Delegate } from "@/lib/tasks/issued";
import { moveWords, useMoveWay } from "@/lib/tasks/in-flight";
import { isWorking } from "@/lib/tasks/lifecycle";
import { statusWord } from "@/lib/tasks/overview";
import type { PassedReaction } from "@/lib/points/doer";
import type { ReactionCode } from "@/lib/points/reactions";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { TEXT, wordText } from "@/lib/tasks/status-text";
import { usePressGuard } from "@/lib/ui/pressGuard";

import { Icon } from "../icons";
import { EmployeeKeys, type EmployeeAction } from "./EmployeeKeys";
import { CardFoot, CardHead, CardShell } from "./TaskList";

/**
 * A card of «Мои дела». Closed: the state mark, the title, «when», who gave it, the state, «срочно» —
 * the same marks as the Лента card and the task's screen (D-194). Open: what the director wrote
 * and said (the recording and the words), a return for rework, the director's last word and the
 * buttons of FRONTEND «Состояние задачи → набор кнопок» (`EmployeeKeys`, principle 2) — nothing more
 * (D-194): the stages live on the task's own screen, one tap away.
 * A request still waiting is said on the card.
 */
export function EmployeeTaskCard({
  task,
  row,
  meId,
  open,
  now,
  onToggle,
  onAction,
  reaction = null,
  reactionPoints = null,
  passed = null,
  delegable = false,
  delegate = null,
}: {
  task: TaskWithPeople;
  row: BoardTask | undefined;
  meId: string;
  open: boolean;
  now: Date;
  onToggle: () => void;
  onAction: (action: EmployeeAction, task: TaskWithPeople) => void;
  /** The director's reaction to this task (D-133): a gold outline and a badge inside. */
  reaction?: ReactionCode | null;
  /** What it brought, when points are on. */
  reactionPoints?: number | null;
  /** The director's reaction on this task passed down (D-237): the doer's, said quietly — never the holder's badge. */
  passed?: PassedReaction | null;
  /** A head holding the task may delegate it (D-223, D-226): «Делегировать» in place of «Уточнить». */
  delegable?: boolean;
  /** The head passed it down: «делает Ерлан · в работе» in place of the keys (D-223). */
  delegate?: Delegate | null;
}) {
  const unread = row ? hasUnread(row, meId) : false;
  const closed = task.status === "done" || task.status === "revoked" || task.status === "declined";
  const last = row?.last_message ?? null;
  const lastText = last ? wordText(last) : "";
  const lastName = last ? (last.sender_id === meId ? "Вы" : (task.author?.full_name ?? "Директор")) : "";
  // my own request for time, still waiting for the director (D-128); a new task has none to wait on
  const request = row?.time_request && isWorking(task.status) && task.status !== "sent" ? row.time_request : null;
  const suggested = task.status === "declined" ? shortName(row?.suggestion?.name) : undefined;
  // a move the server has not answered yet: the card stands where the tap put it, and says it is on
  // its way — not «отказ отправлен» or «на проверке» before the server has it (D-266)
  const way = useMoveWay(task.id, task.status);
  const moving = way?.to ?? null;
  // on its way, waiting for the network, or for a server that said nothing in time
  const movingWords = moveWords(way);
  // the deadline of work in hand asks for more time from where it stands (D-187) — not while a
  // request already waits, and a new task's «возьму, но к …» is the same sheet
  const whenDoor =
    task.deadline && isWorking(task.status) && !row?.time_request
      ? { label: `Сдать ${humanAqtobe(new Date(task.deadline), now)}. Попросить больше времени`, onPress: () => onAction("time", task) }
      : null;
  // the next new task opens by itself where the accepted one stood: it takes no tap of the same drumming (D-266)
  const guard = usePressGuard(open);

  return (
    <CardShell
      id={task.id}
      open={open}
      closed={closed}
      onToggle={onToggle}
      guard={guard}
      testId="my-task"
      status={task.status}
      reacted={Boolean(reaction)}
      whenDoor={whenDoor}
      head={
        <CardHead
          task={task}
          now={now}
          open={open}
          // who gave it — the head of every card says it, as the Лента card and the task's screen do;
          // a department's task says «от Марата» (D-222)
          person={task.author?.full_name ?? null}
          byline={holderByline(task)}
          unread={unread}
          closed={closed}
          word={moving ? moveWords(way, true) : delegate ? (delegateStage(delegate) ?? statusWord(task, "employee", now)) : statusWord(task, "employee", now)}
          // the holder's own colours (the one map, lib/tasks/tone.ts): a new task blue, a return orange —
          // never the brand colour (D-194)
          wordTone={task.status === "sent" ? "fresh" : task.status === "rework" ? "redo" : undefined}
          mine
        />
      }
    >
      <div className="pl-[34px]">
        {task.body ? <p className="whitespace-pre-line text-[15px] leading-[21px] text-text/85">{task.body}</p> : null}

        {reaction ? <ReactionBadge code={reaction} points={reactionPoints} className="mt-2" /> : passed ? <PassedReactionNote passed={passed} className="mt-2" /> : null}

        {/* the head says «на доработке»; the note points to the director's comment only
            while that comment is not the last word shown right under it (D-173: said once) */}
        {task.status === "rework" && !(last && lastText && last.sender_id !== meId) ? (
          <Note tone="redo" icon={<Icon name="rotate" size={15} />}>
            {bossText(TEXT.reworkBanner, task)}
          </Note>
        ) : null}
        {request ? <TimeRequestNote proposed={request.proposed} now={now} boss={task} /> : null}
        {task.status === "revoked" ? <RevokedNote task={task} /> : null}
        {task.status === "declined" ? (
          <Note tone="danger" icon={<Icon name="hand" size={15} />}>
            {moving === "declined" ? (
              movingWords
            ) : (
              <>
                {bossText("Отказ отправлен директору", task)}
                {suggested ? ` · вы предложили: ${suggested}` : ""}
              </>
            )}
          </Note>
        ) : null}

        {last && lastText ? <WordBubble name={lastName} text={lastText} at={last.created_at} now={now} unread={unread} brief /> : null}

        {task.source_audio_path ? <AudioOriginal path={task.source_audio_path} /> : null}
        <TranscriptSpoiler task={task} />
      </div>

      {/* the three buttons, the card's whole job (principle 2); handed-in work has none — its
          state word «на проверке» says it waits for the director */}
      {delegate ? (
        // passed down: the person doing it and the stage are the card's news; the keys step aside (D-223)
        <p className="mt-4 flex min-h-[44px] items-center gap-2 rounded-[12px] bg-surface-2/70 px-3 text-[14px] text-muted" data-testid="card-doing">
          <Icon name="swap" size={16} />
          <span className="min-w-0 truncate">
            делает {shortName(delegate.assignee?.full_name) || "сотрудник"} · {delegateStage(delegate)}
          </span>
        </p>
      ) : (
        <EmployeeKeys status={task.status} delegable={delegable} onPress={(action) => onAction(action, task)} />
      )}

      <CardFoot href={`/tasks/${task.id}`} />
    </CardShell>
  );
}
