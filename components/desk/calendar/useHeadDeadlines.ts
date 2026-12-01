"use client";

import { useMemo } from "react";

import { headDeadlineTasks } from "@/lib/calendar/head-deadlines";
import { useMyBranch } from "@/lib/people/org-queries";
import { useHeadTasks } from "@/lib/tasks/department-queries";
import { useMyTasks, type Me, type TaskWithPeople } from "@/lib/tasks/queries";

const NONE: TaskWithPeople[] = [];

/**
 * A head's «Сроки задач» on the calendar (D-245): his own orders and the work of his branch he runs,
 * read by the same queries as his «Задачи» (one cache, live). Not a head — nothing is read.
 */
export function useHeadDeadlines(me: Me | undefined): TaskWithPeople[] {
  const head = me?.role === "manager";
  const userId = head ? me.userId : undefined;
  const own = useMyTasks(userId);
  const { department, reach } = useMyBranch(userId, head);
  const rows = useHeadTasks(userId, reach, head && Boolean(department));
  return useMemo(
    () => (head && me ? headDeadlineTasks(own.data ?? NONE, rows.data ?? NONE, me, reach) : NONE),
    [head, me, own.data, rows.data, reach],
  );
}
