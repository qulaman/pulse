"use client";

import { CalendarClock, ChevronRight, Ellipsis, GitBranch, MessagesSquare, UserRoundPen } from "lucide-react";
import { useState, type CSSProperties } from "react";

import { Menu, type MenuItem } from "@/components/desk/ui/Menu";
import { TONE_VAR } from "@/components/desk/ui/tone";
import { When } from "@/components/desk/ui/When";
import { AudioOriginal } from "@/components/tasks/AudioOriginal";
import { EmployeeKeys, DELEGATE_KEY, type EmployeeAction } from "@/components/tasks/list/EmployeeKeys";
import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";
import { ownMoves, type OwnMove } from "@/lib/desk/head";
import { loadStateOf, relayStage } from "@/lib/desk/tasks";
import { shortName } from "@/lib/people/names";
import { useDepartments } from "@/lib/people/org-queries";
import { useDelegating } from "@/lib/tasks/delegating";
import { canDelegate, delegatesByParent, isDepartmentTask } from "@/lib/tasks/department";
import { useSubtasks } from "@/lib/tasks/department-queries";
import type { Doing } from "@/lib/tasks/detail-model";
import { STAGE_WORD } from "@/lib/tasks/issued";
import type { TaskActions } from "@/lib/tasks/mutations";
import { statusWord } from "@/lib/tasks/overview";
import { useTaskThread, type Me, type TaskWithPeople } from "@/lib/tasks/queries";
import { closedThreadNote } from "@/lib/tasks/thread";
import { BUTTON, deadlineLabel } from "@/lib/tasks/status-text";

import { DeskComposer, DeskThread } from "./DeskThread";
import { LoadFailure } from "./LoadState";
import { HolderReaction } from "./ReactionMark";
import { Field, MORE_WORD } from "./TaskParts";
import { HandoffBranch, ParentCrumb, TaskLineage } from "./TaskLineage";

type Controls = { press: (action: EmployeeAction, task: TaskWithPeople, card?: HTMLElement | null) => void; canPass: (task: TaskWithPeople) => boolean };

/** The work of a task passed down, as the head's own row knows it: the subtask, or the tap in its window. */
export type OwnDoing = { id: string | null } | null;

/**
 * Everything the head may do to his own order, as a menu — the row's «⋯» and the panel's «Ещё» say
 * the same (D-229): the holder's moves of his phone (`useEmployeeControls`), «Делегировать…» to his
 * people, «Передать…» to anybody of the team (D-226), «Уточнить…». While somebody of his branch does
 * the work (`doing`) — only «Уточнить…» and «Забрать себе», as on the phone (`ownMoves`, B-10).
 */
export function ownMenu(
  task: TaskWithPeople,
  {
    me,
    branch,
    doing,
    press,
    canPass,
    onOpen,
    onTakeBack,
  }: {
    me: Me;
    branch: ReadonlySet<string>;
    doing: OwnDoing;
    press: Controls["press"];
    canPass: boolean;
    onOpen?: () => void;
    /** «Забрать себе»: the subtask is recalled like any task (D-223), the holder's keys come back */
    onTakeBack: (subtaskId: string) => void;
  },
): MenuItem[] {
  const items: MenuItem[] = [];
  if (onOpen) items.push({ key: "open", label: "Открыть", hint: "Enter", onSelect: onOpen });
  const delegable = canDelegate(task, me, branch.size > 0, doing !== null);
  const item = (move: OwnMove): MenuItem => {
    switch (move) {
      case "accept":
        return { key: move, label: BUTTON.accept, onSelect: () => press("accept", task) };
      case "complete":
        return { key: move, label: `${BUTTON.complete}…`, onSelect: () => press("complete", task) };
      case "delegate":
        return { key: move, label: `${DELEGATE_KEY}…`, onSelect: () => press("delegate", task) };
      case "pass":
        return { key: move, label: "Передать…", onSelect: () => press("pass", task) };
      case "ask":
        return { key: move, label: `${BUTTON.ask}…`, onSelect: () => press("ask", task) };
      case "cant":
        return { key: move, label: `${BUTTON.cant}…`, onSelect: () => press("decline", task) };
      case "takeBack":
        return { key: move, label: "Забрать себе", onSelect: () => doing?.id && onTakeBack(doing.id) };
    }
  };
  const moves = ownMoves(task, { delegable, passable: canPass, doing }).map(item);
  if (items.length > 0 && moves.length > 0) items.push("separator");
  items.push(...moves);
  return items;
}

/**
 * Who does the work of the head's own order (D-223): the live subtask as the task's own subtasks say
 * it (the department's list — `lane` — until they are read), else the tap of «Делегировать» still in
 * its «Отменить» window. Null — nobody: the holder's keys are his.
 */
