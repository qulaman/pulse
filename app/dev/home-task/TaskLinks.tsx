"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { TaskCardsOpen } from "@/components/tasks/TaskCardScreen";

import { SANDBOX_HOME, worldClient } from "./world";

const TASK_PATH = /^\/tasks\/([^/?#]+)$/;

/**
 * The cards of the home lead to `/tasks/<id>`, which needs a sign-in: here the same tap goes to the
 * sandbox's own task route by the same router call a link makes. The listener stands on `window`,
 * ahead of everything on the page, and only changes where the tap leads. `?flat` on the address —
 * without the move of the card into the screen: what the same tap cost before it.
 */
export function TaskLinks({ children }: { children: ReactNode }) {
  const router = useRouter();
  // read once, on the first address: the task's route has no query of its own. What it switches
  // draws nothing, so the server's answer and the browser's are the same markup either way
  const [flat] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("flat"));
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      const id = link ? TASK_PATH.exec(new URL((link as HTMLAnchorElement).href).pathname)?.[1] : null;
      if (!id) return;
      event.preventDefault();
      router.push(`${SANDBOX_HOME}/${id}`);
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, [router]);
  return (
    <>
      {/* the cards grow into the task's screen here as they do on `/feed` */}
      {flat ? null : <TaskCardsOpen cacheOf={worldClient} />}
      {children}
    </>
  );
}
