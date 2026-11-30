"use client";

import { CornerLeftUp, GitBranch, UserRoundPen } from "lucide-react";

import { useAvatars } from "@/components/desk/ui/Face";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import { DESK_STATUS_LABEL } from "@/lib/desk/tasks";
import { shortName } from "@/lib/people/names";
import { useDepartments } from "@/lib/people/org-queries";
import { delegatesByParent, isDepartmentTask } from "@/lib/tasks/department";
import { useSubtasks } from "@/lib/tasks/department-queries";
import { delegatedAtOf, handoffLine, handoffSteps, passedByHolderOf, passedFromOf } from "@/lib/tasks/handoffs";
import { useTask, type TaskMessage, type TaskWithPeople } from "@/lib/tasks/queries";
import { isOverdue } from "@/lib/tasks/status-text";

import { FaceName } from "./Face";
import { Field } from "./TaskParts";

const LINK =
  "tasks-field-button -ml-1.5 inline-flex min-w-0 items-center gap-1.5 rounded-[2px] px-1.5 transition-colors duration-[140ms] hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40";

/** The subtask's stage in the reader's word, a late one said so. */
function stageWord(task: TaskWithPeople, now: Date): string {
  return isOverdue(task, now) ? "просрочена" : DESK_STATUS_LABEL[task.status].toLowerCase();
}

/** The subtasks of a task, read only where a task can have them: a company with departments. */
function useDelegation(task: TaskWithPeople) {
  const departments = useDepartments();
  const list = departments.data ?? [];
  const has = list.length > 0;
  const subtasks = useSubtasks(has ? task.id : null);
  const rows = subtasks.data ?? [];
  const live = delegatesByParent(rows).get(task.id) ?? null;
  // accepted and gone up: the newest one still leads to its history
  const last = live ?? rows.find((one) => one.status === "done") ?? null;
  return { has, list, live, last };
}

/**
 * The rows of a task's head that tie it to a department (D-222, D-223, D-226), right under «Кому»:
 * - a department's task — «Выдал: Марат · Продажи» (the head issued it);
 * - a task its holder delegated — «Делает: Ерлан · в работе», a click opens the subtask in the same
 *   panel; once that is accepted — «Подзадача: Ерлан · готово».
 * Nothing in a company without departments: no row, no read.
 */
export function TaskLineage({ task, now, onOpen }: { task: TaskWithPeople; now: Date; onOpen: (id: string) => void }) {
  const { has, list, live, last } = useDelegation(task);
  const avatars = useAvatars();
  if (!has) return null;
  const department = isDepartmentTask(task) ? (list.find((one) => one.id === task.department_id) ?? null) : null;

  return (
    <>
      {isDepartmentTask(task) ? (
        <Field label="Выдал" icon={<UserRoundPen size={14} />}>
          <span className="inline-flex min-w-0 items-center gap-1.5" data-testid="desk-task-issuer">
            <span className="truncate">{shortName(task.author?.full_name) || "—"}</span>
            {department ? <span className="truncate text-muted">· {department.name}</span> : null}
          </span>
        </Field>
      ) : null}
      {last ? (
        <Field label={live ? "Делает" : "Подзадача"} icon={<GitBranch size={14} />}>
          <Tooltip label="Открыть подзадачу" side="bottom" className="flex min-w-0">
            <button type="button" onClick={() => onOpen(last.id)} className={LINK} data-testid="desk-task-delegate">
              <FaceName id={last.assignee_id} name={last.assignee?.full_name} avatar={avatars.get(last.assignee_id)} size={20} />
              <span className={`shrink-0 ${isOverdue(last, now) ? "text-danger" : "text-muted"}`}>· {stageWord(last, now)}</span>
            </button>
          </Tooltip>
        </Field>
      ) : null}
    </>
  );
}

/**
 * Who the work went to and when, under the task's four steps (D-226, the owner: «когда передал и
 * когда подчинённый взял»): «Делегировал Стасу · 11:49 · Стас принял · 11:52 · Стас сдал · 14:10»;
 * a task passed on — «Передал Айгуль · 11:49», its copy — «передал Марат · 11:49». The steps are the
 * phone's (`handoffSteps`, lib/tasks/handoffs.ts): the system lines of the thread and the subtask's
 * own times. Nothing to say — nothing drawn.
 */
export function HandoffBranch({ task, messages, now }: { task: TaskWithPeople; messages: readonly TaskMessage[] | undefined; now: Date }) {
  const { last } = useDelegation(task);
  const steps = handoffSteps({
    delegate: last,
    delegatedAt: last ? delegatedAtOf(messages, last.id) : null,
    passed: task.status === "revoked" && task.passed_to ? passedByHolderOf(messages, task) : null,
    passedFrom: passedFromOf(messages),
  });
  if (steps.length === 0) return null;
  return (
    <ol className="tasks-handoffs mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] leading-4 text-muted" data-testid="desk-task-handoffs">
      {steps.map((step, index) => (
        <li key={step.key} className={`inline-flex items-center gap-1.5 ${step.state === "bad" ? "text-danger" : ""}`} data-step={step.key}>
          {index > 0 ? <span aria-hidden>·</span> : null}
          <span className="nums">{handoffLine(step, now)}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The line over a subtask's title (D-223): «Задача директора · «…»» — the task that stays on the
 * head, a click away in the same panel. Gone (deleted) or not for this reader: no line, never a guess.
 */
export function ParentCrumb({ task, onOpen }: { task: TaskWithPeople; onOpen: (id: string) => void }) {
  if (!task.delegated_from) return null;
  return <ParentLink parentId={task.delegated_from} onOpen={onOpen} />;
}

function ParentLink({ parentId, onOpen }: { parentId: string; onOpen: (id: string) => void }) {
  const parent = useTask(parentId);
  const title = parent.data?.title;
  if (!title && !parent.isLoading) return null;
  // the task it came from is the director's or a head's above: say whose
  const whose = parent.data && isDepartmentTask(parent.data) ? "Задача руководителя" : "Задача директора";
  return (
    <button
      type="button"
      onClick={() => onOpen(parentId)}
      className="tasks-crumb -ml-1 mb-1 inline-flex max-w-full items-center gap-1.5 self-start rounded-[4px] px-1 text-[13px] leading-5 text-muted transition-colors duration-[140ms] hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      title={`Открыть: ${whose.toLowerCase()}`}
      data-testid="desk-task-parent"
    >
      <CornerLeftUp aria-hidden size={14} className="tasks-ico shrink-0" />
      <span className="shrink-0">{whose} ·</span>
      <span className="min-w-0 truncate">{title ? `«${title}»` : "…"}</span>
    </button>
  );
}
