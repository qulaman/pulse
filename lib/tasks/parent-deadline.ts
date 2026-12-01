import type { SupabaseClient } from "@supabase/supabase-js";

import { humanAqtobe } from "@/lib/ai/time";
import { reassignNeedsDeadline } from "@/lib/tasks/lifecycle";
import type { Database } from "@/lib/supabase/types";

/**
 * A subtask is due no later than the order it came from (D-242): the head's people may be given an
 * earlier date, never a later one, and never none while the order has one. The database holds the rule
 * (`deadline_past_parent`); these say it on the screen before the server has to — the choices stop at
 * the order's date and the words say why, naming whose the order is.
 */

/**
 * Whose the order is: the director's — his lane (`department_id` null); a head's — a department's task
 * passed down again in a chain; not known — the order is not on hand. The words name him.
 */
export type BoundOwner = "director" | "head" | "order";

export function boundOwner(parent: { department_id?: string | null } | null | undefined): BoundOwner {
  if (!parent || parent.department_id === undefined) return "order";
  return parent.department_id === null ? "director" : "head";
}

/** «срока директора», «срока руководителя», «срока поручения». */
const OF: Record<BoundOwner, string> = { director: "директора", head: "руководителя", order: "поручения" };

/** The choice that keeps the order's own date: «Как у директора», «Как у руководителя», «Как у поручения». */
export function sameAsWords(owner: BoundOwner = "director"): string {
  return `Как у ${OF[owner]}`;
}

/** The latest a task may be due: its order's deadline when it is a subtask of one with a deadline; null — no bound. */
export function deadlineCeiling(task: { delegated_from?: string | null }, parent: { deadline: string | null } | null | undefined): string | null {
  return task.delegated_from && parent?.deadline ? parent.deadline : null;
}

/**
 * Whether handing a task to another person («Передать», «Переназначить») asks for a new date first
 * (D-128, D-242): a date behind or within the hour would reach the new person late — but under an
 * order the new date must keep within the order's, and when the order is due itself (nothing left
 * ahead of now inside it) no date can be chosen: the copy keeps the date it has, as the database lets it.
 * With the order's date ahead the step stays, and the choice stops at it (`ceiling`).
 */
export function handoverAsksDeadline(deadline: string | null, ceiling: string | null, now: Date = new Date()): boolean {
  if (!reassignNeedsDeadline(deadline, now)) return false;
  return !ceiling || Date.parse(ceiling) > now.getTime();
}

/** Whether a deadline keeps within the bound: no bound — any; with one — a date, and no later than it. */
export function withinCeiling(iso: string | null, ceiling: string | null): boolean {
  if (!ceiling) return true;
  return iso !== null && Date.parse(iso) <= Date.parse(ceiling);
}

/** «Не позже срока директора: пт 18:00» — «руководителя», «поручения» by `owner` — said where a later date is not offered. */
export function ceilingWords(ceiling: string, now: Date = new Date(), owner: BoundOwner = "director"): string {
  return `Не позже срока ${OF[owner]}: ${humanAqtobe(new Date(ceiling), now)}`;
}

/**
 * The refusal of a later date (409 `deadline_past_parent`): «Срок директора — пт 18:00. Позже нельзя:
 * попросите директора перенести срок»; a head's order — «руководителя»; an order not known — «Срок
 * поручения … попросите перенести срок поручения».
 */
export function pastParentWords(ceiling: string | null, now: Date = new Date(), owner: BoundOwner = "director", director = false): string {
  const when = ceiling ? ` — ${humanAqtobe(new Date(ceiling), now)}` : "";
  // the director moves his own order's date himself: the subtask follows it
  if (director) return `Срок поручения${when}. Сначала перенесите срок поручения`;
  const ask = owner === "order" ? "попросите перенести срок поручения" : `попросите ${OF[owner]} перенести срок`;
  return `Срок ${OF[owner]}${when}. Позже нельзя: ${ask}`;
}

type Reader = SupabaseClient<Database>;

/** A bound as the refusal says it: the order's date and whose the order is. */
export type Bound = { at: string | null; owner: BoundOwner };

const UNKNOWN: Bound = { at: null, owner: "order" };

/**
 * The bound a refused deadline broke, read under the caller's own RLS for the refusal's words: `own` —
 * the task is the order itself («Делегировать»: its subtask may not pass it), else the order the task
 * came from. Not readable — no date, «поручения».
 */
export async function ceilingOf(supabase: Reader, taskId: string, own: boolean): Promise<Bound> {
  const { data: task } = await supabase.from("tasks").select("deadline, delegated_from, department_id").eq("id", taskId).maybeSingle();
  if (!task) return UNKNOWN;
  if (own) return { at: task.deadline, owner: boundOwner(task) };
  if (!task.delegated_from) return UNKNOWN;
  const { data: parent } = await supabase.from("tasks").select("deadline, department_id").eq("id", task.delegated_from).maybeSingle();
  return parent ? { at: parent.deadline, owner: boundOwner(parent) } : UNKNOWN;
}

/** The refusal a route answers when the database says `deadline_past_parent` (D-242), or null for any other error. */
export async function pastParentRefusal(error: { message: string }, supabase: Reader, taskId: string, own = false, role?: string): Promise<string | null> {
  if (!error.message.includes("deadline_past_parent")) return null;
  const bound = await ceilingOf(supabase, taskId, own).catch(() => UNKNOWN);
  return pastParentWords(bound.at, new Date(), bound.owner, role === "director");
}

/**
 * The key that answers a request for time on a subtask (D-242): one press «Согласовать · до пн 10:00»
 * while the date asked keeps within the order's; past it the key promises no date — «Согласовать
 * срок…» opens the choice, which stops at the order's date.
 */
export function grantLabel(proposed: string, ceiling: string | null, now: Date = new Date()): string {
  if (!withinCeiling(proposed, ceiling)) return "Согласовать срок…";
  const human = humanAqtobe(new Date(proposed), now);
  return `Согласовать · до ${human.startsWith("сегодня ") ? human.slice("сегодня ".length) : human}`;
}

/** Said quietly beside that key when the date asked is past the order's: «просит пн 10:00 — позже срока директора» (`owner`); null otherwise. */
export function grantNote(proposed: string, ceiling: string | null, now: Date = new Date(), owner: BoundOwner = "director"): string | null {
  if (withinCeiling(proposed, ceiling)) return null;
  return `просит ${humanAqtobe(new Date(proposed), now)} — позже срока ${OF[owner]}`;
}
