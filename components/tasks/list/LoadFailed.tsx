"use client";

import type { CSSProperties, ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { PageHead } from "@/components/ui/PageHead";
import { TONE_VAR } from "@/lib/tasks/tone";

import { Icon } from "../icons";

/** A list's whole screen when its read did not come: the screen's own head, then `LoadFailed`. */
export function FailedScreen({ eyebrow, title, words, onRetry, busy }: { eyebrow?: ReactNode; title: string; words: string; onRetry: () => void; busy?: boolean }) {
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-24">
      <PageHead eyebrow={eyebrow} title={title} tone="muted" />
      <LoadFailed title={words} onRetry={onRetry} busy={busy} />
    </main>
  );
}

/**
 * The read of a list of tasks did not come (D-266): it failed, the base kept silent past the patience,
 * or there is no network and nothing kept. Said in place of the whole list — never «Дел нет» and
 * zeros, which would tell the person there is nothing to do. «Повторить» asks again; while that read
 * is out the button waits.
 */
export function LoadFailed({ title, onRetry, busy = false }: { title: string; onRetry: () => void; busy?: boolean }) {
  return (
    <section
      data-testid="load-failed"
      className="status-screen mt-3 flex flex-col items-center gap-3 rounded-[22px] px-5 py-8 text-center"
      style={{ "--tone": TONE_VAR.muted } as CSSProperties}
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-muted">
        <Icon name="rotate" size={22} />
      </span>
      <p className="font-display text-[17px] font-semibold leading-[22px]">{title}</p>
      <Button variant="secondary" size="sm" onClick={onRetry} loading={busy} busyLabel="Загружаю…">
        Повторить
      </Button>
    </section>
  );
}

/**
 * The list on screen is an earlier read (the phone's copy, the last answer) and the read now failed
 * (D-266): the list stays, and one quiet line says it may be old, with «Повторить». Without network
 * the top line says so already (`OfflineBanner`), so this one is not drawn then.
 */
export function StaleLine({ words, onRetry, busy = false }: { words: string; onRetry: () => void; busy?: boolean }) {
  return (
    <button
      type="button"
      onClick={onRetry}
      disabled={busy}
      data-testid="load-stale"
      className="mt-2 flex min-h-[40px] w-full items-center gap-2 rounded-[12px] border border-border/70 px-3 text-left text-[14px] leading-[18px] text-muted transition-colors duration-[120ms] active:bg-surface-2"
    >
      <Icon name="rotate" size={15} />
      <span className="min-w-0 flex-1">{words}</span>
      <span className="shrink-0 font-semibold text-accent">{busy ? "Загружаю…" : "Повторить"}</span>
    </button>
  );
}
