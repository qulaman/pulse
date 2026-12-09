import type { RowKey } from "@/lib/desk/tasks";
import { answersFor } from "@/lib/tasks/answers";

/**
 * «.» on a task: its «Ещё» under `root` opens as if clicked — a row's «⋯», the panel's or the
 * stack's «Ещё», each marked `data-desk-more` with the task's id.
 */
export function openMoreOf(taskId: string, root: ParentNode | null | undefined) {
  root?.querySelector<HTMLElement>(`[data-desk-more="${CSS.escape(taskId)}"]`)?.click();
}

export type TaskKeyTarget = {
  /** where the task's «Ещё» stands */
  root: ParentNode | null | undefined;
  /** the task's letters (`rowKeys`) */
  letters: readonly RowKey[];
  /** the employee's open question: the digits give its quick answers (`answersFor`) */
  question?: string | null;
  now?: Date;
  onAnswer?: (text: string, deadlineIso: string | undefined) => void;
  /** a letter's move; «reply» — the caret into the answer field */
  onLetter: (action: RowKey["action"]) => void;
  /** Enter — the card's main move (the stack of «Разобрать»); absent — Enter is not the task's here */
  onEnter?: () => void;
};

/** The key as the keydown tells it: which, and whether it is a held key's repeat. */
export type TaskKeyPress = { code: string; repeat: boolean };

/**
 * One task's own keys at the desk — the table's chosen row, the decision under the cursor of
 * «Сегодня», the card of «Разобрать», the panel: «.» opens its «Ещё», a digit gives the quick
 * answer of that number to its open question, a letter does its move, Enter the stack's main one.
 * True — the key was the task's: the caller takes it (`preventDefault`).
 *
 * A held key repeats its keydown, and the next task comes up under it: only the press itself acts,
 * its repeats are taken and do nothing — a held Enter or A never decides task after task (D-266).
 */
export function pressTaskKey(key: TaskKeyPress, task: { id: string; deadline: string | null }, target: TaskKeyTarget): boolean {
  const act = actOf(key.code, task, target);
  if (!act) return false;
  if (!key.repeat) act();
  return true;
}

function actOf(code: string, task: { id: string; deadline: string | null }, target: TaskKeyTarget): (() => void) | null {
  if (code === "Period") return () => openMoreOf(task.id, target.root);
  if ((code === "Enter" || code === "NumpadEnter") && target.onEnter) return target.onEnter;
  const digit = /^Digit([1-9])$/.exec(code);
  if (digit && target.question && target.onAnswer) {
    const answer = answersFor(target.question, task.deadline, target.now)[Number(digit[1]) - 1];
    const onAnswer = target.onAnswer;
    return answer ? () => onAnswer(answer.text, answer.deadlineIso) : null;
  }
  const letter = target.letters.find((one) => one.code === code);
  return letter ? () => target.onLetter(letter.action) : null;
}
