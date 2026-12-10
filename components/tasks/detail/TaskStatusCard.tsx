"use client";

import type { CSSProperties } from "react";

import { PassedReactionNote, ReactionBadge, ReactionBar } from "@/components/points/ReactionBar";
import { DeliveryStatus } from "@/components/tasks/DeliveryStatus";
import { QuickAnswers } from "@/components/tasks/director/QuickAnswers";
import { Icon } from "@/components/tasks/icons";
import { DirectorKeys, LifecycleNotes, RelayRow, SCREEN_LABEL } from "@/components/tasks/list/DirectorTaskCard";
import { EmployeeKeys, type EmployeeAction } from "@/components/tasks/list/EmployeeKeys";
import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { Face } from "@/components/tasks/list/TaskList";
import { Note, RevokedNote, TimeRequestNote } from "@/components/tasks/TaskNotes";
import { humanAqtobe } from "@/lib/ai/time";
import { shortName } from "@/lib/people/names";
import type { PassedReaction } from "@/lib/points/doer";
import type { ReactionCode } from "@/lib/points/reactions";
import { aboveNote } from "@/lib/tasks/chain";
import type { DetailRelay, Doing, TaskDetailModel } from "@/lib/tasks/detail-model";
import { bossLead, bossText, fromName } from "@/lib/tasks/issued";
import { delegatedPath } from "@/lib/tasks/handoffs";
import { moveWords, useMoveWay } from "@/lib/tasks/in-flight";
import { closedAtOf, stepsOf } from "@/lib/tasks/overview";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { useDeadlineCeiling } from "@/lib/tasks/task-cache";
import type { DeskAction, FirstMove } from "@/lib/tasks/reasons";
import { reworkBannerText, TEXT, wordText } from "@/lib/tasks/status-text";
import { TONE_VAR } from "@/lib/tasks/tone";

import { DeadlineCapsule } from "./DeadlineCapsule";
import { pathClockOf, TaskPath } from "./TaskPath";
import { WordBubble } from "./WordBubble";

/**
 * The status screen of one task at the head of its own screen (D-87): the stage in its colour,
 * «when» (the capsule that also changes it, D-187), the title, who, the four steps with the time
 * gone, what waits on the task and the buttons of this reader's role. The buttons are the same as on the cards, so a button means
 * the same thing on the list and here.
 */
