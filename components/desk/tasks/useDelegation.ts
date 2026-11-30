"use client";

import { useDepartments } from "@/lib/people/org-queries";
import { delegatesByParent } from "@/lib/tasks/department";
import { useSubtasks } from "@/lib/tasks/department-queries";
import type { TaskWithPeople } from "@/lib/tasks/queries";

/** The subtasks of a task, read only where a task can have them: a company with departments. */
export function useDelegation(task: TaskWithPeople) {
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
