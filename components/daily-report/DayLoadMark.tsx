import { dayLoadWords, heavyLoad } from "@/lib/daily-report/read";
import type { DayLoad } from "@/lib/daily-report/types";

/**
 * D-270: the person's own word for the day beside the hand-in time — «день: трудный». A quiet
 * outlined word, not a badge: «Трудный» and «Аврал» are a shade darker and never the colour of an
 * error. Nothing said — nothing drawn.
 */
export function DayLoadMark({ load, className = "" }: { load: DayLoad | string | null | undefined; className?: string }) {
  const words = dayLoadWords(load);
  if (!words) return null;
  const heavy = heavyLoad(load);
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-[6px] border px-1.5 text-[12px] leading-4 ${
        heavy ? "border-border font-medium text-text/75" : "border-border/60 text-muted"
      } ${className}`}
      data-testid="day-load"
      data-load={load ?? undefined}
    >
      {words}
    </span>
  );
}