export function TaskStatusCard({
  task,
  model,
  now,
  keys,
  reach = null,
  reaction,
  reactionPoints,
  passed = null,
  canReact,
  pointsEnabled,
  onAnswer,
  onDirectorKey,
  onEmployeeKey,
  onDeadline,
  onlyIds = null,
}: {
  task: TaskWithPeople;
  model: TaskDetailModel;
  now: Date;
  /** The director's keys of this task (`screenKeysFor`); none for anybody else. */
  keys: DeskAction[];
  /** The holder's pushes do not reach them (`firstMoveOf`): a call first, or the honest reminder. */
  reach?: FirstMove;
  /** D-133: the director's reaction — a gold badge for the assignee. */
  reaction: ReactionCode | null;
  reactionPoints: number | null;
  /** The director's reaction on this task passed down (D-237): the doer's, said quietly to its holder. */
  passed?: PassedReaction | null;
  /** The director's row of seven reactions under the keys. */
  canReact: boolean;
  pointsEnabled: boolean;
  /** A quick answer to the employee's question; `null` words open the answer sheet. */
  onAnswer: (text: string | null, deadlineIso?: string) => void;
  onDirectorKey: (key: DeskAction) => void;
  onEmployeeKey: (action: EmployeeAction) => void;
  /** A tap on the deadline capsule (D-187): the director moves it, the assignee asks for time. */
  onDeadline?: () => void;
  /** Whom the reader may give work to — a head's branch (D-222); absent — anybody (the director). */
  onlyIds?: ReadonlySet<string> | null;
}) {
  // the keys and notes of whoever runs the task — the director, or a head on the department's (D-222)
  const { isDirector, runs, mine, question, request, suggestion, waiting, tone, from, to, doing, relay, above } = model;
  // a subtask's request past its order's date is no one-press «Согласовать» (D-242)
  const ceiling = useDeadlineCeiling(task);
  // the holder's move the server has not answered yet: its done-words wait for the answer (D-266)
  const way = useMoveWay(task.id, task.status);
  const moving = way?.to ?? null;
  // on its way, waiting for the network, or for a server that said nothing in time
  const movingWords = moveWords(way);

  return (
    <article
      data-testid="task-screen"
      data-status={task.status}
      // the stage of the chain (D-269): «Делегирована», or the doer's accepted work waiting above
      data-stage={relay ? "relay" : above ? `above-${above.kind}` : undefined}
      data-reacted={reaction ? true : undefined}
      className="status-screen mt-1 rounded-[22px] px-4 pb-3.5 pt-3.5"
      style={{ "--tone": TONE_VAR[tone] } as CSSProperties}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex min-w-0 items-center gap-2">
          {/* accepted work waiting above draws as handed in, or as back for rework — not as done */}
          <StatusGlyph
            status={above ? (above.kind === "review" ? "pending_review" : "rework") : task.status}
            overdue={model.overdue}
            mine={mine && !runs && !doing}
            tone={relay?.tone ?? null}
            size={18}
          />
          {/* «Ждёт проверки руководителя» is longer than the room beside the capsule: two lines, never «…» (D-269) */}
          <span className="line-clamp-2 min-w-0 font-display text-[12px] font-semibold uppercase leading-4 tracking-[0.09em]" style={{ color: TONE_VAR[tone] }}>
            {model.word}
          </span>
        </span>
        {/* «when» — the one place the deadline is said, and where it is changed (D-187) */}
        <WhenCapsule task={task} model={model} now={now} onPress={onDeadline} />
      </div>

      <h1 className="mt-3 font-display text-[23px] font-bold leading-[29px] tracking-[-0.02em]">{task.title}</h1>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] leading-[19px] text-muted">
        {/* the people without a word for them (D-187): who gave it → who does it; the reader's own
            side is left out — the director's own order shows its assignee, the assignee's its author */}
        {from || to ? (
          <span className="inline-flex min-w-0 items-center gap-1.5" data-testid="task-people">
            {/* a department's task tells its holder who gave it, «от Марата», one quiet line (D-222) */}
            {from ? <Person name={from} short={Boolean(to)} words={model.fromWords} /> : null}
            {/* a task passed on by its holder: who handed it over, quietly, next to its author (D-226) */}
            {model.passedFrom ? (
              <span className="shrink-0 text-muted" data-testid="task-passed-from">
                · передано {fromName(model.passedFrom.name)}
              </span>
            ) : null}
            {from && to ? (
              <span className="text-muted/80" aria-label="поручил">
                <Icon name="right" size={13} />
              </span>
            ) : null}
            {/* a task passed down names its holder only: who does the work is the stage's line below (D-269) */}
            {to ? <Person name={to} short={false} /> : null}
          </span>
        ) : null}
        {/* when it was handed out is the first step below; only «уйдёт» is news here */}
        {task.status === "scheduled" && task.scheduled_send_at ? (
          <span className="nums">· уйдёт {humanAqtobe(new Date(task.scheduled_send_at), now)}</span>
        ) : null}
        {task.priority === "high" && task.deadline && !model.closed ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-warn/12 px-2 py-0.5 text-[12px] font-semibold leading-4 text-warn">
            <Icon name="flame" size={12} />
            {TEXT.urgent}
          </span>
        ) : null}
      </div>

      {!isDirector && reaction ? (
        <ReactionBadge code={reaction} points={reactionPoints} className="mt-3" />
      ) : !isDirector && passed ? (
        <PassedReactionNote passed={passed} className="mt-3" />
      ) : null}

      <div className="mt-4">
        {/* the date is the capsule's; the path says how much of the time is gone (D-187). The holder
            reads a new one as «Ждёт вас», not «В работе» (D-173) */}
        <TaskPath
          {...delegatedPath(stepsOf(task, now, { declinedAt: model.declinedAt, forAssignee: mine, above }), model.handoffs)}
          now={now}
          clock={pathClockOf(task, now)}
          relay={relay?.tone ?? null}
        />
      </div>

      {/* what waits on this task: the employee's question, a refusal, a return, a recall */}
      {runs && question ? (
        <div className="mt-1">
          <Note tone="warn" icon={<Icon name="question" size={15} />}>
            «{question}»
          </Note>
          <QuickAnswers
            question={question}
            deadline={task.deadline}
            now={now}
            onAnswer={(answer) => onAnswer(answer.text, answer.deadlineIso)}
            onWords={() => onAnswer(null)}
          />
        </div>
      ) : null}
      {model.myQuestion ? (
        <Note tone="warn" icon={<Icon name="question" size={15} />}>
          {/* «ждёт ответа» once the question is on the server; its row in the thread has «повторить» (D-266) */}
          {bossText("Вопрос директору", task)}: «{model.myQuestion}» ·{" "}
          {model.myQuestionState === "pending" ? "отправляю…" : model.myQuestionState === "failed" ? "не отправлен" : "ждёт ответа"}
        </Note>
      ) : null}
      {!runs && request ? <TimeRequestNote proposed={request.proposed} now={now} boss={task} /> : null}
      {task.status === "declined" ? (
        <Note tone="danger" icon={<Icon name="hand" size={15} />}>
          {runs
            ? `Отказ${model.declineReason ? `: ${model.declineReason}` : ""}`
            : moving === "declined"
              ? movingWords
              : `${bossText("Отказ отправлен директору", task)}${suggestion ? ` · вы предложили: ${shortName(suggestion.name)}` : ""}`}
        </Note>
      ) : null}
      {task.status === "rework" ? (
        <Note tone="redo" icon={<Icon name="rotate" size={15} />}>
          {runs ? (
            "На доработке — ждём новый отчёт"
          ) : (
            // what to fix, in the words of whoever runs it, up to three lines; the whole of it stays in the thread
            <span className="line-clamp-3" data-testid="rework-reason">
              {bossLead(reworkBannerText(model.reworkComment), task)}
            </span>
          )}
        </Note>
      ) : null}
      {task.status === "revoked" ? <RevokedNote task={task} /> : null}
      {waiting ? (
        <WordBubble
          name={waiting.message.sender?.full_name ?? task.author?.full_name ?? "Директор"}
          text={wordText(waiting.message)}
          at={waiting.message.created_at}
          now={now}
          unread={waiting.unread}
          testId="task-word"
        />
      ) : null}
      {runs ? (
        <LifecycleNotes task={task} request={request} suggestion={suggestion} partial={model.partial} nudgedAt={model.nudgedAt} now={now} />
      ) : null}

      {/* the work passed down (D-223): who does it now, at which stage — a tap opens the subtask */}
      {doing ? <DoingRow doing={doing} relay={relay} /> : null}

      {/* what the person who did it handed in, under their own name, over «Принять» (D-223) */}
      {model.upReport ? (
        <WordBubble
          name={model.upReport.sender?.full_name ?? model.doing?.name ?? "Исполнитель"}
          text={wordText(model.upReport)}
          at={model.upReport.created_at}
          now={now}
          unread={false}
          testId="task-up-report"
        />
      ) : null}

      {/* the buttons of whoever runs it — the same as on the card */}
      {runs ? (
        <DirectorKeys keys={keys} reason={model.reason} request={request} suggestion={suggestion} now={now} onPress={onDirectorKey} labels={SCREEN_LABEL} reach={reach} onlyIds={onlyIds} ceiling={ceiling} />
      ) : null}
      {canReact ? <ReactionBar taskId={task.id} pointsEnabled={pointsEnabled} className="mt-3" /> : null}
      {/* only the holder answers: a head opening the director's order to their person reads it, no more */}
      {mine && !doing ? (
        above ? (
          // the doer's work accepted by their head while the order above is open (D-269): no keys —
          // what has happened, or that the head says what comes next
          <p
            className="mt-4 flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] bg-surface-2/70 px-3 text-[14px]"
            style={{ color: TONE_VAR[tone] }}
            data-testid="task-above"
            data-above={above.kind}
          >
            <Icon name={above.kind === "review" ? "check" : "rotate"} size={16} />
            <span>{aboveNote(above)}</span>
          </p>
        ) : task.status === "pending_review" ? (
          // one line: when it was handed in is the station «Сдана» and the foot below — said a third
          // time here it wraps into two broken columns (D-173)
          <p className="mt-4 flex min-h-[44px] items-center justify-center gap-2 rounded-[12px] bg-surface-2/70 px-3 text-[14px] text-muted">
            <Icon name="clock" size={16} />
            <span>{moving === "pending_review" ? movingWords : bossText(TEXT.underReview, task)}</span>
          </p>
        ) : model.holderKeys ? (
          <EmployeeKeys status={task.status} onPress={onEmployeeKey} delegable={model.holderKeys === "head"} />
        ) : null
      ) : null}

      {/* the foot — for whoever runs it, whether the push was seen (принцип 8): «не открывал с 9:14» */}
      {runs && task.status !== "scheduled" && task.status !== "revoked" ? (
        <div className="mt-3 border-t border-border/60 pt-1">
          <DeliveryStatus taskId={task.id} status={task.status} assigneeId={task.assignee_id} onSendNow={() => onDirectorKey("sendNow")} />
        </div>
      ) : null}
    </article>
  );
}

