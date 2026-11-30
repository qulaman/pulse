"use client";

import { CornerLeftUp, GitBranch, UserRoundPen } from "lucide-react";

import { useAvatars } from "@/components/desk/ui/Face";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import { DESK_STATUS_LABEL } from "@/lib/desk/tasks";
import { shortName } from "@/lib/people/names";
import { useDepartments } from "@/lib/people/org-queries";
import { delegatesByParent, isDepartmentTask, isDirectorTask } from "@/lib/tasks/department";
import { useSubtasks } from "@/lib/tasks/department-queries";
import { useTask, type TaskWithPeople } from "@/lib/tasks/queries";
import { isOverdue } from "@/lib/tasks/status-text";

import { FaceName } from "./Face";
import { Field } from "./TaskParts";

const LINK =
  "tasks-field-button -ml-1.5 inline-flex min-w-0 items-center gap-1.5 rounded-[2px] px-1.5 transition-colors duration-[140ms] hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40";

/** The subtask's stage in the director's word, a late one said so. */
function stageWord(task: TaskWithPeople, now: Date): string {
  return isOverdue(task, now) ? "просрочена" : DESK_STATUS_LABEL[task.status].toLowerCase();
}

/**
 * The rows of a task's head that tie it to a department (D-222, D-223), right under «Кому»:
 * - a department's task — «Выдал: Марат · Продажи» (the head issued it, the director may run it);
 * - the director's task its head passed down — «Делает: Ерлан · в работе», a click opens the
 *   subtask in the same panel; once that is accepted — «Подзадача: Ерлан · готово».
 * Nothing in a company without departments: no row, no read.
 */
export function TaskLineage({ task, now, onOpen }: { task: TaskWithPeople; now: Date; onOpen: (id: string) => void }) {
  const departments = useDepartments();
  const list = departments.data ?? [];
  const has = list.length > 0;
  const subtasks = useSubtasks(has && isDirectorTask(task) ? task.id : null);
  const avatars = useAvatars();
  if (!has) return null;

  const department = isDepartmentTask(task) ? (list.find((one) => one.id === task.department_id) ?? null) : null;
  const rows = subtasks.data ?? [];
  const live = delegatesByParent(rows).get(task.id) ?? null;
  // accepted and gone up: the newest one still leads to its history
  const last = live ?? rows.find((one) => one.status === "done") ?? null;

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
  return (
    <button
      type="button"
      onClick={() => onOpen(parentId)}
      className="tasks-crumb -ml-1 mb-1 inline-flex max-w-full items-center gap-1.5 self-start rounded-[4px] px-1 text-[13px] leading-5 text-muted transition-colors duration-[140ms] hover:bg-surface-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      title="Открыть задачу директора"
      data-testid="desk-task-parent"
    >
      <CornerLeftUp aria-hidden size={14} className="tasks-ico shrink-0" />
      <span className="shrink-0">Задача директора ·</span>
      <span className="min-w-0 truncate">{title ? `«${title}»` : "…"}</span>
    </button>
  );
}
