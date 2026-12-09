"use client";

import Link from "next/link";
import { useState } from "react";

import { useSetup } from "@/components/setup/useSetup";
import { ymdAt } from "@/lib/datetime/calendar";
import { entryLine, progressLabel } from "@/lib/setup/steps";

/**
 * The home screens' one line about the phone (D-190): «Настроить телефон · 2 из 4 ›» and, under it,
 * what to do first — the way into «Подключение» in place of the separate push and install cards,
 * no taller than a task's row. «×» hides it until tomorrow. Only while the push itself is not
 * through (`entryLine`); nothing once it is. The worker and the «увидел» of an opened app (D-32) are
 * not the line's: QueryProvider registers the worker, PushSync says «увидел» once per coming to the
 * screen — not on every mount of a row.
 */
export function SetupEntry({ from = "feed", roomy = false }: { from?: "feed" | "pulse"; roomy?: boolean }) {
  const setup = useSetup();
  // the day is read once per mount: «×» hides the line until the next day's home screen
  const [today] = useState(() => ymdAt(new Date()));

  if (!setup) return null;
  const line = entryLine(setup.facts, setup.steps);
  if (!line || setup.marks.later === today) return null;

  return <SetupEntryLine count={progressLabel(setup.progress)} line={line} href={`/setup?from=${from}`} onLater={setup.actions.later} roomy={roomy} />;
}

/** The line itself — drawn by the sandbox too (/dev/setup?entry). `roomy` — the way in is 44 px high (the home dashboard, D-264). */
export function SetupEntryLine({ count, line, href, onLater, roomy = false }: { count: string; line: string; href: string; onLater: () => void; roomy?: boolean }) {
  return (
    <div className="card-in relative flex items-center gap-1 pl-4" data-testid="setup-entry">
      <span aria-hidden className={`absolute left-0 h-2 w-2 rounded-full bg-accent ${roomy ? "top-[10px]" : "top-[8px]"}`} />
      <Link href={href} className={`min-w-0 flex-1 ${roomy ? "py-1" : "py-0.5"}`} data-testid="setup-entry-go">
        <span className="block text-[15px] leading-5">
          Настроить телефон · <span className="nums">{count}</span> <span className="text-accent">›</span>
        </span>
        <span className="block truncate text-[13px] leading-4 text-muted">{line}</span>
      </Link>
      <button
        type="button"
        aria-label="Скрыть до завтра"
        onClick={onLater}
        className="-my-1 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-[18px] leading-none text-muted"
      >
        ×
      </button>
    </div>
  );
}
