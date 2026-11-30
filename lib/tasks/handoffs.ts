import { humanAqtobe } from "@/lib/ai/time";
import { shortName } from "@/lib/people/names";

import { dativeName } from "./issued";
import { metaOf } from "./lifecycle";
import type { StepState } from "./overview";
import type { TaskStatus } from "./status-text";

/**
 * Who the work went to and when, in the task's path (D-226, the owner 2026-11-30: «если передали,
 * нужно показывать, когда передал и когда подчинённый взял»). The four stations of `stepsOf` stay
 * as they are; a handoff hangs under the station it happened at as a short branch of its own — a
 * task delegated: «Делегировал Стасу · 11:49», «Стас принял · 11:52», «Стас сдал · 14:10» (or «Стас
 * не может»); a task passed on: «Передал Айгуль · 11:49» on the old one, «передал Марат · 11:49» on
 * the new one. Pure — the phone's path and the computer's panel (`TaskLineage`) read the same steps.
 */

/** Which station of the path a branch hangs from. */
export type HandoffAnchor = "handed" | "work" | "closed";

export type HandoffStep = {
  key: string;
  /** the words without the time: «Делегировал Стасу» */
  text: string;
  at: string;
  state: StepState;
  anchor: HandoffAnchor;
};

/** The subtask as a task row has it: who does the work and the times of its own stations. */
export type SubtaskTimes = {
  id?: string | null;
  status: TaskStatus;
  created_at?: string | null;
  accepted_at?: string | null;
  completed_at?: string | null;
  closed_at?: string | null;
  assignee?: { full_name: string } | null;
};

type MessageLike = { id?: string; type?: string; content?: string | null; meta: unknown; created_at: string; sender_id?: string | null; sender?: { full_name: string } | null };

/**
 * Only the lines the server wrote tell of a handoff: a person's own message may carry any `meta`
 * it likes, and a typed «passed_from» must not draw a step nobody took. Clients cannot insert the
 * `system` type (the policy of `task_messages`).
 */
function isSystem(message: MessageLike): boolean {
  return message.type === "system";
}

/** When the head delegated: the system line `delegated_to` of the task (the newest for this subtask). */
export function delegatedAtOf(messages: readonly MessageLike[] | undefined, subtaskId?: string | null): string | null {
  for (let index = (messages?.length ?? 0) - 1; index >= 0; index -= 1) {
    const message = messages![index]!;
    if (!isSystem(message)) continue;
    const to = metaOf(message.meta as never).delegated_to;
    if (typeof to === "string" && (!subtaskId || to === subtaskId)) return message.created_at;
  }
  return null;
}

/**
 * The old task its holder passed on (`pass_task`): the system line `reassigned_to` written by the
 * holder himself — a director's «Передать» is the station «Передана» already.
 */
export function passedByHolderOf(
  messages: readonly MessageLike[] | undefined,
  task: { assignee_id: string; passed?: { full_name: string } | null },
): { to: string; at: string } | null {
  for (let index = (messages?.length ?? 0) - 1; index >= 0; index -= 1) {
    const message = messages![index]!;
    if (!isSystem(message) || !metaOf(message.meta as never).reassigned_to || message.sender_id !== task.assignee_id) continue;
    const named = task.passed?.full_name ?? (message.content?.startsWith("Передана: ") ? message.content.slice("Передана: ".length) : "");
    return named ? { to: named, at: message.created_at } : null;
  }
  return null;
}

/** The new task of a pass: who handed it on — the old holder himself, by the system line `passed_from`. */
export function passedFromOf(messages: readonly MessageLike[] | undefined): { name: string; at: string } | null {
  for (const message of messages ?? []) {
    const meta = metaOf(message.meta as never);
    if (!isSystem(message) || !meta.passed_from || !message.sender_id || meta.from_assignee_id !== message.sender_id) continue;
    const name = message.sender?.full_name;
    return name ? { name, at: message.created_at } : null;
  }
  return null;
}

/**
 * The branch of the path. `delegate` — the subtask (the newest; a recalled one tells nothing),
 * `delegatedAt` — when it was made (the system line, else the subtask's birth); `passed` — the old
 * task its holder passed on; `passedFrom` — the new task's giver.
 */
export function handoffSteps({
  delegate = null,
  delegatedAt = null,
  passed = null,
  passedFrom = null,
}: {
  delegate?: SubtaskTimes | null;
  delegatedAt?: string | null;
  passed?: { to: string; at: string } | null;
  passedFrom?: { name: string; at: string } | null;
}): HandoffStep[] {
  const steps: HandoffStep[] = [];
  if (passedFrom) steps.push({ key: "passed-from", text: `передал ${shortName(passedFrom.name)}`, at: passedFrom.at, state: "done", anchor: "handed" });
  if (delegate && delegate.status !== "revoked") {
    const name = delegate.assignee?.full_name ?? "";
    const who = shortName(name) || "Сотрудник";
    const at = delegatedAt ?? delegate.created_at ?? null;
    if (at) steps.push({ key: "delegated", text: `Делегировал ${dativeName(name) || "сотруднику"}`, at, state: "done", anchor: "work" });
    if (delegate.accepted_at) steps.push({ key: "taken", text: `${who} принял`, at: delegate.accepted_at, state: "done", anchor: "work" });
    if (delegate.completed_at && (delegate.status === "pending_review" || delegate.status === "done")) {
      steps.push({ key: "handed-in", text: `${who} сдал`, at: delegate.completed_at, state: "done", anchor: "work" });
    }
    if (delegate.status === "declined") steps.push({ key: "refused", text: `${who} не может`, at: delegate.closed_at ?? at ?? "", state: "bad", anchor: "work" });
  }
  if (passed) steps.push({ key: "passed", text: `Передал ${dativeName(passed.to) || passed.to}`, at: passed.at, state: "done", anchor: "closed" });
  return steps.filter((step) => step.at);
}

/** «11:49» today, «вчера 11:49», «пт 11:49», «27.11 11:49» before — the time a handoff is said with. */
export function handoffTime(iso: string, now: Date): string {
  const text = humanAqtobe(new Date(iso), now);
  return text.startsWith("сегодня ") ? text.slice("сегодня ".length) : text;
}

/** «Делегировал Стасу · 11:49» — one step in words. */
export function handoffLine(step: HandoffStep, now: Date): string {
  return `${step.text} · ${handoffTime(step.at, now)}`;
}
