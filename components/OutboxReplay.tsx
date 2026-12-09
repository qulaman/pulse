"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { onlineManager, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/Toast";
import { insertMessage } from "@/lib/media/message";
import { bindOutboxOwner, bindOutboxTapper, outboxSize, replayOutbox, staleWords, subscribeOutbox, takeStale, turnsWaiting } from "@/lib/outbox";
import { ME_KEY } from "@/lib/people/me";
import { kickPush } from "@/lib/push/client";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { taskKeys } from "@/lib/tasks/queries";

/** The person of the session in this tab — read from the session itself, not from /api/me. */
async function sessionUser(): Promise<string | null> {
  try {
    const { data } = await createBrowserSupabase().auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

/**
 * A task's status as the person may read it (RLS): a move refused as «статус уже изменился» on a task
 * revoked meanwhile is said «задачу отозвали» (D-266). Null — not readable now.
 */
async function taskStatus(taskId: string): Promise<string | null> {
  const { data } = await createBrowserSupabase().from("tasks").select("status").eq("id", taskId).maybeSingle();
  return (data as { status?: string } | null)?.status ?? null;
}

/** While something waits, the outbox is tried again this often — and twice as rarely after each try that sent nothing. */
const RETRY_MS = 20_000;
const RETRY_MAX_MS = 5 * 60_000;

/**
 * On app start: whatever a previous session could not send (lib/outbox.ts) goes out now,
 * once, under its original idempotency key, and the task lists refresh. Also when the
 * network comes back, when the app is looked at again, and — while anything is left — on a
 * timer: a tap that ran out of its retries on a weak signal waits here with the phone «online»
 * all along, so no event will ever come for it.
 *
 * Only the signed-in person's taps go (lib/outbox.ts): the session is read before every pass and on
 * every sign-in or sign-out. A tap is stamped with who the screen shows as signed in (the cached
 * `["me"]`), else with the session — an app started offline on an expired token has no session to
 * read, and its taps must not go out later under whoever signs in next (D-255).
 */
export function OutboxReplay() {
  const queryClient = useQueryClient();
  const pathname = usePathname();

  // set while rendering, before any screen below can take a tap
  useState(() => {
    bindOutboxTapper(() => queryClient.getQueryData<{ userId?: string }>(ME_KEY)?.userId ?? null);
    return null;
  });

  // a sign-out lands on /login and a sign-in leaves it — both by the server, which this tab's client
  // does not hear: the person is read again on every screen change, before anybody taps there
  useEffect(() => {
    let alive = true;
    void sessionUser().then((userId) => {
      if (alive) bindOutboxOwner(userId);
    });
    return () => {
      alive = false;
    };
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let delay = RETRY_MS;
    const later = () => {
      if (cancelled || timer !== null) return;
      if (outboxSize() === 0) {
        // nothing waits: the next thing to wait starts at the short pace
        delay = RETRY_MS;
        return;
      }
      timer = setTimeout(() => {
        timer = null;
        void run();
      }, delay);
    };
    const run = async () => {
      if (running) return;
      running = true;
      try {
        const moved = await send();
        // stepping aside for a mutation is not a failed try: the pace stays
        if (moved !== null) delay = moved ? RETRY_MS : Math.min(delay * 2, RETRY_MAX_MS);
      } finally {
        running = false;
        later();
      }
    };
    /** One pass over the outbox: true — something left it; null — not tried, a mutation is on its way. */
    const send = async (): Promise<boolean | null> => {
      // whose taps go now: the person of this very session (a shared phone may have changed hands)
      const userId = await sessionUser();
      if (cancelled) return false;
      bindOutboxOwner(userId);
      if (!userId) return false;
      // reading the outbox drops what waited too long to still mean anything — and says so (D-130)
      const size = outboxSize();
      // «без связи» only when there was none: a tap the server kept failing is said so (D-266)
      const dropped = staleWords(takeStale());
      if (dropped) toast(dropped);
      if (size === 0) return false;
      // a mutation of this session still on its way — paused or retrying — sends its own call and
      // clears its own entry: the outbox waits for it and comes back on the timer. One only waiting for
      // its turn behind a call the outbox keeps (its own mutation gave up, or an earlier session's) does
      // not hold the pass: the pass sends that call, and the waiting one goes after it (D-266)
      const pending = queryClient.getMutationCache().getAll().filter((m) => m.state.status === "pending").length;
      if (pending > turnsWaiting()) return null;
      const { sent, refused } = await replayOutbox(insertMessage, taskStatus);
      if (cancelled || sent + refused.length === 0) return false;
      if (sent > 0) kickPush();
      void queryClient.invalidateQueries({ queryKey: taskKeys.root });
      void queryClient.invalidateQueries({ queryKey: ["task-thread"] });
      // the dictionary's words and names go through the same outbox (D-111)
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
      void queryClient.invalidateQueries({ queryKey: ["people"] });
      void queryClient.invalidateQueries({ queryKey: ["dictionary"] });
      // and «Сдать отчёт» (D-152): the day, the history and the director's «Отчёты» read it again
      // (dailyReportKeys.root — spelled out so the app shell does not pull the module's queries in)
      void queryClient.invalidateQueries({ queryKey: ["daily-report"] });
      if (sent > 0) toast(sent === 1 ? "Отправил то, что ждало связи" : `Отправил ${sent}, что ждало связи`);
      // the server refused a tap made without network (the task moved on meanwhile): the person
      // hears it in the server's words instead of finding the tap silently gone (D-130)
      if (refused.length > 0) {
        toast(
          refused.length === 1
            ? `Не прошло то, что ждало связи: ${refused[0]}`
            : `Не прошло ${refused.length} из того, что ждало связи: ${refused[0]}`,
        );
      }
      return true;
    };
    const now = () => {
      delay = RETRY_MS;
      void run();
    };
    // a sign-in or a sign-out in this tab: the taps made from now on are the new person's
    const { data: auth } = createBrowserSupabase().auth.onAuthStateChange((_event, session) => {
      bindOutboxOwner(session?.user.id ?? null);
    });
    void run();
    const offOnline = onlineManager.subscribe((online) => {
      if (online) now();
    });
    // something new waits: the timer starts if it is not running
    const offOutbox = subscribeOutbox(later);
    const onVisible = () => {
      if (document.visibilityState === "visible") now();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      auth.subscription.unsubscribe();
      if (timer !== null) clearTimeout(timer);
      offOnline();
      offOutbox();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [queryClient]);

  return null;
}