function useDoing(taskId: string, lane: TaskWithPeople | null): Doing | null {
  const departments = useDepartments();
  const subtasks = useSubtasks((departments.data?.length ?? 0) > 0 ? taskId : null);
  const delegating = useDelegating(taskId);
  const live = subtasks.data ? (delegatesByParent(subtasks.data).get(taskId) ?? null) : lane;
  if (live) return { id: live.id, name: live.assignee?.full_name ?? "", stage: STAGE_WORD[live.status], status: live.status };
  return delegating ? { id: null, name: delegating.name, stage: STAGE_WORD.sent, status: "sent" } : null;
}

/**
 * The person doing the work, in the place of the holder's keys (B-10, the phone's `DoingRow`):
 * «делает Ерлан · в работе», a click opens the subtask; a refusal in red, a hand-in in amber.
 */
function DoingLine({ doing, onOpen }: { doing: Doing; onOpen: (id: string) => void }) {
  const refused = doing.status === "declined";
  const color = refused ? "var(--danger)" : doing.status === "pending_review" ? "var(--warn)" : undefined;
  const words = (
    <>
      <GitBranch aria-hidden size={16} className="tasks-ico shrink-0" />
      <span className="min-w-0 truncate">
        делает {shortName(doing.name) || "сотрудник"} · <span style={color ? { color } : undefined}>{refused ? "не может" : doing.stage}</span>
      </span>
    </>
  );
  const box = "inline-flex h-9 min-w-0 items-center gap-2 rounded-[8px] px-3 text-[14px] leading-5 text-muted";
  return doing.id ? (
    <button
      type="button"
      onClick={() => doing.id && onOpen(doing.id)}
      // the words stand on the sheet's vertical, the plate under the mouse reaches out past it
      className={`${box} -ml-3 transition-colors duration-[140ms] hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40`}
      title="Открыть подзадачу"
      data-testid="desk-own-doing"
      data-stage={doing.status}
    >
      {words}
      <ChevronRight aria-hidden size={14} className="tasks-ico shrink-0" />
    </button>
  ) : (
    <p className={`${box} -ml-3`} data-testid="desk-own-doing" data-stage="pending">
      {words}
    </p>
  );
}

/**
 * The head's own order in the right-hand panel (D-229) — the holder's side of a task on the desk: its
 * stage, the task it came from, who gave it and by when, who does it if he delegated it and when it
 * moved («Делегировал Стасу · 11:49 · Стас принял · 11:52»), the phone's three keys of a holder
 * (`EmployeeKeys` — «Делегировать» in the place of «Уточнить» while he may delegate it) and «Ещё»
 * with the rest, what the task is about, the thread and the answer field. The sheets the keys open
 * are the phone's, drawn as dialogs on the desk. Delegated, the keys step aside for the person doing
 * the work — «Не могу» over a live subtask is refused by the server anyway (`subtask_open`, B-10).
 */
