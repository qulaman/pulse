import { aqtobeIsoToYmdHm } from "@/lib/datetime/calendar";
import { wallIso } from "@/lib/tasks/deadline-choices";
import { boundOwner, ceilingWords, deadlineCeiling, withinCeiling } from "@/lib/tasks/parent-deadline";

/**
 * The deadline of a subtask never goes past the deadline of the task it was passed down from (D-242,
 * the owner: «срок подзадачи не может быть позже директорского»): the database refuses it
 * (`deadline_past_parent`); the desk's pickers do not offer it and say why. The rule and its words are
 * the phone's (`lib/tasks/parent-deadline.ts`); here — only the pair the desk's pickers and keys carry.
 */
export type DeadlineCap = {
  /** the latest deadline the subtask may have — its parent's */
  latest: string;
  /** «Не позже срока директора: пт 18:00» — said where a later one is not offered */
  words: string;
};

type Parented = { delegated_from?: string | null };

/** The cap of this task, its parent as the reader has it; null — no cap (no parent, no parent's deadline, parent not read). */
export function deadlineCap(task: Parented, parent: { deadline: string | null; department_id?: string | null } | null | undefined, now: Date = new Date()): DeadlineCap | null {
  const latest = deadlineCeiling(task, parent);
  // «директора» for his order, «руководителя» for a head's in a chain, «поручения» when the parent's lane is not read
  return latest ? { latest, words: ceilingWords(latest, now, boundOwner(parent)) } : null;
}

/** Is this deadline past the cap? No deadline at all under a cap is past it too: the parent has one. */
export function beyondCap(iso: string | null, cap: DeadlineCap | null | undefined): boolean {
  return cap ? !withinCeiling(iso, cap.latest) : false;
}

/** Why a deadline cannot be picked: gone already, past the cap, the same as now; null — it can. */
export type DeadlineProblem = "past" | "late" | "same";

/**
 * The one check every way of picking a deadline goes through — «Готово», Enter, a double click on a
 * day: a moment gone, one past the cap (D-242), the deadline the task already has — none is sent.
 */
export function deadlineProblem(iso: string, { now, currentIso, cap }: { now: Date; currentIso: string | null; cap?: DeadlineCap | null }): DeadlineProblem | null {
  const at = Date.parse(iso);
  if (at <= now.getTime()) return "past";
  if (beyondCap(iso, cap)) return "late";
  if (currentIso !== null && at === Date.parse(currentIso)) return "same";
  return null;
}

/**
 * The time a day of the calendar keeps: on the cap's own day a later hour gives way to the cap's —
 * the last day is open up to the order's moment, not past it. Any other day — the hour as it is.
 */
export function timeWithinCap(day: string, hm: string | null, cap: DeadlineCap | null | undefined): string | null {
  const last = cap ? aqtobeIsoToYmdHm(cap.latest) : null;
  if (!hm || !cap || !last || day !== last.ymd) return hm;
  return beyondCap(wallIso(day, hm), cap) ? last.hm : hm;
}

/**
 * The person asks for a deadline past the cap (`time_request.proposed`): «Да» would be refused —
 * the answer is another deadline within the cap, or the old one.
 */
export function grantBlocked(request: { proposed: string | null } | null | undefined, cap: DeadlineCap | null | undefined): boolean {
  return Boolean(request && cap && beyondCap(request.proposed, cap));
}

/**
 * A task's keys with «Согласовать» given up for «Другой срок» when the request is past the cap: the
 * first key stays the answer, one the database takes. Not blocked — the keys as they are.
 */
export function capKeys<K extends string>(keys: readonly K[], blocked: boolean): K[] {
  if (!blocked || !keys.includes("grant" as K)) return [...keys];
  const rest = keys.filter((key) => key !== "grant" && key !== ("retime" as K));
  return ["retime" as K, ...rest];
}
