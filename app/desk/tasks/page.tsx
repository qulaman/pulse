"use client";

import { Suspense } from "react";

import { useDeskScope } from "@/components/desk/DeskScope";
import { HeadTasksScreen } from "@/components/desk/tasks/HeadTasks";
import { TasksScreen, TasksSkeleton } from "@/components/desk/tasks/TasksScreen";

/**
 * «Задачи» of the desk (D-153, tasks/022 A): the screen reads its address — `?tab`, `?who`, `?q`, `?id`.
 * A head of a department has his own (D-229): «Мои дела · Отдел» and «Новая задача» (`?view`, `?new`).
 */
export default function Page() {
  const { role } = useDeskScope();
  return <Suspense fallback={<TasksSkeleton moment={role === "director"} cards lanes={role === "manager"} />}>{role === "manager" ? <HeadTasksScreen /> : <TasksScreen />}</Suspense>;
}
