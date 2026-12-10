"use client";

import { CornerLeftUp, GitBranch, UserRoundPen } from "lucide-react";

import { useAvatars } from "@/components/desk/ui/Face";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import { parentWords } from "@/lib/desk/departments";
import { DESK_STATUS_LABEL } from "@/lib/desk/tasks";
import { shortName } from "@/lib/people/names";
import { isDepartmentTask } from "@/lib/tasks/department";
import { aboveSteps, delegatedAtOf, handoffLine, handoffSteps, passedByHolderOf, passedFromOf } from "@/lib/tasks/handoffs";
import type { TaskMessage, TaskWithPeople } from "@/lib/tasks/queries";
import { isOverdue } from "@/lib/tasks/status-text";

import { FaceName } from "./Face";
import { Field } from "./TaskParts";
import { useDelegation } from "./useDelegation";
import { useParentTask } from "./useParentCap";

const LINK =
  "tasks-field-button -ml-1.5 inline-flex min-w-0 items-center gap-1.5 rounded-[2px] px-1.5 transition-colors duration-[140ms] hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40";

/** The subtask's stage in the reader's word, a late one said so. */
function stageWord(task: TaskWithPeople, now: Date): string {
  return isOverdue(task, now) ? "просрочена" : DESK_STATUS_LABEL[task.status].toLowerCase();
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
 * когда подчинённый взял»): «Делегировано Стасу · 11:49 · Стас · принято · 11:52 · Стас · сдано ·
 * 14:10»; a task passed on — «Передано Айгуль · 11:49», its copy — «передано от Марата · 11:49». The
 * steps are the phone's (`handoffSteps`, lib/tasks/handoffs.ts): the system lines of the thread and
 * the subtask's own times, said in the reader's words (D-269): to its holder the handed-in work is
 * «Ждёт вашей проверки» in amber, to the one above «Проверяет Марат» quietly. A subtask the reader did
 * and the head accepted, with the order above still open, says who checks that order now
 * (`aboveSteps`). Nothing to say — nothing drawn.
 */
export function HandoffBranch({ task, messages, now, meId }: { task: TaskWithPeople; messages: readonly TaskMessage[] | undefined; now: Date; meId: string }) {
  const { last } = useDelegation(task);
  const mine = task.assignee_id === meId;
  const steps = [
    ...handoffSteps({
      delegate: last,
      delegatedAt: last ? delegatedAtOf(messages, last.id) : null,
      // «Проверяет Аян»: the head accepts the person's work first, then the task goes up
      holder: task.assignee?.full_name ?? null,
      reader: mine ? "holder" : "above",
      passed: task.status === "revoked" && task.passed_to ? passedByHolderOf(messages, task) : null,
      passedFrom: passedFromOf(messages),
    }),
    // the reader did it: what became of the order above it
    ...(mine ? aboveSteps(task) : []),
  ];
  if (steps.length === 0) return null;
  return (
    <ol className="tasks-handoffs mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] leading-4 text-muted" data-testid="desk-task-handoffs">
      {steps.map((step, index) => (
        <li
          key={step.key}
          className={`inline-flex items-center gap-1.5 ${step.state === "bad" ? "text-danger" : step.state === "warn" ? "text-warn" : ""}`}
          style={step.state === "redo" ? { color: "var(--redo)" } : undefined}
          data-step={step.key}
        >
          {index > 0 ? <span aria-hidden>·</span> : null}
          <span className="nums">{handoffLine(step, now)}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The line over a subtask's title (D-223): «Задача директора · «…»» or «Задача руководителя · «…»» —
 * the task that stays on the head above, a click away in the same panel. Not there for this reader (a
 * group's head does not see the director's order his own head passed down), gone, or not read yet —
 * «Поручение выше», with no name and no link: never a guess, never a link that opens nothing.
 */
export function ParentCrumb({ task, onOpen }: { task: TaskWithPeople; onOpen: (id: string) => void }) {
  if (!task.delegated_from) return null;
  return <ParentLink parentId={task.delegated_from} onOpen={onOpen} />;
}

function ParentLink({ parentId, onOpen }: { parentId: string; onOpen: (id: string) => void }) {
  // one row with `maybeSingle`: «0 rows» is «not for this reader», not a failure asked again
  const parent = useParentTask(parentId).data;
  const whose = parentWords(parent);
  if (!parent) {
    return (
      <span className="tasks-crumb -ml-1 mb-1 inline-flex max-w-full items-center gap-1.5 self-start px-1 text-[13px] leading-5 text-muted" data-testid="desk-task-parent" data-known="false">
        <CornerLeftUp aria-hidden size={14} className="tasks-ico shrink-0" />
        <span className="shrink-0">{whose}</span>
      </span>
    );
  }
  const title = parent.title;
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
