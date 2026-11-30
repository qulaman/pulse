import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/supabase/types";

import { waitsForHead, type AskingTask, type HeadTree, type Staff } from "./department";
import { isOpenTimeRequest, metaOf } from "./lifecycle";

/**
 * The department tasks waiting for a head (D-222, D-224): handed in for review, refused, or in work
 * with an open question or a request for time — in a department the head runs, where the head is the
 * nearest head (`waitsForHead`): a group with a head of its own calls that head, not the one above. A
 * task belongs to its department, not to whoever issued it or does it: a person who moved on leaves
 * the task behind, a head who stepped down decides nothing of what he issued. The right to decide is
 * `can_run_task()` in SQL, the departments are `my_departments()`; this only counts.
 */
export const DECISION_STATUSES = ["pending_review", "declined"] as const;

/** The statuses a head's number reads: the decisions, and work in hand that may carry a question or a request for time. */
export const ASKING_STATUSES = [...DECISION_STATUSES, "sent", "accepted", "in_progress", "rework"] as const;

/**
 * `my_departments()` as an `in` filter: ids only, each once. Empty — the head runs no department
 * and has nothing to decide: no query at all.
 */
export function decisionDepartments(rows: readonly unknown[] | null | undefined): string[] {
  return [...new Set((rows ?? []).filter((id): id is string => typeof id === "string" && id.length > 0))];
}

type Note = { meta: Json; content: string | null };

/** What the thread of a task asks of the one who runs it: an open question (with words), a request for time. */
export function asksOf(notes: readonly Note[] | null | undefined): { question: string | null; time_request: true | null } {
  let question: string | null = null;
  let request = false;
  for (const note of notes ?? []) {
    const meta = metaOf(note.meta);
    if (!question && meta.is_question === true && !meta.answered_at && note.content?.trim()) question = note.content;
    if (isOpenTimeRequest(note.meta)) request = true;
  }
  return { question, time_request: request ? true : null };
}

/** A row of the head's number: the task, and what its thread asks. */
export type HeadAsk = AskingTask & { id: string };

/** The words of the thread the number reads — the board's own filter, narrowed to what asks (`BOARD_NOTES`). */
const ASK_NOTES = "meta->>is_question.eq.true,meta->>time_request.eq.true";

/**
 * The department's open work that may wait for the head, read under the caller's own RLS: the tasks of
 * the head's departments not held by the head, with the questions and requests for time of their
 * threads. One read for the tab's number and the app icon (`/api/push/badge`), so the two never differ.
 */
export async function readHeadAsks(supabase: SupabaseClient<Database>, headId: string, departments: readonly string[]): Promise<HeadAsk[]> {
  if (departments.length === 0) return [];
  const { data, error } = await supabase
    .from("tasks")
    .select("id, department_id, author_id, assignee_id, status, notes:task_messages(meta, content)")
    .in("department_id", [...departments])
    .neq("assignee_id", headId)
    .in("status", [...ASKING_STATUSES])
    .or(ASK_NOTES, { referencedTable: "notes" });
  if (error) throw new Error(error.message);
  return (data ?? []).map(({ notes, ...task }) => ({ ...task, ...asksOf(notes) }));
}

/**
 * The structure the nearest-head rule needs, read under the caller's RLS: the company's departments
 * and whether their heads still work here and are at work (D-236: an away head is stood in for). Null —
 * the structure could not be read: the caller falls back to the wider rule of who runs the task.
 */
export async function readHeadTree(supabase: SupabaseClient<Database>): Promise<HeadTree | null> {
  const { data: departments, error } = await supabase.from("departments").select("id, head_id, parent_id");
  if (error || !departments) return null;
  const heads = [...new Set(departments.map((d) => d.head_id).filter((id): id is string => Boolean(id)))];
  if (heads.length === 0) return { departments };
  const people = await supabase.from("profiles").select("id, is_active, availability").in("id", heads);
  return { departments, people: (people.data ?? []) as Staff[] };
}

/** How many of those wait for this head (`waitsForHead`): the second half of a head's «Дела» number. */
export function headAskCount(rows: readonly HeadAsk[], headId: string, departments: readonly string[], tree: HeadTree | null | undefined): number {
  const reach = { people: new Set<string>(), departments: new Set(departments) };
  const me = { userId: headId, role: "manager" as const };
  return rows.filter((task) => waitsForHead(task, me, reach, tree)).length;
}
