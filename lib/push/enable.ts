"use client";

import { toast } from "@/components/ui/Toast";
import { enablePush, pushPlatform, type PushState } from "@/lib/push/client";
import { pushEnabledToast } from "@/lib/push/words";

/**
 * «Включить» for this browser's push (D-114): asks the browser, subscribes, tells the server and
 * says how it went — `what` and the Android battery hint when allowed (D-125), the browser's ban
 * when refused, a failure when it broke. Resolves to the resulting state; null — it failed.
 */
export async function enablePushAndSay(what?: string): Promise<PushState | null> {
  try {
    const next = await enablePush();
    if (next === "granted") {
      const done = pushEnabledToast(pushPlatform(), what);
      toast(done.text, { lifetimeMs: done.lifetimeMs });
    } else if (next === "denied") toast("Уведомления запрещены в настройках браузера");
    return next;
  } catch {
    toast("Не получилось включить уведомления");
    return null;
  }
}
