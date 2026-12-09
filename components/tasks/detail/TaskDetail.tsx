"use client";

import { useMemo, useState, type ReactNode } from "react";

import { Icon } from "@/components/tasks/icons";
import { screenKeysFor } from "@/components/tasks/list/DirectorTaskCard";
import { useDirectorControls } from "@/components/tasks/list/useDirectorControls";
import { useEmployeeControls } from "@/components/tasks/list/useEmployeeControls";
import { ThreadView } from "@/components/tasks/thread/ThreadView";
import { HeadButton } from "@/components/ui/HeadButton";
import { PageHead } from "@/components/ui/PageHead";
import { Sheet, SHEET_CLOSE_MS } from "@/components/ui/Sheet";
import { shortName } from "@/lib/people/names";
import { usePassedReactions, useReactionPrices, useTaskReactions } from "@/lib/points/game";
import { usePointsEnabled } from "@/lib/points/queries";
import { isReactable, showsReactionBar } from "@/lib/points/reactions";
import { useRecurrenceRules } from "@/lib/recurrence/queries";
import { delegatesByParent, NO_REACH, type Reach } from "@/lib/tasks/department";
import { taskDetailModel, type DetailDelegate } from "@/lib/tasks/detail-model";
import { lastReworkWords } from "@/lib/tasks/head-view";
import type { TaskActions } from "@/lib/tasks/mutations";
import { useDelegating } from "@/lib/tasks/delegating";
import { useUndoWindow } from "@/lib/tasks/grace";
import type { Me, TaskMessage, TaskWithPeople } from "@/lib/tasks/queries";
import { usePhones } from "@/lib/people/card-queries";
import { usePushHealth } from "@/lib/push/health-query";
import { noPushIds } from "@/lib/tasks/attention";
import { firstMoveOf, type DeskAction } from "@/lib/tasks/reasons";
import { BUTTON } from "@/lib/tasks/status-text";
import { closedThreadNote } from "@/lib/tasks/thread";
import { usePressGuard } from "@/lib/ui/pressGuard";

import { TaskAbout } from "./TaskAbout";
import { TaskStatusCard } from "./TaskStatusCard";
import { useSeenAtOpen } from "./WordBubble";

const NOBODY: ReadonlySet<string> = new Set();
const NO_SUBTASKS: TaskWithPeople[] = [];

/**
 * One task on its own screen (D-87), in the same language as «Задачи» (D-83): the status screen
 * at the head (`TaskStatusCard`), then «О задаче» (`TaskAbout`), then the thread with its
 * composer at the bottom. What the screen shows is derived in one pure step (`taskDetailModel`);
 * the buttons are the same hooks as on the cards, so a button means the same thing on the list
 * and here.
 *
 * Whoever runs the task has the director's keys (D-222): the director on any task, a head on the
 * department's. A head holding a task has «Принял / Делегировать / Не могу» (D-223, D-226); delegated, the
 * keys step aside for the row of the person doing it, and «Уточнить» and «Забрать себе» live a step
 * away, in «⋯».
 */
