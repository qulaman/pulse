"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { deadlineCap, type DeadlineCap } from "@/lib/desk/deadline-cap";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { taskKeys, type TaskWithPeople } from "@/lib/tasks/queries";

/** The parent's deadline, and its lane: the words name whose the order is (D-242) */
type Parent = { deadline: string | null; department_id: string | null };

/**
 * The cap on a subtask's deadline (D-242): its parent's deadline, read once — under the tasks' own
 * key, so every task change reads it again; the parent already open somewhere answers at once. Nothing
 * is read for a task with no parent. Not read yet, or not for this reader — no cap: the database still
 * refuses a later one (`deadline_past_parent`).
 */
export function useParentCap(task: { delegated_from?: string | null } | null | undefined, now: Date): DeadlineCap | null {
  const queryClient = useQueryClient();
  const id = task?.delegated_from ?? null;
  const parent = useQuery({
    queryKey: [...taskKeys.root, "parent-deadline", id ?? ""] as const,
    enabled: Boolean(id),
    staleTime: 30_000,
    placeholderData: (): Parent | undefined => {
      const known = id ? queryClient.getQueryData<TaskWithPeople>(taskKeys.detail(id)) : undefined;
      return known ? { deadline: known.deadline, department_id: known.department_id } : undefined;
    },
    queryFn: async (): Promise<Parent | null> => {
      const { data, error } = await createBrowserSupabase().from("tasks").select("deadline, department_id").eq("id", id as string).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
  return task ? deadlineCap(task, parent.data, now) : null;
}
