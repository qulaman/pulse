"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { markSeen, refreshAppBadge, syncPush } from "@/lib/push/client";

/** The home screens: coming back to one inside the app is a look at what came (D-32). */
const HOMES: ReadonlySet<string> = new Set(["/feed", "/pulse"]);

/** One «увидел» per coming: the start, a return and a home screen a moment apart say it once. */
const SEEN_GAP_MS = 5_000;

/** «Увидел», unless it was said a moment ago. */
function seenOnce(last: { current: number }): void {
  const now = Date.now();
  if (now - last.current < SEEN_GAP_MS) return;
  last.current = now;
  markSeen();
}

/**
 * Keeps the channel alive without anybody's tap (D-114): on start and whenever the app comes
 * back to the screen, the browser's subscription is re-registered if the server lost it, and
 * the icon's number is refreshed. The same moments are the «увидел» of an opened app (D-32), and so
 * is a way back to the home screen inside the app — a push that came while the person was in a task
 * is seen once they are back on Лента (D-255). Not on the sign-in screens and not on the wall.
 */
export function PushSync() {
  const pathname = usePathname();
  const idle = pathname === "/login" || pathname.startsWith("/c/") || pathname.startsWith("/tv");
  const lastSeen = useRef(0);
  const shown = useRef<string | null>(null);

  // back on the home screen from another screen of the app (the first screen is the start's)
  useEffect(() => {
    const was = shown.current;
    shown.current = pathname;
    if (was === null || was === pathname || !HOMES.has(pathname)) return;
    seenOnce(lastSeen);
  }, [pathname]);

  useEffect(() => {
    if (idle) return;
    const run = () => {
      void syncPush();
      void refreshAppBadge();
      seenOnce(lastSeen);
    };
    // after the first paint: the screen matters more than the bookkeeping
    const timer = setTimeout(run, 1500);
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [idle]);

  return null;
}
