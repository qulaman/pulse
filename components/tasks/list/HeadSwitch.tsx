"use client";

import { haptic } from "@/lib/haptics";
import type { HeadView } from "@/lib/tasks/head-view";
import { TONE_VAR } from "@/lib/tasks/tone";

/**
 * The head's «Дела» in two parts (D-222): «Мои дела» — the head's own orders, as every employee has
 * them — and «Отдел» — the department's work the head runs. One segmented control under the title,
 * the same glass as the piles' tabs below it; each part carries the number waiting for the head
 * there (their moves, their decisions), amber while something waits. The choice lives in the address.
 */
export function HeadSwitch({
  value,
  mine,
  department,
  onChange,
}: {
  value: HeadView;
  /** the head's own orders waiting for their move */
  mine: number;
  /** the department's work waiting for the head's decision */
  department: number;
  onChange: (view: HeadView) => void;
}) {
  const parts: { key: HeadView; label: string; count: number }[] = [
    { key: "mine", label: "Мои дела", count: mine },
    { key: "department", label: "Отдел", count: department },
  ];
  return (
    <div role="tablist" aria-label="Мои дела или отдел" className="seg mt-3 grid grid-cols-2 gap-1 rounded-[14px] p-1" data-testid="head-switch">
      {parts.map((part) => {
        const active = part.key === value;
        return (
          <button
            key={part.key}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={`head-view-${part.key}`}
            onClick={() => {
              if (active) return;
              haptic(8);
              onChange(part.key);
            }}
            // a finger-sized part: 44 px (D-173)
            className={`relative min-h-[44px] rounded-[10px] px-1 font-display text-[15px] font-semibold leading-[18px] tracking-[-0.01em] transition-colors duration-[120ms] ${
              active ? "seg-thumb text-text" : "text-muted active:text-text"
            }`}
          >
            <span className="relative z-[1] flex items-center justify-center gap-1.5 whitespace-nowrap">
              {part.label}
              {part.count > 0 ? (
                <span
                  className="nums inline-flex h-[19px] min-w-[19px] items-center justify-center rounded-full px-1.5 text-[12px] font-bold leading-none"
                  style={{ background: TONE_VAR.warn, color: "var(--bg)" }}
                >
                  {part.count}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
