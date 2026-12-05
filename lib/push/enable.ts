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
  } catch (error) {
    // a refusal the server worded (an unsupported browser) is said in its words
    const words = (error as { messageRu?: unknown } | null)?.messageRu;
    toast(typeof words === "string" && words ? words : "Не получилось включить уведомления");
    return null;
  }
}