export function HeadOwnPanel({
  taskId,
  me,
  actions,
  now,
  delegate,
  branch,
  controls,
  onOpenTask,
  wide = false,
}: {
  taskId: string;
  me: Me;
  actions: TaskActions;
  now: Date;
  /** the live subtask of this task as the department's list has it (`delegatesByParent`) */
  delegate: TaskWithPeople | null;
  branch: ReadonlySet<string>;
  controls: Controls;
  onOpenTask: (id: string) => void;
  /** the panel under the cards (D-233, D-240): the task on the left, its thread on the right */
  wide?: boolean;
}) {
  const { task, messages } = useTaskThread(taskId);
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const doing = useDoing(taskId, delegate);
  const data = task.data;
  if (!data) {
    const load = loadStateOf(task);
    // under the cards the sheet has no margins of its own: the words bring them
    const edge = wide ? "px-7 pt-4" : "";
    return load.kind === "failed" ? (
      <div className={`pr-9 ${edge}`} data-testid="desk-own-panel">
        <LoadFailure what="задачу" offline={load.offline} busy={task.isFetching} onRetry={() => void task.refetch()} />
      </div>
    ) : (
      <SkeletonGroup className={`flex flex-col gap-3 pr-9 ${edge} ${wide ? "max-w-[640px]" : ""}`}>
        <Bone h={28} w="60%" />
        <Bone h={24} />
        <Bone h={48} />
      </SkeletonGroup>
    );
  }
  const delegable = canDelegate(data, me, branch.size > 0, doing !== null);
  // passed down, the order stands at «Делегирована · Ерлан · в работе» in its holder's words and
  // colours (D-269) — from the tap of «Делегировать» on, its «Отменить» window included
  const relay = doing ? relayStage(data, { status: doing.status, assignee: { full_name: doing.name } }, me.userId, now) : null;
  const due = deadlineLabel(data, now);
  const menu = ownMenu(data, { me, branch, doing, press: controls.press, canPass: controls.canPass(data), onTakeBack: (id) => actions.revoke(id) });
  const said = (messages.data ?? []).filter((message) => message.type === "text" || message.type === "voice" || message.type === "photo").length;

  // the task itself: its head, the holder's keys, what it is about
  const about = (
    <>
      <header className="tasks-head">
        <div className="tasks-topbar flex min-h-8 items-center gap-3 pr-11">
          <span
            className={`tasks-stage desk-label min-w-0 truncate uppercase ${relay ? "" : "text-muted"}`}
            style={relay ? { color: TONE_VAR[relay.tone] } : undefined}
            data-testid="desk-own-stage"
            data-relay={relay ? relay.reader : undefined}
            title={relay?.text}
          >
            {relay ? relay.text : statusWord(data, "employee", now)}
          </span>
        </div>
        <ParentCrumb task={data} onOpen={onOpenTask} />
        <h2 className="desk-task-title tasks-title text-[20px] leading-[26px] [overflow-wrap:anywhere]">{data.title}</h2>
        <dl className="tasks-fields grid gap-x-3">
          {isDepartmentTask(data) ? null : (
            <Field label="Выдал" icon={<UserRoundPen size={14} />}>
              <span className="truncate">{shortName(data.author?.full_name) || "—"}</span>
            </Field>
          )}
          <TaskLineage task={data} now={now} onOpen={onOpenTask} />
          <Field label="Срок" icon={<CalendarClock size={14} />}>
            <When overdue={due.overdue}>{due.text}</When>
          </Field>
        </dl>
        <HandoffBranch task={data} messages={messages.data} now={now} meId={me.userId} />
        {/* the director's reaction, as the phone's screen of the task says it (D-237, D-245) */}
        <HolderReaction taskId={data.id} className="mt-3 self-start" />
      </header>

      <div className="tasks-keys flex items-start gap-2">
        {doing ? (
          // the work is passed down: the person doing it stands where the holder's keys were (D-223, B-10)
          <div className="flex min-w-0 flex-1">
            <DoingLine doing={doing} onOpen={onOpenTask} />
          </div>
        ) : (
          <EmployeeKeys status={data.status} onPress={(action) => controls.press(action, data)} delegable={delegable} className="!mt-0 min-w-0 flex-1" />
        )}
        {menu.length > 0 ? (
          <>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={Boolean(menuAt)}
              title="Все действия · ."
              data-testid="desk-own-more"
              data-desk-more={data.id}
              onClick={(event) => setMenuAt(menuAt ? null : event.currentTarget)}
              className={MORE_WORD}
            >
              <Ellipsis aria-hidden size={16} className="tasks-ico" />
              <span>Ещё</span>
            </button>
            <Menu open={Boolean(menuAt)} onClose={() => setMenuAt(null)} anchor={menuAt} items={menu} align="end" width={260} label="Все действия" />
          </>
        ) : null}
      </div>

      {data.body || data.source_audio_path ? (
        <div className="tasks-about" data-testid="desk-own-about">
          {data.body ? <p className="tasks-body max-w-[76ch] whitespace-pre-line text-[14px] leading-5 [overflow-wrap:anywhere]">{data.body}</p> : null}
          {data.source_audio_path ? (
            <div className="tasks-audio mt-3 max-w-[360px]">
              <AudioOriginal path={data.source_audio_path} />
            </div>
          ) : null}
        </div>
      ) : null}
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
        <DeskThread taskId={data.id} me={me} messages={messages.data} loading={messages.isLoading} load={loadStateOf(messages)} onRetry={() => void messages.refetch()} actions={actions} />
      </div>
      <div className="tasks-dock sticky -bottom-6 z-[1] -mx-5 -mb-6 bg-surface px-5 pb-7 pt-2">
        {data.status === "revoked" ? (
          // taken back or passed on: the phone's words (D-142, D-226)
          <p className="pb-2 text-[13px] leading-5 text-muted" data-testid="thread-closed">
            {closedThreadNote(data)}
          </p>
        ) : (
          <DeskComposer taskId={data.id} me={me} actions={actions} placeholder="Написать…" />
        )}
      </div>
    </>
  );

  if (wide) {
    return (
      // under the cards (D-233): two halves, each with its own scroll — as the director's panel
      <div className="tasks-wide" data-testid="desk-own-panel" data-task-id={taskId}>
        <div className="tasks-wide-main">{about}</div>
        <div className="tasks-wide-thread">{thread}</div>
      </div>
    );
  }
  return (
    <div className="flex flex-col" data-testid="desk-own-panel" data-task-id={taskId}>
      {about}
      {thread}
    </div>
  );
}
