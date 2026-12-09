import { dismissToast, toast } from "@/components/ui/Toast";

/** What of a task failed: a move, a request for more time, a message in its thread. */
export type FailedAction = "move" | "time" | "message";

type Said = { toastId: number; of?: string };

/**
 * The plaque said for a task's failed action (D-266): one per task and action — a newer failure of the
 * same replaces it, so a server down for a minute leaves one plaque a task, not a wall of them. It names
 * the task, stays until «Повторить» or its «×», and goes by itself once the action is tried again.
 * `of` — which try it speaks of (a message's id): another message of the same task, sent meanwhile,
 * does not take down the plaque of one still not sent.
 */
const said = new Map<string, Said>();

const slot = (taskId: string, action: FailedAction) => `${taskId}:${action}`;

export function sayFailure(input: {
  taskId: string;
  action: FailedAction;
  text: string;
  /** the task's title, as the screen shows it; absent — the words alone */
  subject?: string | null;
  retry: () => void;
  of?: string;
}): void {
  const key = slot(input.taskId, input.action);
  const was = said.get(key);
  if (was) dismissToast(was.toastId);
  const toastId = toast(input.text, { action: { label: "Повторить", onClick: input.retry }, sticky: true, subject: input.subject?.trim() || undefined });
  said.set(key, { toastId, of: input.of });
}

/** The action is tried again (or went): its plaque goes. `of` — only the plaque of this very try. */
export function clearFailure(taskId: string, action: FailedAction, of?: string): void {
  const key = slot(taskId, action);
  const was = said.get(key);
  if (!was || (of !== undefined && was.of !== undefined && was.of !== of)) return;
  said.delete(key);
  dismissToast(was.toastId);
}
