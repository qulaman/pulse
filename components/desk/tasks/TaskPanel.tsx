"use client";

import { ArrowRight, CircleCheck, MessagesSquare } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type RefObject } from "react";

import { useScreenKeys } from "@/components/desk/team/keys";
import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";
import type { BoardTask } from "@/lib/pulse/board";
import type { TaskActions } from "@/lib/tasks/mutations";
import type { Me } from "@/lib/tasks/queries";
import { closedThreadNote } from "@/lib/tasks/thread";

import { DeskComposer, DeskThread } from "./DeskThread";
import { LoadFailure } from "./LoadState";
import { pressTaskKey } from "./taskKeys";
import { TaskEditForm } from "./TaskEditForm";
import { HandoffBranch, ParentCrumb, TaskLineage } from "./TaskLineage";
import { focusReply, TaskAbout, TaskHead, TaskKeys, TaskWaits } from "./TaskParts";
import type { DeskLimits } from "./useDeskActs";
import { useDeskTask, type DeskTask } from "./useDeskTask";

/** The task has left the tab it was opened from (accepted, returned, answered): one press to the next. */
export type PanelNext = { id: string | null; onGo: () => void };


/**
 * The keys of one task on screen (the panel, the stack): its letters (A, R, O, N, D, T — the
 * table's own), «.» for «Ещё», the digits for the quick answers to an open question. They work
 * while the caret is inside `root` (not in a field), and — `onBody` — when it is nowhere at all.
 */
export function useTaskKeys(desk: DeskTask, root: RefObject<HTMLElement | null>, now: Date) {
  useScreenKeys((event) => {
    // the panel in its form: its keys are the form's own (D-203)
    if (desk.editing) return false;
    if (event.shiftKey) return false;
    const box = root.current;
    const target = event.target as HTMLElement | null;
    if (!box) return false;
    const inside = Boolean(target && box.contains(target));
    const nowhere = !target || target === document.body;
    // the window stands over the page (D-252): a card left focused under the veil is «nowhere» too —
    // the letters mean the task in the window, never a row behind it
    const veiled = Boolean(target && box.closest(".desk-popup") && target.closest("#desk-main"));
    if (!inside && !nowhere && !veiled) return false;
    const task = desk.task;
    if (!task) return false;
    return pressTaskKey(event, task, {
      root: box,
      letters: desk.letters,
      question: desk.signals.question,
      now,
      onAnswer: (text, deadlineIso) => desk.acts.answer(task, text, deadlineIso),
      onLetter: (action) => (action === "reply" ? focusReply(box) : desk.acts.press(action, task, { scope: box })),
    });
  });
}

/**
 * One task in the right-hand panel (D-154 wave 3, D-203) — the desk's own, in the order of the
 * director's eye: the head (the stage, «Изменить», the title, «Кому» and «Срок» that a click
 * changes, the receipt, the path), what waits on him right above his buttons (a question, a
 * refusal, the report), the buttons with their letters and «Ещё», what the task is about, the
 * thread, and the answer field right under it — kept in sight at the panel's foot only once the
 * thread runs longer than the panel (Enter sends). «Изменить» turns the panel into the task's form
 * (D-203). After a move the panel stays on the task; a task gone from its list says «Готово ·
 * следующая →». `focusToken` — the answer field is wanted (O); `editToken` — the form is wanted
 * (E on a row). The task's letters work with the caret inside the panel, nowhere, or left on the
 * page under the window.
 */
