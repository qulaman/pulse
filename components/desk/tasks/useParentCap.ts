"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { deadlineCap, type DeadlineCap } from "@/lib/desk/deadline-cap";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { taskKeys, type TaskWithPeople } from "@/lib/tasks/queries";

/** The task a subtask came from, as much as its screens say of it: its title, deadline and lane (D-223, D-242). */
export type ParentTask = Pick<TaskWithPeople, "id" | "title" | "deadline" | "department_id" | "delegated_from">;

/**
 * The task a subtask came from, read once — under the tasks' own key, so every task change reads it
 * again; the parent already open somewhere answers at once. `data`: the parent; null — not there for
 * this reader (RLS: a group's head does not see the director's order his own head passed down) or
 * gone: a one-row read with `maybeSingle`, so «0 rows» is an answer, never a failure asked again
 * (live pass 2026-12-01). Nothing is read for a task with no parent.
 */
export function useParentTask(id: string | null | undefined) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: [...taskKeys.root, "parent", id ?? ""] as const,
    enabled: Boolean(id),
    staleTime: 30_000,
    placeholderData: (): ParentTask | undefined => {
      const known = id ? queryClient.getQueryData<TaskWithPeople>(taskKeys.detail(id)) : undefined;
      return known ? { id: known.id, title: known.title, deadline: known.deadline, department_id: known.department_id, delegated_from: known.delegated_from } : undefined;
    },
    queryFn: async (): Promise<ParentTask | null> => {
      const { data, error } = await createBrowserSupabase()
        .from("tasks")
        .select("id, title, deadline, department_id, delegated_from")
        .eq("id", id as string)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

/**
 * The cap on a subtask's deadline (D-242): its parent's deadline (`useParentTask`). Not read yet, or not
 * for this reader — no cap: the database still refuses a later one (`deadline_past_parent`).
 */
export function useParentCap(task: { delegated_from?: string | null } | null | undefined, now: Date): DeadlineCap | null {
  const parent = useParentTask(task?.delegated_from);
  return task ? deadlineCap(task, parent.data, now) : null;
}
