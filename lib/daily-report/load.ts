import type { DayLoad } from "./types";

/**
 * D-270: «Каким был день» — the person's own word for the day's load, asked under the report's
 * words and never required. Light first: the order of the chips on the form and of any list.
 * The words are the screens' only source — the base keeps the code.
 */
export const DAY_LOADS: readonly { value: DayLoad; label: string }[] = [
  { value: "light", label: "Мало дел" },
  { value: "normal", label: "Обычный" },
  { value: "hard", label: "Трудный" },
  { value: "rush", label: "Аврал" },
];

/** The question the chips answer. */
export const DAY_LOAD_QUESTION = "Каким был день";

/** The word for a stored load; null — nothing said, or a code this build does not know. */
export function dayLoadLabel(load: DayLoad | string | null | undefined): string | null {
  return DAY_LOADS.find((item) => item.value === load)?.label ?? null;
}

/** A value read from outside (a draft, a cache) as a load, or null. */
export function asDayLoad(value: unknown): DayLoad | null {
  return DAY_LOADS.find((item) => item.value === value)?.value ?? null;
}

/**
 * D-270: the line every report form carries — the owner's rule that the person knows, before
 * writing, what the words are for.
 */
export const AI_NOTICE = "Всё написанное анализирует ИИ для оценки эффективности работы";
