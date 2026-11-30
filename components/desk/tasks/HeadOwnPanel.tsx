"use client";

import { CalendarClock, Ellipsis, MessagesSquare, UserRoundPen } from "lucide-react";
import { useState, type CSSProperties } from "react";

import { Menu, type MenuItem } from "@/components/desk/ui/Menu";
import { When } from "@/components/desk/ui/When";
import { AudioOriginal } from "@/components/tasks/AudioOriginal";
import { EmployeeKeys, DELEGATE_KEY, type EmployeeAction } from "@/components/tasks/list/EmployeeKeys";
import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";
import { loadStateOf } from "@/lib/desk/tasks";
import { shortName } from "@/lib/people/names";
import { canDelegate, isDepartmentTask } from "@/lib/tasks/department";
import { isWorking } from "@/lib/tasks/lifecycle";
import type { TaskActions } from "@/lib/tasks/mutations";
import { statusWord } from "@/lib/tasks/overview";
import { useTaskThread, type Me, type TaskWithPeople } from "@/lib/tasks/queries";
import { BUTTON, deadlineLabel } from "@/lib/tasks/status-text";

import { DeskComposer, DeskThread } from "./DeskThread";
import { LoadFailure } from "./LoadState";
import { Field, MORE_WORD } from "./TaskParts";
import { HandoffBranch, ParentCrumb, TaskLineage } from "./TaskLineage";

type Controls = { press: (action: EmployeeAction, task: TaskWithPeople, card?: HTMLElement | null) => void; canPass: (task: TaskWithPeople) => boolean };

/**
 * Everything the head may do to his own order, as a menu — the row's «⋯» and the panel's «Ещё» say
 * the same (D-229): the holder's moves of his phone (`useEmployeeControls`), «Делегировать…» to his
 * people, «Передать…» to anybody of the team (D-226), «Уточнить…».
 */
export function ownMenu(
  task: TaskWithPeople,
  {
    me,
    branch,
    delegated,
    press,
    canPass,
    onOpen,
  }: { me: Me; branch: ReadonlySet<string>; delegated: boolean; press: Controls["press"]; canPass: boolean; onOpen?: () => void },
): MenuItem[] {
  const items: MenuItem[] = [];
  if (onOpen) items.push({ key: "open", label: "Открыть", hint: "Enter", onSelect: onOpen });
  const moves: MenuItem[] = [];
  if (task.status === "sent") moves.push({ key: "accept", label: BUTTON.accept, onSelect: () => press("accept", task) });
  if (task.status === "rework" || isWorking(task.status)) moves.push({ key: "complete", label: `${BUTTON.complete}…`, onSelect: () => press("complete", task) });
  if (canDelegate(task, me, branch.size > 0, delegated)) moves.push({ key: "delegate", label: `${DELEGATE_KEY}…`, onSelect: () => press("delegate", task) });
  if (canPass) moves.push({ key: "pass", label: "Передать…", onSelect: () => press("pass", task) });
  if (task.status === "sent" || task.status === "rework" || isWorking(task.status)) {
    moves.push({ key: "ask", label: `${BUTTON.ask}…`, onSelect: () => press("ask", task) });
    moves.push({ key: "cant", label: `${BUTTON.cant}…`, onSelect: () => press("decline", task) });
  }
  if (items.length > 0 && moves.length > 0) items.push("separator");
  items.push(...moves);
  return items;
}

/**
 * The head's own order in the right-hand panel (D-229) — the holder's side of a task on the desk: its
 * stage, the task it came from, who gave it and by when, who does it if he delegated it and when it
 * moved («Делегировал Стасу · 11:49 · Стас принял · 11:52»), the phone's three keys of a holder
 * (`EmployeeKeys` — «Делегировать» in the place of «Уточнить» while he may delegate it) and «Ещё»
 * with the rest, what the task is about, the thread and the answer field. The sheets the keys open
 * are the phone's, drawn as dialogs on the desk.
 */
export function HeadOwnPanel({
  taskId,
  me,
  actions,
  now,
  delegated,
  branch,
  controls,
  onOpenTask,
}: {
  taskId: string;
  me: Me;
  actions: TaskActions;
  now: Date;
  delegated: boolean;
  branch: ReadonlySet<string>;
  controls: Controls;
  onOpenTask: (id: string) => void;
}) {
  const { task, messages } = useTaskThread(taskId);
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const data = task.data;
  if (!data) {
    const load = loadStateOf(task);
    return load.kind === "failed" ? (
      <div className="pr-9" data-testid="desk-own-panel">
        <LoadFailure what="задачу" offline={load.offline} busy={task.isFetching} onRetry={() => void task.refetch()} />
      </div>
    ) : (
      <SkeletonGroup className="flex flex-col gap-3 pr-9">
        <Bone h={28} w="60%" />
        <Bone h={24} />
        <Bone h={48} />
      </SkeletonGroup>
    );
  }
  const delegable = canDelegate(data, me, branch.size > 0, delegated);
  const due = deadlineLabel(data, now);
  const menu = ownMenu(data, { me, branch, delegated, press: controls.press, canPass: controls.canPass(data) });
  const said = (messages.data ?? []).filter((message) => message.type === "text" || message.type === "voice" || message.type === "photo").length;

  return (
    <div className="flex flex-col" data-testid="desk-own-panel" data-task-id={taskId}>
      <header className="tasks-head">
        <div className="tasks-topbar flex min-h-8 items-center gap-3 pr-11">
          <span className="tasks-stage desk-label min-w-0 truncate uppercase text-muted" data-testid="desk-own-stage">
            {statusWord(data, "employee", now)}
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
        <HandoffBranch task={data} messages={messages.data} now={now} />
      </header>

      <div className="tasks-keys flex items-start gap-2">
        <EmployeeKeys status={data.status} onPress={(action) => controls.press(action, data)} delegable={delegable} className="!mt-0 min-w-0 flex-1" />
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
          <p className="pb-2 text-[13px] leading-5 text-muted">Задача закрыта — переписка закрыта</p>
        ) : (
          <DeskComposer taskId={data.id} me={me} actions={actions} placeholder="Написать…" />
        )}
      </div>
    </div>
  );
}