/**
 * A face and a name; the giver is shortened when the doer stands next to him. `words` — what is said
 * in place of the name when there is more to say: «от Марата» (D-222).
 */
function Person({ name, short, words = null }: { name: string; short: boolean; words?: string | null }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Face name={name} size={22} />
      <span className="truncate text-text/90" data-testid={words ? "task-byline" : undefined}>
        {words ?? (short ? shortName(name) : name)}
      </span>
    </span>
  );
}

/**
 * The person doing the work of a task passed down (D-223), in the place of the head's keys: the step
 * of the stage «Делегирована» (D-269) — «Ерлан · в работе», «Ерлан · сдано · ждёт вашей проверки» to
 * the holder, «… · проверяет Марат» to the reader above — in the stage's colour (`relayTone`); a tap
 * opens the subtask, where the head decides. While the tap is in its «Отменить» window the subtask is
 * not made yet: the row stands, quiet, with nothing to open.
 */
function DoingRow({ doing, relay }: { doing: Doing; relay: DetailRelay | null }) {
  return (
    <RelayRow
      text={relay ? relay.detail : `${shortName(doing.name) || "Сотрудник"} · ${doing.stage}`}
      tone={relay?.tone ?? "muted"}
      step={relay?.step ?? doing.status}
      href={doing.id ? `/tasks/${doing.id}` : null}
      className="mt-4"
      testId="task-doing"
      dataStage={doing.id ? doing.status : "pending"}
    />
  );
}

