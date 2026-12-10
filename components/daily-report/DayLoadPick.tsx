"use client";

import { Chip } from "@/components/ui/Chip";
import { DAY_LOAD_QUESTION, DAY_LOADS } from "@/lib/daily-report/load";
import type { DayLoad } from "@/lib/daily-report/types";

/**
 * «Каким был день» under the report's words (D-270): four chips in one line, one picked or none;
 * a second tap on the picked one takes it off. Never required — the button does not wait for it.
 */
export function DayLoadPick({ value, onChange }: { value: DayLoad | null; onChange: (next: DayLoad | null) => void }) {
  return (
    <div role="group" aria-labelledby="report-day-load-question" className="mt-5">
      <p id="report-day-load-question" className="eyebrow px-1">
        {DAY_LOAD_QUESTION}
      </p>
      <div className="mt-2 flex gap-1.5" data-testid="report-day-load">
        {DAY_LOADS.map((item) => {
          const on = item.value === value;
          return (
            <Chip
              key={item.value}
              tone={on ? "accent" : "neutral"}
              aria-pressed={on}
              onClick={() => onChange(on ? null : item.value)}
              // the four share the line by their words' width: «Мало дел» is the widest, nothing wraps at 360 px
              className="!min-h-[44px] min-w-0 flex-auto justify-center !px-2"
              data-testid={`report-day-load-${item.value}`}
            >
              {item.label}
            </Chip>
          );
        })}
      </div>
    </div>
  );
}
