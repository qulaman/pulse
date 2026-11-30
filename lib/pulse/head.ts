import { shortName } from "@/lib/people/names";
import { pluralRu } from "@/lib/tasks/status-text";

import { quoteTitle } from "./briefing";
import type { Phrase } from "./board";

/**
 * A head's Лента hears the department's work that waits for the head (D-224): what somebody of the
 * branch handed in or refused — the same words as the head's push («На приёмку · Ерлан»), with the
 * task. The director's orders to the head's people never get here (`decisionsOf` keeps them out),
 * and the head's own work is the employee's side of Лента, as for anybody.
 */
type Decision = { id: string; status: string; title: string; assignee?: { full_name: string } | null; question?: string | null; time_request?: unknown };

function said(task: Decision): Phrase | null {
  const who = shortName(task.assignee?.full_name) || "Сотрудник";
  if (task.status === "pending_review") return { text: `На приёмку · ${who}: ${quoteTitle(task.title)}`, tone: "warn" };
  if (task.status === "declined") return { text: `Не может · ${who}: ${quoteTitle(task.title)}`, tone: "warn" };
  // a question and a request for time wait for the head too, and are counted with the rest (D-224)
  if (task.time_request) return { text: `Просит срок · ${who}: ${quoteTitle(task.title)}`, tone: "warn" };
  if (task.question) return { text: `Вопрос · ${who}: ${quoteTitle(task.title)}`, tone: "warn" };
  return null;
}

/** One phrase per decision that has just come: a task that was not waiting for the head a moment ago. */
export function describeDecisions(prev: readonly Decision[], next: readonly Decision[]): Phrase[] {
  const before = new Map(prev.map((task) => [task.id, task.status]));
  const phrases: Phrase[] = [];
  for (const task of next) {
    if (before.get(task.id) === task.status) continue;
    const phrase = said(task);
    if (phrase) phrases.push(phrase);
  }
  return phrases;
}

/** The ids that wait for the head now and did not a moment ago — the face catches each (game feel, 1a). */
export function arrivedDecisions(prev: readonly Pick<Decision, "id" | "status">[], next: readonly Pick<Decision, "id" | "status">[]): string[] {
  const before = new Map(prev.map((task) => [task.id, task.status]));
  return next.filter((task) => before.get(task.id) !== task.status).map((task) => task.id);
}

/** «Отдел: 2 ждут решения» — the row that leads from «Дела» on Лента to the head's «Отдел». */
export function decisionsRow(count: number): string {
  return `Отдел: ${count} ${pluralRu(count, ["ждёт", "ждут", "ждут"])} решения`;
}
