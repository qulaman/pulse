"use client";

import { getPublicEnv } from "@/lib/env.public";
import { registerServiceWorker } from "@/lib/offline/worker";
import { base64UrlToBytes, madeWithKey } from "@/lib/push/keys";

export type PushState = "unsupported" | "no_keys" | "denied" | "granted" | "default";

export function pushState(): PushState {
  if (typeof window === "undefined") return "unsupported";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (!getPublicEnv().NEXT_PUBLIC_VAPID_PUBLIC_KEY) return "no_keys";
  return Notification.permission as PushState;
}

export type PushPlatform = { platform: "ios" | "android" | "other"; standalone: boolean };

/** iPhone gets Web Push only from the home-screen app (iOS 16.4+): the words differ by platform. */
export function pushPlatform(): PushPlatform {
  if (typeof window === "undefined") return { platform: "other", standalone: false };
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone === true;
  const ua = nav.userAgent;
  const platform = /iPhone|iPad|iPod/i.test(ua) ? "ios" : /Android/i.test(ua) ? "android" : "other";
  return { platform, standalone };
}

/** Register the worker (idempotent) so a push arrives even before the person ever tapped «Включить». */
export async function registerWorker(): Promise<ServiceWorkerRegistration | null> {
  if (pushState() === "unsupported") return null;
  return registerServiceWorker();
}

/** `fresh`: made just now — the server has never heard of it. */
type Current = { subscription: PushSubscription; fresh?: boolean; replaces?: string };

/**
 * This browser's subscription — made when there is none and `create` is set. One made with
 * another server key (D-125) is worthless: the push service answers 403 to every push for it,
 * so with `create` it is replaced, and the old endpoint travels along for the server to forget.
 */
async function currentSubscription(create: boolean): Promise<Current | null> {
  // no worker (a failed registration) — `ready` would wait forever
  if (!(await registerWorker())) return null;
  // subscribe only through an ACTIVE worker: on the very first start the fresh registration is
  // still installing and `subscribe` fails («no active Service Worker») — found by smoke:push
  const registration = await navigator.serviceWorker.ready;
  const key = getPublicEnv().NEXT_PUBLIC_VAPID_PUBLIC_KEY as string;
  const existing = await registration.pushManager.getSubscription();
  // `options` is missing on older Safari: a browser that does not say counts as ours
  if (existing && (!create || madeWithKey(existing.options?.applicationServerKey, key))) return { subscription: existing };
  if (!create) return null;
  let replaces: string | undefined;
  if (existing) {
    replaces = existing.endpoint;
    // a browser holds one subscription per worker: the foreign one has to go first
    await existing.unsubscribe();
  }
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(key) });
  return { subscription, fresh: true, replaces };
}

async function tellServer({ subscription, replaces }: Current): Promise<void> {
  const json = subscription.toJSON();
  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: json.keys,
      user_agent: navigator.userAgent.slice(0, 300),
      ...(replaces && replaces !== json.endpoint ? { replaces } : {}),
    }),
  });
  if (res.ok) return;
  // a browser whose push service the server does not take: «Включить» says the server's words
  const body = (await res.json().catch(() => null)) as { error?: { code?: unknown; message_ru?: unknown } } | null;
  const words = body?.error?.code === "endpoint_unsupported" ? body.error.message_ru : null;
  throw typeof words === "string" ? Object.assign(new Error("subscribe refused"), { messageRu: words }) : new Error("subscribe failed");
}

/** Ask permission, subscribe, tell the server. Resolves to the resulting state. */
export async function enablePush(): Promise<PushState> {
  const state = pushState();
  if (state === "unsupported" || state === "no_keys") return state;
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission as PushState;
  const current = await currentSubscription(true);
  if (!current) throw new Error("subscribe failed");
  await tellServer(current);
  return "granted";
}

const SYNC_KEY = "pulse.push.synced";
const SYNC_EVERY_MS = 6 * 3_600_000;

/**
 * The app is open and notifications are allowed: make sure the server still knows where to
 * push (D-114). A subscription the push service dropped (404/410) was deleted by the worker,
 * and the phone would stay silent forever without this. Cheap and idempotent; at most every
 * six hours per browser unless `force` — or at once, when this browser had to subscribe anew
 * (it had none, or one made with another server key, D-125). One at a time: the start timer
 * and a return to the screen may overlap, and two replacements of a foreign subscription at
 * once leave the server a device the browser no longer has (found by smoke:push).
 */
