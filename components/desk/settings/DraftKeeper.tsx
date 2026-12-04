"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { useLeaveGuard } from "@/components/desk/team/useLeaveGuard";
import { Dialog } from "@/components/desk/ui/Dialog";
import { modalOpen } from "@/components/desk/ui/layers";
import { Button } from "@/components/ui/Button";
import { Bone } from "@/components/ui/Skeleton";

/** A section of the company settings as its bar sees it: what is unsaved in the bar's words, its «Сохранить» and «Отменить». */
export type SectionSave = {
  changes: string[];
  busy: boolean;
  save: (onSaved?: () => void) => void;
  reset: () => void;
};

/**
 * Ctrl/Cmd+S saves while `active` — inside a field too: that is where the edit was made; the
 * browser's «save page» never then. Quiet under a dialog or a sheet, which has a save of its own; a
 * list open over a setting does not stop it — the key must never fall through to the browser.
 * A number or a time typed and not yet left settles on blur first, then the save runs.
 */
export function useSaveKey(save: () => void, active = true) {
  const latest = useRef({ save, active });
  useLayoutEffect(() => {
    latest.current = { save, active };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.code !== "KeyS" || !latest.current.active) return;
      if (modalOpen()) return;
      event.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur?.();
      setTimeout(() => latest.current.save(), 0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/**
 * Keeps a section's unsaved settings for the whole screen (inside the draft, above its tabs):
 * Ctrl/Cmd+S saves them while there is something to save or `active` (the settings are on screen),
 * and a way out with edits asks «Сохранить правки?» (the desk's leave guard: the side nav,
 * «G + буква», Back; the tabs are the same page and ask nothing). `testId` — the question's own.
 */
export function DraftKeeper({ section, active, testId }: { section: SectionSave; active: boolean; testId: string }) {
  const { changes, busy, save, reset } = section;
  const dirty = changes.length > 0;
  const passed = useRef(false);
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  useLeaveGuard(dirty, passed, (go) => setLeaving({ go }), (url) => url.pathname === window.location.pathname);
  useSaveKey(save, dirty || active);

  const go = (then: (() => void) | undefined) => {
    passed.current = true;
    then?.();
  };
  return (
    <Dialog open={leaving !== null} onClose={() => setLeaving(null)} title="Сохранить правки?" width="sm">
      <div className="flex flex-col gap-4" data-testid={testId}>
        <p className="text-[14px] leading-5 text-muted">Не сохранено: {changes.join(", ").toLowerCase()}.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setLeaving(null)} data-testid="leave-stay">
            Остаться
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              const then = leaving?.go;
              setLeaving(null);
              reset();
              go(then);
            }}
            data-testid="leave-discard"
          >
            Не сохранять
          </Button>
          <Button
            size="sm"
            loading={busy}
            data-autofocus
            onClick={() => {
              const then = leaving?.go;
              setLeaving(null);
              save(() => go(then));
            }}
            data-testid="leave-save"
          >
            Сохранить
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * The shape of the settings' cards while the settings load: a card for each entry of `rows`, that
 * many rows in it. `fields` — the rows' controls a field and a switch by turns; else switches only.
 */
export function SettingsCardsBone({ rows, fields = false }: { rows: number[]; fields?: boolean }) {
  return (
    <div className="flex flex-col gap-6" aria-hidden>
      {rows.map((count, card) => (
        <div key={card} className="set-card">
          <div className="set-card-head">
            <div className="flex flex-col gap-1.5">
              <Bone h={16} w={140} />
              <Bone h={12} w={320} />
            </div>
          </div>
          <div className="set-card-rows desk-list">
            {Array.from({ length: count }, (_, row) => {
              const field = fields && row % 2 === 0;
              return (
                <div key={row} className="set-row flex items-center justify-between gap-6">
                  <div className="flex flex-col gap-1.5">
                    <Bone h={14} w={180} />
                    <Bone h={12} w={280} />
                  </div>
                  <Bone h={field ? 36 : 20} w={field ? 220 : 36} />
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
