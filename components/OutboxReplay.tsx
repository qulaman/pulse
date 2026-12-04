"use client";

import { useEffect } from "react";
import { onlineManager, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/Toast";
import { insertMessage } from "@/lib/media/message";
import { outboxSize, replayOutbox, subscribeOutbox, takeStale } from "@/lib/outbox";
import { kickPush } from "@/lib/push/client";
import { taskKeys } from "@/lib/tasks/queries";
import { pluralRu } from "@/lib/tasks/status-text";

/** While something waits, the outbox is tried again this often — and twice as rarely after each try that sent nothing. */
const RETRY_MS = 20_000;
const RETRY_MAX_MS = 5 * 60_000;

/**
 * On app start: whatever a previous session could not send (lib/outbox.ts) goes out now,
 * once, under its original idempotency key, and the task lists refresh. Also when the
 * network comes back, when the app is looked at again, and — while anything is left — on a
 * timer: a tap that ran out of its retries on a weak signal waits here with the phone «online»
 * all along, so no event will ever come for it.
 */
export function OutboxReplay() {
  const queryClient = useQueryClient();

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
      // reading the outbox drops what waited too long to still mean anything — and says so (D-130)
      const size = outboxSize();
      const dropped = takeStale();
      if (dropped > 0) {
        toast(`Не отправил ${dropped} ${pluralRu(dropped, ["действие", "действия", "действий"])}: больше суток без связи. Сделай ещё раз, если нужно`);
      }
      if (size === 0) return false;
      // a mutation of this session still on its way — paused or retrying — sends its own call and
      // clears its own entry: the outbox waits for it and comes back on the timer
      if (queryClient.getMutationCache().getAll().some((m) => m.state.status === "pending")) return null;
      const { sent, refused } = await replayOutbox(insertMessage);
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
      if (timer !== null) clearTimeout(timer);
      offOnline();
      offOutbox();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [queryClient]);

  return null;
}
