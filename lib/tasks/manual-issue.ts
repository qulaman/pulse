import { z } from "zod";

import { GIVE_LIMITS } from "./give";

/**
 * «Новая задача» of a head of a department (D-227): voice and the parser are the director's, so a
 * head fills the task in by hand — whom, what, details, deadline, «срочно» — and gives it. The
 * server saves it through the same `confirm_voice_batch` the director's phrase goes through: the
 * branch, the department stamp, the delivery window and the key live there, once.
 */

/** As many people as one phrase of the director may name (D-02) — the form's bound (`GIVE_LIMITS`). */
export const MANUAL_TASK_MAX_PEOPLE = GIVE_LIMITS.people;

export const ManualTaskSchema = z.strictObject({
  /** guid: seed ids are not RFC 4122; the same person twice is a broken form, not two tasks */
  assignee_ids: z
    .array(z.guid())
    .min(1)
    .max(MANUAL_TASK_MAX_PEOPLE)
    .refine((ids) => new Set(ids).size === ids.length),
  title: z.string().trim().min(1).max(GIVE_LIMITS.title),
  body: z.string().max(GIVE_LIMITS.body).optional(),
  /** null or left out — «без срока»; a time behind us is refused by the route in words */
  deadline_iso: z.iso.datetime({ offset: true }).nullable().optional(),
  priority: z.enum(["normal", "high"]).optional(),
  client_request_id: z.uuid(),
});

export type ManualTask = z.infer<typeof ManualTaskSchema>;

/** Whether the deadline is still ahead; no deadline is no objection. */
export function deadlineAhead(deadlineIso: string | null | undefined, now: number): boolean {
  if (!deadlineIso) return true;
  return Date.parse(deadlineIso) > now;
}

/** The one task card of the batch: the fields `confirm_voice_batch` reads for `kind: "task"`. */
export type ManualTaskEntity = {
  kind: "task";
  assignee_id: string;
  group_id: string | null;
  title: string;
  body: string | null;
  deadline_iso: string | null;
  priority: "normal" | "high";
};

/** The key several people's copies share: one order to several people is one group (D-02). */
const GROUP_KEY = "manual";

/**
 * The `payload` of `confirm_voice_batch` for a task given by hand: a card per person, a common group
 * when there are several; nothing was said, so no source, recording or transcript — the task row
 * keeps them empty, and no parse row or draft is touched.
 */
export function manualTaskPayload(task: ManualTask) {
  const group = task.assignee_ids.length > 1 ? GROUP_KEY : null;
  const body = task.body?.trim() || null;
  const entities: ManualTaskEntity[] = task.assignee_ids.map((assigneeId) => ({
    kind: "task",
    assignee_id: assigneeId,
    group_id: group,
    title: task.title,
    body,
    deadline_iso: task.deadline_iso ?? null,
    priority: task.priority ?? "normal",
  }));
  return { source: "", audio_path: "", transcript: "", confirmed_entities: entities, force_now: false };
}

/** What the head's form needs back: the tasks made, and whether they wait for the delivery window. */
export function manualTaskResult(result: Record<string, unknown>): { task_ids: string[]; scheduled: boolean } {
  const ids = Array.isArray(result.task_ids) ? result.task_ids.filter((id): id is string => typeof id === "string") : [];
  return { task_ids: ids, scheduled: result.scheduled === true };
}