let syncing: Promise<void> | null = null;

export function syncPush(force = false): Promise<void> {
  syncing ??= runSync(force).finally(() => {
    syncing = null;
  });
  return syncing;
}

async function runSync(force: boolean): Promise<void> {
  if (pushState() !== "granted") return;
  let recent = false;
  try {
    const last = Number(window.localStorage.getItem(SYNC_KEY) ?? 0);
    recent = Date.now() - last < SYNC_EVERY_MS;
  } catch {
    // private mode: sync every time, it is one small request
  }
  try {
    // the key check is local and cheap: it runs on every start, the server call does not
    const current = await currentSubscription(true);
    if (!current) return;
    if (recent && !force && !current.fresh) return;
    await tellServer(current);
    try {
      window.localStorage.setItem(SYNC_KEY, String(Date.now()));
    } catch {
      // nothing to remember in private mode
    }
  } catch {
    // no network or the browser refused: the next start tries again
  }
}

/** This browser's push endpoint, if it has one — «Выйти на других устройствах» keeps it (D-135). */
export async function thisDeviceEndpoint(): Promise<string | null> {
  try {
    return (await currentSubscription(false))?.subscription.endpoint ?? null;
  } catch {
    return null;
  }
}

/** How long a sign-out waits for this device to stop getting the person's pushes (D-266). */
export const FORGET_DEVICE_MS = 5_000;

/**
 * What became of this device's pushes at a sign-out: `forgotten` — the server let go of it; `none` —
 * there was nothing to let go (no permission, no subscription); `failed` — the server did not say
 * yes in time (no network, an error, no answer): this device may still get the person's pushes.
 */
export type ForgetOutcome = "forgotten" | "none" | "failed";

/**
 * Sign-out: this browser stops being this person's, before the session is gone. Waits at most
 * `ms` for the whole of it — the worker, the subscription and the server's answer, which is read:
 * a refusal or no answer is `failed`, never taken for done.
 */
export async function forgetThisDevice(ms: number = FORGET_DEVICE_MS): Promise<ForgetOutcome> {
  if (pushState() !== "granted") return "none";
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<ForgetOutcome>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve("failed");
    }, ms);
  });
  const forget = async (): Promise<ForgetOutcome> => {
    try {
      const current = await currentSubscription(false);
      if (!current) return "none";
      const res = await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        credentials: "include",
        keepalive: true,
        signal: controller.signal,
        body: JSON.stringify({ endpoint: current.subscription.endpoint }),
      });
      if (!res.ok) return "failed";
      try {
        window.localStorage.removeItem(SYNC_KEY);
      } catch {
        // private mode: nothing was remembered
      }
      return "forgotten";
    } catch {
      return "failed";
    }
  };
  try {
    return await Promise.race([forget(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

let kickTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * A write that did not pass an API route (a message, the secretary's button, a meeting answer,
 * a shop order) asks the worker to send its push now, not on the minute sweep. Coalesced: a
 * burst of taps is one request.
 */
export function kickPush(): void {
  if (typeof window === "undefined") return;
  if (kickTimer) clearTimeout(kickTimer);
  kickTimer = setTimeout(() => {
    kickTimer = null;
    void fetch("/api/push/kick", { method: "POST", credentials: "include", keepalive: true }).catch(() => undefined);
  }, 250);
}

/** The person opened this task: its bubbles leave the shade (the service worker closes them). */
export function clearTaskNotifications(taskId: string): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.controller?.postMessage({ type: "clear", tag: `task:${taskId}` });
}

/** The number on the app icon, where the platform has one (iPhone home-screen app, desktop). */
export async function refreshAppBadge(): Promise<void> {
  const nav = typeof navigator === "undefined" ? null : (navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  });
  if (!nav?.setAppBadge) return;
  try {
    const res = await fetch("/api/push/badge", { credentials: "include" });
    if (!res.ok) return;
    const { count } = (await res.json()) as { count: number };
    if (count > 0) await nav.setAppBadge(count);
    else await nav.clearAppBadge?.();
  } catch {
    // a badge is a courtesy: offline it simply stays as it was
  }
}

/** The app is open: recent deliveries count as seen (D-32). Fire-and-forget. */
export function markSeen(): void {
  if (typeof window === "undefined") return;
  void fetch("/api/push/seen", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify({}),
  }).catch(() => undefined);
}