export function TaskDetail({
  task,
  messages,
  messagesLoading,
  messagesFailed = null,
  me,
  base,
  now,
  onBack,
  wall,
  branch = NOBODY,
  reach = NO_REACH,
  subtasks = NO_SUBTASKS,
}: {
  task: TaskWithPeople;
  messages: TaskMessage[] | undefined;
  messagesLoading: boolean;
  /** The thread could not be read (D-266): «Не удалось загрузить переписку · Повторить» in its place. */
  messagesFailed?: { onRetry: () => void; busy: boolean } | null;
  me: Me;
  base: TaskActions;
  now: Date;
  onBack: () => void;
  /** The director's «На экран» (D-123): the page passes it, the sandbox does not. */
  wall?: ReactNode;
  /** The people under the reader, when the reader heads a department (`useMyBranch`): whom «Делегировать» offers. */
  branch?: ReadonlySet<string>;
  /** What the reader reaches as a head (`useMyBranch`): the departments whose tasks they run (D-222). */
  reach?: Reach;
  /** The subtasks made of this task when it was passed down (`useSubtasks`), the newest first. */
  subtasks?: readonly TaskWithPeople[];
}) {
  const seenAtOpen = useSeenAtOpen(task.id, me.role !== "director" && task.assignee_id === me.userId ? me.userId : undefined);
  // whose pushes do not reach them — the director's question only (the RPC answers nobody else)
  const health = usePushHealth(me.role === "director");
  const noPush = useMemo(() => noPushIds(health.data), [health.data]);
  const phones = usePhones();
  // the person doing the work of a task passed down: the live subtask, or the tap still in its window
  const delegating = useDelegating(task.id);
  const delegate = useMemo<DetailDelegate | null>(() => {
    const live = delegatesByParent(subtasks).get(task.id);
    if (live) return { id: live.id, status: live.status, assignee: live.assignee };
    return delegating ? { id: null, status: "sent", assignee: { full_name: delegating.name } } : null;
  }, [subtasks, task.id, delegating]);
  // the newest subtask, whatever its state: its times are the delegation's steps (D-226)
  const lastSubtask = subtasks[0] ?? null;
  const model = taskDetailModel(task, messages, me, now, seenAtOpen, { noPush, reach, delegate, lastSubtask });
  const { runs, question, request, suggestion } = model;

  const director = useDirectorControls({
    base,
    companyId: me.companyId,
    tasks: [task],
    questionOf: () => question,
    requestOf: () => request,
    suggestionOf: () => suggestion,
    now,
    onThread: false,
    afterRemove: onBack,
    // a head runs the department's task with the same keys but «Удалить», and passes it in the branch (D-222)
    viewer: me.role === "director" ? null : me,
    onlyIds: me.role === "director" ? null : branch,
    // «Удалить» names who does the work passed down: it goes with the task (D-223)
    doerOf: () => delegate?.assignee?.full_name,
  });
  const employee = useEmployeeControls({
    actions: base,
    companyId: me.companyId,
    tasks: [task],
    branch: branch.size > 0 ? branch : null,
    me,
    // the director's words with a return for rework go down with «Делегировать» (D-223)
    reworkOf: () => lastReworkWords(messages),
  });
  const rules = useRecurrenceRules(Boolean(task.recurrence_rule_id));
  const rule = task.recurrence_rule_id ? (rules.data?.find((row) => row.id === task.recurrence_rule_id) ?? null) : null;
  const actions = runs ? director.actions : base;

  // «Принято · Отменить» is up: «Выдать снова» does not stand where «Принять» was (D-266)
  const accepting = useUndoWindow(task.id);
  const keys: DeskAction[] = runs
    ? screenKeysFor(task, { question: Boolean(question), request: Boolean(request), suggestion: Boolean(suggestion) }, now).filter(
        (key) => !(accepting && key === "reissue"),
      )
    : [];
  // a status that changed under the thumb (the keys, the reactions moved up): the next tap there waits (D-266)
  const guard = usePressGuard(task.status);
  // a push will not reach the holder: «Позвонить» first, or an honest «Напомнить» (the owner, 2026-11-25)
  const firstMove = runs ? firstMoveOf(task, keys, { noPush, phone: phones.data?.[task.assignee_id] ?? null }) : null;
  // the capsule of the head (D-187): the one who runs the task moves the deadline (answering a request
  // for time, when there is one), the holder asks for more
  const move = model.deadlineMove;
  const onDeadline = move === "ask" ? () => employee.press("time", task) : move ? () => director.press(move, task) : undefined;

  // D-133: the director's reaction — a row of seven for the director, a gold badge for the assignee
  const pointsEnabled = usePointsEnabled().data === true;
  const reactions = useTaskReactions();
  const prices = useReactionPrices();
  const reaction = reactions.data?.[task.id] ?? null;
  // put on this task passed down: the doer's, said quietly to its holder (D-237)
  const passed = usePassedReactions(!model.isDirector).data?.[task.id] ?? null;
  const canReact = model.isDirector && isReactable(task, me.userId, Boolean(reaction)) && showsReactionBar(task.status, Boolean(reaction));

  // the head holding the task: «Передать», «Уточнить» and «Забрать себе» a step away (D-223, D-226, principle 2)
  const [holderMore, setHolderMore] = useState(false);
  const doing = model.doing;
  const holderAsks = model.mine && (task.status === "sent" || task.status === "accepted" || task.status === "rework");
  const takeBack = model.mine && doing?.id ? doing.id : null;
  // «Передать» — the task leaves the head for good, to anybody of the team (D-226); not while delegated
  const passable = !doing && employee.canPass(task);
  const holderMenu = (model.holderKeys === "head" || passable || (model.mine && doing !== null)) && (holderAsks || takeBack !== null || passable);

  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4">
      {/* the navigation bar (D-113): back, and — for whoever runs the task — every move this task allows;
          the title lives in the status screen, so the bar carries none (as a letter in Mail) */}
      <PageHead
        bare
        // the task's state lives in its status card below: the sky stays quiet (D-176)
        tone="muted"
        back={{ label: "Назад", onClick: onBack }}
        actions={
          runs ? (
            <>
              {wall}
              <HeadButton label="Все действия" icon="more" testId="task-more" onClick={() => director.more(task, keys)} />
            </>
          ) : holderMenu ? (
            <HeadButton label="Ещё действия" icon="more" testId="task-holder-more" onClick={() => setHolderMore(true)} />
          ) : null
        }
      />

      <div {...guard}>
        <TaskStatusCard
          task={task}
          model={model}
          now={now}
          keys={keys}
          reach={firstMove}
          reaction={reaction}
          reactionPoints={reaction && pointsEnabled ? prices[reaction] : null}
          passed={passed}
          canReact={canReact}
          pointsEnabled={pointsEnabled}
          onAnswer={(text, deadlineIso) => director.answer(task, text, deadlineIso)}
          onDirectorKey={(key) => director.press(key, task)}
          onEmployeeKey={(action) => employee.press(action, task)}
          onDeadline={onDeadline}
          onlyIds={me.role === "director" ? null : branch}
        />
      </div>

      <TaskAbout task={task} model={model} rule={rule} />

      {/* the conversation — words, photos, voice and the order's own history in one feed */}
      <h2 className="mt-5 flex items-center gap-2 px-1 font-display text-[12px] font-semibold uppercase leading-4 tracking-[0.09em] text-muted">
        Переписка
        {model.talk > 0 ? <span className="nums">{model.talk}</span> : null}
      </h2>
      <ThreadView
        taskId={task.id}
        companyId={me.companyId}
        messages={messages}
        loading={messagesLoading}
        failed={messagesFailed}
        userId={me.userId}
        actions={actions}
        isDirector={runs}
        // taken back or passed on: nobody is on the other end of this thread any more (D-142, D-226)
        closedNote={closedThreadNote(task)}
        boss={task}
      />

      {runs ? director.sheets : employee.sheets}

      {holderMenu ? (
        <Sheet open={holderMore} onClose={() => setHolderMore(false)} title="Действия">
          <p className="-mt-1 line-clamp-2 text-[14px] leading-[19px] text-muted">{task.title}</p>
          <div className="mt-3 flex flex-col gap-1">
            {passable ? (
              <MenuRow
                icon="swap"
                label="Передать"
                hint="другому сотруднику — задача уйдёт от вас совсем"
                testId="holder-pass"
                onClick={() => {
                  setHolderMore(false);
                  setTimeout(() => employee.press("pass", task), SHEET_CLOSE_MS);
                }}
              />
            ) : null}
            {holderAsks ? (
              <MenuRow
                icon="question"
                label={BUTTON.ask}
                testId="holder-ask"
                onClick={() => {
                  setHolderMore(false);
                  setTimeout(() => employee.press("ask", task), SHEET_CLOSE_MS);
                }}
              />
            ) : null}
            {takeBack ? (
              <MenuRow
                icon="undo"
                label="Забрать себе"
                hint={`${shortName(doing?.name) || "Исполнитель"} увидит, что задача отозвана; кнопки вернутся к вам`}
                testId="holder-take-back"
                onClick={() => {
                  setHolderMore(false);
                  // the subtask is recalled like any task (D-223): the head's keys come back with it
                  base.revoke(takeBack);
                }}
              />
            ) : null}
          </div>
        </Sheet>
      ) : null}
    </main>
  );
}

function MenuRow({ icon, label, hint, testId, onClick }: { icon: "question" | "undo" | "swap"; label: string; hint?: string; testId: string; onClick: () => void }) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className="flex min-h-[52px] items-center gap-3 rounded-[14px] px-3 text-left text-[16px] font-medium text-text transition-colors duration-[120ms] active:bg-surface-2"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-surface-2">
        <Icon name={icon} size={18} />
      </span>
      <span className="min-w-0 flex-1 py-1.5">
        <span className="block">{label}</span>
        {hint ? <span className="block text-[13px] font-normal leading-[17px] text-muted">{hint}</span> : null}
      </span>
    </button>
  );
}