export function TaskPanel({
  taskId,
  me,
  row,
  base,
  now,
  pointsEnabled,
  onOpenTask,
  onClose,
  next,
  focusToken,
  onFocused,
  editToken = 0,
  onEditing,
  limits,
  wide = false,
}: {
  taskId: string;
  me: Me;
  row: BoardTask | undefined;
  base: TaskActions;
  now: Date;
  pointsEnabled: boolean;
  onOpenTask: (id: string) => void;
  onClose: () => void;
  next: PanelNext | null;
  focusToken: number;
  /** the reply field has the caret: the screen drops its wish */
  onFocused: () => void;
  /** non-zero: open in the form (E or «Изменить…» on a row, D-203) */
  editToken?: number;
  /** the form is up: the screen drops its wish */
  onEditing?: () => void;
  /** a head's hand (D-229): what is not his, whom he passes to, the tasks he only sees */
  limits?: DeskLimits;
  /** the panel under the screen (D-233): the task on the left, its thread on the right, each scrolling by itself */
  wide?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const desk = useDeskTask({ taskId, me, row, base, now, onOpenTask, onReply: () => focusReply(root.current), afterRemove: onClose, limits });
  const ready = Boolean(desk.task);
  useTaskKeys(desk, root, now);
  useShortcuts("Панель задачи", [
    { keys: ["A", "R", "N", "D", "T"], label: "Принять, доработать, напомнить, срок, передать" },
    { keys: ["E"], label: "Изменить задачу — текст, срок, человек (Ctrl Enter — сохранить, Esc — выйти)" },
    { keys: ["O"], label: "Курсор в поле ответа" },
    { keys: ["1…4"], label: "Быстрый ответ на вопрос" },
    { keys: ["."], label: "Ещё — все действия" },
    { keys: ["Enter"], label: "В поле — отправить" },
    { keys: ["Shift Enter"], label: "В поле — новая строка" },
    { keys: ["Ctrl V"], label: "В поле — вставить фото" },
    { keys: ["Esc"], label: "Отпустить поле, закрыть панель" },
  ]);

  const focused = useRef(onFocused);
  useLayoutEffect(() => {
    focused.current = onFocused;
  });
  useEffect(() => {
    if (focusToken === 0 || !ready) return;
    focusReply(root.current);
    focused.current();
  }, [focusToken, ready]);

  // E on a row: the panel opens in the form
  const editing = useRef(onEditing);
  useLayoutEffect(() => {
    editing.current = onEditing;
  });
  const setEditing = desk.setEditing;
  useEffect(() => {
    if (editToken === 0 || !ready) return;
    setEditing(true);
    editing.current?.();
  }, [editToken, ready, setEditing]);
  // out of the form: the keys go back to the panel itself — not to a button whose hint would cover the words
  const leaveForm = () => {
    desk.setEditing(false);
    requestAnimationFrame(() => root.current?.focus({ preventScroll: true }));
  };

  if (!desk.task) {
    // under the screen the sheet has no margins of its own: the words bring them
    const edge = wide ? "px-5 pt-4" : "";
    return desk.loading ? (
      <SkeletonGroup className={`flex flex-col gap-3 pr-9 ${edge} ${wide ? "max-w-[640px]" : ""}`}>
        <Bone h={28} w="60%" />
        <Bone h={24} />
        <Bone h={16} w="40%" />
        <Bone h={48} />
      </SkeletonGroup>
    ) : desk.failure ? (
      <div className={`pr-9 ${edge}`} data-testid="desk-task-panel">
        <LoadFailure what="задачу" offline={desk.failure.offline} busy={desk.retrying} onRetry={desk.retry} />
      </div>
    ) : (
      <p className={`pr-9 text-[14px] leading-5 text-muted ${edge}`} data-testid="desk-task-panel">
        Задача не найдена — возможно, её удалили
      </p>
    );
  }
  const task = desk.task;
  const scope = () => root.current;
  // the thread's own words, not the lines of its history
  const said = (desk.messages ?? []).filter((message) => message.type === "text" || message.type === "voice" || message.type === "photo").length;

  const nextLine = next ? (
    <div className={`tasks-next mb-3 flex items-baseline gap-2 border-b border-border pb-2 text-[13px] leading-5 ${wide ? "" : "mr-9"}`} data-testid="desk-panel-next">
      <CircleCheck aria-hidden size={16} className="tasks-ico tasks-next-icon shrink-0 self-center" />
      <span className="font-semibold">Готово</span>
      {next.id ? (
        <button type="button" onClick={next.onGo} className="ml-auto inline-flex items-center gap-1 font-medium text-accent hover:underline" data-testid="desk-panel-next-go">
          следующая
          <ArrowRight aria-hidden size={14} className="tasks-ico" />
        </button>
      ) : (
        <span className="ml-auto text-muted">в списке пусто</span>
      )}
    </div>
  ) : null;

  // the task itself: the head, what waits on the director, his buttons, what it is about — or its form (D-203)
  const about = desk.editing ? (
    <>
      <TaskHead desk={desk} now={now} scope={scope} fly form />
      <TaskEditForm desk={desk} onDone={leaveForm} />
    </>
  ) : (
    <>
      <TaskHead
        desk={desk}
        now={now}
        scope={scope}
        fly
        // a department's task, a task passed down, a subtask (D-222, D-223)
        lineage={<TaskLineage task={task} now={now} onOpen={onOpenTask} />}
        crumb={<ParentCrumb task={task} onOpen={onOpenTask} />}
        // who the work went to and when (D-226): «Делегировал Стасу · 11:49 · Стас принял · 11:52»
        branch={<HandoffBranch task={task} messages={desk.messages} now={now} meId={me.userId} />}
      />
      <TaskWaits desk={desk} now={now} onWords={() => focusReply(root.current)} />

      <div className="tasks-keys">
        <TaskKeys desk={desk} me={me} now={now} pointsEnabled={pointsEnabled} scope={scope} />
      </div>

      <TaskAbout desk={desk} />
    </>
  );

  // the thread and the answer field
  const thread = (
    <>
      <h3 className="tasks-thread-head desk-label flex items-center gap-2 uppercase">
        <MessagesSquare aria-hidden size={14} className="tasks-ico" />
        Переписка
        {said > 0 ? <span className="tasks-count nums">{said}</span> : null}
      </h3>
      <div className="tasks-thread-box mt-1 pt-1" style={{ "--thread-bg": "var(--sheet)" } as CSSProperties}>
        <DeskThread taskId={task.id} me={me} messages={desk.messages} loading={desk.messagesLoading} load={desk.threadLoad} onRetry={desk.retry} actions={desk.acts.actions} />
      </div>

      {/* the answer field follows the thread and stays in sight once the thread scrolls under it. The
          scroller keeps a 24 px foot (DeskPanelColumn's pb-6, the thread's half of the wide panel) and a
          sticky box stops above that padding: the dock reaches over it to the edge, so no word of the
          thread shows below the field (D-194) */}
      <div className="tasks-dock sticky -bottom-6 z-[1] -mx-5 -mb-6 bg-surface px-5 pb-7 pt-2">
        {desk.readOnly ? null : task.status === "revoked" ? (
          // taken back or passed on: the phone's words (D-142, D-226)
          <p className="pb-2 text-[13px] leading-5 text-muted" data-testid="thread-closed">
            {closedThreadNote(task)}
          </p>
        ) : (
          <DeskComposer taskId={task.id} me={me} actions={desk.acts.actions} placeholder={desk.signals.question ? "Ответить на вопрос…" : "Написать…"} />
        )}
      </div>
    </>
  );

  if (wide) {
    return (
      // under the screen (D-233): two halves, each with its own scroll — the task and the director's
      // buttons stay in sight while the thread is read, and the thread stays while the task is edited
      <div ref={root} tabIndex={-1} className="tasks-wide outline-none" data-testid="desk-task-panel" data-task-id={taskId} data-desk-task={taskId} data-editing={desk.editing ? "" : undefined}>
        <div className="tasks-wide-main">
          {nextLine}
          {about}
          {desk.acts.node}
        </div>
        <div className="tasks-wide-thread">{thread}</div>
      </div>
    );
  }

  return (
    // as tall as what it holds: the answer field follows the thread, not the window's foot (D-203)
    <div ref={root} tabIndex={-1} className="flex flex-col outline-none" data-testid="desk-task-panel" data-task-id={taskId} data-desk-task={taskId} data-editing={desk.editing ? "" : undefined}>
      {nextLine}
      {about}
      {desk.editing ? null : thread}
      {desk.acts.node}
    </div>
  );
}
