"use client";

import { useEffect, useRef, useState } from "react";

import { signedOut, toSignIn } from "@/components/auth/SessionWatch";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { msUntilNightReload } from "@/lib/tv/clock";
import type { TvState } from "@/lib/tv/queries";
import { RECOVER_KEY, STAYED_UP_MS } from "@/lib/tv/recover";
import { shouldReload } from "@/lib/tv/state";

/**
 * Appliance-часть киоска (docs/FRONTEND.md «ТВ-режим»): экран работает месяцами без рук.
 *  - ночной перезапуск в 04:00 Asia/Aqtobe — свежий деплой и сброс утечек;
 *  - честный индикатор «оффлайн»: сеть пропала ИЛИ сводка перестала обновляться.
 */

/** Сводка тянется раз в минуту; три промаха подряд — экран уже показывает прошлое. */
const STALE_MS = 3 * 60_000;

export function useNightReload(): void {
  useEffect(() => {
    const timer = setTimeout(() => window.location.reload(), msUntilNightReload());
    return () => clearTimeout(timer);
  }, []);
}

/**
 * «Оффлайн» в углу: либо браузер сам знает, что сети нет, либо последняя удачная
 * загрузка сводки старше трёх минут. Никогда не врёт «всё хорошо» на замерзшем экране.
 *
 * While the wall sleeps its summary is read every ten minutes (`NIGHT_REFRESH_MS`) and the band
 * with the mark is off: only the network counts. On waking the summary is read at once, and the
 * three minutes count from the waking, so the mark never flashes while that read is on its way.
 */
export function useOffline(lastUpdatedAt: number, asleep = false): boolean {
  const [offline, setOffline] = useState(false);
  const wokeAt = useRef(0);
  const wasAsleep = useRef(asleep);

  useEffect(() => {
    if (wasAsleep.current && !asleep) wokeAt.current = Date.now();
    wasAsleep.current = asleep;
    const check = () => {
      const since = Math.max(lastUpdatedAt, wokeAt.current);
      const stale = !asleep && lastUpdatedAt > 0 && Date.now() - since > STALE_MS;
      setOffline(!navigator.onLine || stale);
    };
    check();
    const timer = setInterval(check, 15_000);
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
    };
  }, [lastUpdatedAt, asleep]);

  return offline;
}

/**
 * The wall has stayed up five minutes: its error page's count of reloads in a row starts afresh
 * (lib/tv/recover.ts), so the next failure gets the quick first retries again.
 */
export function useStayedUp(): void {
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        window.sessionStorage.removeItem(RECOVER_KEY);
      } catch {
        // no session storage in this browser: nothing was kept either
      }
    }, STAYED_UP_MS);
    return () => clearTimeout(timer);
  }, []);
}

/**
 * Размер в пикселях для того, что рисуется числом, а не CSS: маскот принимает `size`
 * в px, а стена бывает и 720p, и 4K. Ноль до первого измерения — компонент подождёт.
 */
export function useVhPx(vh: number): number {
  const [px, setPx] = useState(0);
  useEffect(() => {
    const measure = () => setPx(Math.round((window.innerHeight * vh) / 100));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [vh]);
  return px;
}

/**
 * Квитанция экрана (принцип 8 для ТВ, D-76 §9). Расписывается только киоск: директор,
 * открывший `/tv` с ноутбука, за стену в кабинете не отвечает — и RPC ему откажет.
 *
 * Три повода отметиться: поднялись, применили новое состояние, прошла минута. Ошибку
 * гасим в консоль: пульт увидит «экран не отвечает», а стена от неё моргать не должна.
 *
 * A receipt refused is also how the wall learns that its sign-in was taken away — «Отключить экран»
 * on the remote (D-265): the wall has no key to sign out with (principle 10), so it asks the server
 * and, on a plain «no», leaves for the sign-in screen itself — within a minute, not the five of
 * `SessionWatch`. A base that does not answer is not a «no»: the wall stays (D-255).
 */
const HEARTBEAT_MS = 60_000;

export function useHeartbeat(role: string, appliedVersion: number | null): void {
  useEffect(() => {
    if (role !== "tv") return;
    const supabase = createBrowserSupabase();
    let stopped = false;
    const beat = () => {
      void supabase
        .rpc("tv_heartbeat", { p_applied_version: appliedVersion ?? undefined })
        .then(async ({ error }) => {
          if (!error) return;
          console.warn("tv_heartbeat:", error.message);
          if ((await signedOut()) && !stopped) toSignIn();
        });
    };
    beat();
    const timer = setInterval(beat, HEARTBEAT_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [role, appliedVersion]);
}

/**
 * Перезапуск с пульта: «Перезапустить экран» ставит отметку в строке, киоск видит её
 * через Realtime и перезагружается сам. Сравниваем с временем загрузки страницы, иначе
 * поднявшийся киоск увидел бы ту же отметку и ушёл в петлю перезагрузок.
 */
export function useRemoteReload(state: TvState | null): void {
  const bootedAt = useRef(new Date());
  useEffect(() => {
    if (shouldReload(state, bootedAt.current)) window.location.reload();
  }, [state]);
}
