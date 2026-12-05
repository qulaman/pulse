"use client";

import { useEffect, useState } from "react";

import { hmAt } from "@/lib/datetime/calendar";
import { createBrowserSupabase } from "@/lib/supabase/client";
import {
  nextRecoverMark,
  probeDelayMs,
  readRecoverMark,
  RECOVER_KEY,
  reloadAllowedAt,
  serverAnswers,
} from "@/lib/tv/recover";
import { shouldReload } from "@/lib/tv/state";

/** The tab's own store of the reloads in a row; a kiosk browser that refuses it just has no gap memory. */
function session(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** What the server says about this sign-in: its status, or null when nothing answered. */
async function probe(): Promise<number | null> {
  try {
    const res = await fetch("/api/me", { credentials: "include", cache: "no-store" });
    return res.status;
  } catch {
    return null;
  }
}

/** «Перезапустить экран» pressed on a remote after this page loaded (D-76): the base answers, so it can be read. */
async function restartAsked(bootedAt: Date): Promise<boolean> {
  try {
    const { data } = await createBrowserSupabase().from("tv_state").select("reload_requested_at").limit(1).maybeSingle();
    return shouldReload(data, bootedAt);
  } catch {
    return false;
  }
}

/**
 * The wall's own error page: a failure while the wall loads — the base not answering at the night's
 * reload, a deploy, a remote's restart — or a scene that broke. A TV has no mouse, so nothing here
 * waits for a click: the page asks the server again and again (lib/tv/recover.ts) and reloads the
 * wall as soon as the base answers; a remote's «Перезапустить экран» is honoured at once then. A
 * real sign-out reloads too, and the page sends the screen to the sign-in on its `AuthError`. No heartbeat from here:
 * the remote honestly says «Экран не отвечает с …» while this page stands.
 */
export default function TvError({ error }: { error: Error & { digest?: string } }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    console.error("tv error:", error.message, error.digest);
  }, [error]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bootedAt = new Date(performance.timeOrigin);
    const store = session();

    const reload = () => {
      try {
        store?.setItem(RECOVER_KEY, JSON.stringify(nextRecoverMark(readRecoverMark(store), Date.now())));
      } catch {
        // full or refused: the gap is just not remembered
      }
      window.location.reload();
    };

    const attempt = async (n: number) => {
      if (stopped) return;
      const status = await probe();
      if (stopped) return;
      if (serverAnswers(status)) {
        if (Date.now() >= reloadAllowedAt(readRecoverMark(store))) return reload();
        if (await restartAsked(bootedAt)) return reload();
      }
      timer = setTimeout(() => void attempt(n + 1), probeDelayMs(n + 1));
    };
    timer = setTimeout(() => void attempt(0), probeDelayMs(0));

    // the time on the page, so the wall is never a frozen picture
    const tick = () => setNow(new Date());
    tick();
    const clock = setInterval(tick, 10_000);
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      clearInterval(clock);
    };
  }, []);

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-[2vh] px-[6vw] text-center" data-testid="tv-error">
      <p className="nums text-[14vh] font-bold leading-[16vh] text-muted">{now ? hmAt(now) : " "}</p>
      <p className="text-[4.4vh] font-semibold leading-[5.6vh]">Переподключаюсь…</p>
      <p className="text-[2.8vh] leading-[3.8vh] text-muted">Нет связи с сервером. Экран вернётся сам, нажимать ничего не нужно</p>
    </div>
  );
}