/**
 * The capsule of the head (D-187): the closing time of history; the deadline in its colour; «срочно»
 * when that is all the «when» there is; for the director an empty slot to give one. The assignee of
 * a task without a deadline sees nothing there — no capsule is the answer.
 */
function WhenCapsule({ task, model, now, onPress }: { task: TaskWithPeople; model: TaskDetailModel; now: Date; onPress?: () => void }) {
  const { closed, urgentNow, deadlineMove, deadlineNews } = model;
  const press = deadlineMove ? onPress : undefined;
  if (closed) {
    const text = humanAqtobe(new Date(closedAtOf(task)), now);
    // a tick only for work accepted: a refusal or a recall is not «done» (D-173)
    const icon = task.status === "done" ? "check" : task.status === "declined" ? "hand" : task.passed_to ? "swap" : "undo";
    return <DeadlineCapsule taskId={task.id} look="bare" icon={icon} text={text} rollKey="closed" color="var(--text-muted)" label={`Закрыта ${text}`} />;
  }
  if (task.deadline) {
    const text = humanAqtobe(new Date(task.deadline), now);
    // handed-in work has met its deadline: the date stays, the alarm goes — as in the list (D-173);
    // so has the doer's work accepted while the order above is open (D-269)
    const color = task.status === "pending_review" || model.above ? "var(--text-muted)" : TONE_VAR[model.deadlineTone === "accent" ? "muted" : model.deadlineTone];
    const label = deadlineMove === "ask" ? `Сдать ${text}. Попросить больше времени` : press ? `Сдать ${text}. Изменить` : `Сдать ${text}`;
    return (
      <DeadlineCapsule
        taskId={task.id}
        look="pill"
        icon="clock"
        text={text}
        rollKey={task.deadline}
        color={color}
        label={label}
        onPress={press}
        news={deadlineNews ? { from: deadlineNews.from ? humanAqtobe(new Date(deadlineNews.from), now) : null } : null}
      />
    );
  }
  if (urgentNow) {
    return <DeadlineCapsule taskId={task.id} look="pill" icon="flame" text={TEXT.urgent} rollKey="urgent" color="var(--warn)" label={press ? "Срочно, время не названо. Назначить" : "Срочно, время не названо"} onPress={press} />;
  }
  if (!press) return null;
  return <DeadlineCapsule taskId={task.id} look="empty" icon="clockPlus" text={null} rollKey="none" color="var(--text-muted)" label="Назначить срок" onPress={press} />;
}
