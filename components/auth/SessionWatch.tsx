"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** How often an open screen asks whether its sign-in still stands. */
const EVERY_MS = 5 * 60_000;

/** Screens with no sign-in to lose: the sign-in itself, a company's sign-in, the sandboxes. */
export function watchesSession(pathname: string): boolean {
  return !(pathname === "/" || pathname === "/login" || pathname.startsWith("/c/") || pathname.startsWith("/dev"));
}

/**
 * Asks the server whether this sign-in still stands: true only on its plain «no» (401 — the session
 * is gone, 403 — the person is out of the team). No network or a server that fails says nothing.
 */
export async function signedOut(): Promise<boolean> {
  try {
    const res = await fetch("/api/me", { credentials: "include", cache: "no-store" });
    return res.status === 401 || res.status === 403;
  } catch {
    return false;
  }
}

/** To the sign-in screen by a full reload: every client cache of the dead session is dropped. */
export function toSignIn(): void {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload on purpose
  window.location.assign(`${window.location.origin}/login`);
}

/**
 * A sign-in taken away — «Выйти со всех устройств», a fired person (D-135) — closes the base to
 * this phone at once, but an open screen would just go quiet: lists come back empty and nothing
 * says why. On every return to the app and every five minutes the screen asks the server; a
 * 401 or 403 sends it to the sign-in screen (which also forgets the data kept for offline).
 * Offline it asks nothing. The wall does not wait the five minutes: its receipt refused asks at once
 * (`useHeartbeat`, components/tv/useKiosk.ts — «Отключить экран», D-265).
 */
export function SessionWatch() {
  const pathname = usePathname();

  useEffect(() => {
    if (!watchesSession(pathname)) return;
    let stopped = false;

    const check = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      if ((await signedOut()) && !stopped) toSignIn();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };

    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => void check(), EVERY_MS);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [pathname]);

  return null;
}
