"use client";

import { Suspense } from "react";

import TasksPage from "@/app/(employee)/tasks/page";

/**
 * /dev/tasks-live — the real «Мои дела» (`app/(employee)/tasks/page.tsx`) outside its shell, with its real
 * actions: who the reader is, the tasks and every write come from the network, so the check that drives
 * this page answers them itself (Playwright `page.route`: `/api/me`, `rest/v1/*`, `/api/tasks/*`) — a
 * failed hand-in, a failed refusal (D-130) are played without a real database. Dev only.
 */
export default function TasksLiveSandbox() {
  return (
    <div className="app-shell flex min-h-dvh flex-col">
      <Suspense>
        <TasksPage />
      </Suspense>
    </div>
  );
}
