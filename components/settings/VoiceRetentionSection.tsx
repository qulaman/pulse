"use client";

import { useDraft } from "@/components/settings/draft";
import { SectionActions } from "@/components/settings/sections";
import { Chip } from "@/components/ui/Chip";
import { Disclosure } from "@/components/ui/Disclosure";
import type { CompanySettings } from "@/lib/settings";
// labels and helpers only — lib/settings.ts itself would bring zod into this page (D-126)
import { RETENTION_CLOSED_STEPS, RETENTION_DEFAULTS, RETENTION_ORPHAN_STEPS, stepsWith } from "@/lib/settings-plain";
import { counted, DAYS_FORMS } from "@/lib/text/plural";

type Retention = CompanySettings["voice_retention"];

/** A box with the lid on: what is kept, and for how long. */
const KeepIcon = () => (
  <svg width={20} height={20} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="4" width="14" height="3.5" rx="1" />
    <path d="M4.5 7.5v7a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5v-7" />
    <line x1="8" y1="11" x2="12" y2="11" />
  </svg>
);

function Steps({ label, steps, value, onPick }: { label: string; steps: readonly number[]; value: number; onPick: (n: number) => void }) {
  // a term set some other way (SQL, an older screen) shows as its own chip, never as none picked
  const all = stepsWith(steps, value);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[14px] font-medium leading-[18px] text-muted">{label}</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {all.map((n) => {
          const on = n === value;
          return (
            <Chip key={n} tone={on ? "accent" : "neutral"} aria-pressed={on} onClick={() => onPick(n)}>
              {counted(n, DAYS_FORMS)}
            </Chip>
          );
        })}
      </div>
    </div>
  );
}

/**
 * «Хранение записей» (D-155 §3, D-18): how long a voice recording stays after what it belongs to
 * is closed, and how long one nothing came of. The sweep removes the file; the words stay.
 */
export function VoiceRetentionSection() {
  const { draft, server, update, dirty, save, saving } = useDraft();
  // `??`: a phone's offline copy (D-127) may hold settings from before the section
  const retention = draft.voice_retention ?? RETENTION_DEFAULTS;
  const set = (patch: Partial<Retention>) => update({ voice_retention: { ...retention, ...patch } });
  return (
    <Disclosure
      icon={<KeepIcon />}
      title="Хранение записей"
      dirty={dirty.voice_retention}
      summary={`${counted(retention.closed_days, DAYS_FORMS)} · без дела ${counted(retention.orphan_days, DAYS_FORMS)}`}
      hint="Тексты и расшифровки остаются навсегда. Запись „в корпус“ из „Лаб“ не удаляется."
    >
      <div className="flex flex-col gap-4">
        <Steps label="После закрытия дела" steps={RETENTION_CLOSED_STEPS} value={retention.closed_days} onPick={(closed_days) => set({ closed_days })} />
        <Steps label="Запись без дела" steps={RETENTION_ORPHAN_STEPS} value={retention.orphan_days} onPick={(orphan_days) => set({ orphan_days })} />
      </div>
      {dirty.voice_retention ? (
        <SectionActions
          pending={saving("voice_retention")}
          onSave={() => save({ voice_retention: retention })}
          onReset={() => update({ voice_retention: server.voice_retention ?? RETENTION_DEFAULTS })}
        />
      ) : null}
    </Disclosure>
  );
}
