"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import Link from "next/link";

import TaskThreadPage from "@/app/tasks/[id]/page";
import { TabBar } from "@/components/TabBar";
import { useHydrated } from "@/lib/useHydrated";

import { SANDBOX_HOME, worldClient } from "../world";

/**
 * A task of the sandbox's day on the app's own task page (`app/tasks/[id]/page.tsx`): its hooks read
 * the cache the home filled and the network the home's sandbox answers. Opened by a full load, it has
 * no day to read — the way back to the home is offered instead.
 */
export default function SandboxTaskPage() {
  const hydrated = useHydrated();
  const client = hydrated ? worldClient() : null;
  if (!hydrated) return null;
  if (!client) {
    return (
      <p className="p-6 text-[15px] leading-[21px] text-muted">
        Задача открывается с главного экрана песочницы —{" "}
        <Link href={SANDBOX_HOME} className="text-accent underline underline-offset-2">
          {SANDBOX_HOME}
        </Link>
      </p>
    );
  }
  return (
    <QueryClientProvider client={client}>
      <div className="app-shell flex min-h-dvh flex-col" data-testid="home-task-sandbox">
        <TaskThreadPage />
        <TabBar role="employee" />
      </div>
    </QueryClientProvider>
  );
}
