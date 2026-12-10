import { humanAqtobe } from "@/lib/ai/time";
import { shortName } from "@/lib/people/names";

import { aboveOf, RELAY_LABEL, type AboveTask, type RelayReader } from "./chain";
import { dativeName, fromName } from "./issued";
import { metaOf } from "./lifecycle";
import type { Step, StepState } from "./overview";
import type { TaskStatus } from "./status-text";

/**
 * Who the work went to and when, in the task's path (D-226, the owner 2026-11-30: «если передали,
 * нужно показывать, когда передал и когда подчинённый взял»). The four stations of `stepsOf` stay
 * as they are; a handoff hangs under the station it happened at as a short branch of its own — a
 * task delegated: «Делегировано Стасу · 11:49», «Стас · принято · 11:52», «Стас · сдано · 14:10» (or
 * «Стас · отказ»); a task passed on: «Передано Айгуль · 11:49» on the old one, «передано от Марата ·
 * 11:49» on the new one. Every word fits any name: no verb in the past that would need a gender
 * (D-269). Pure — the phone's path and the computer's panel (`TaskLineage`) read the same steps.
 *
 * On the path «Делегирована» is a station of its own (`delegatedPath`, the owner 2026-11-30: «в
 * статусе делегировал нужно добавить как кружок в линии»), and what the person did hangs under it —
 * down to who looks at the work now: the head accepts it first, only then the task goes up for review.
 */

/** Which station of the path a branch hangs from. */
export type HandoffAnchor = "handed" | "work" | "delegated" | "review" | "closed";

export type HandoffStep = {
  key: string;
  /** the words without the time: «Делегировано Стасу» */
  text: string;
  /** when it happened; empty for a step that says where the work stands now («Стас · ещё не принято») */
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
  holder = null,
  reader = null,
}: {
  delegate?: SubtaskTimes | null;
  delegatedAt?: string | null;
  /** the head who holds the task and delegated it: «Проверяет Аян» while the person's work waits for him */
  holder?: string | null;
  /**
   * Who reads the branch (D-269, `RelayReader`): the holder — the handed-in work is his move, «Ждёт
   * вашей проверки» in amber; the reader above — the holder's business, «Проверяет Аян» quietly. Absent —
   * «Проверяет Аян» in amber, for a screen that does not say who reads it.
   */
  reader?: RelayReader | null;
  passed?: { to: string; at: string } | null;
  passedFrom?: { name: string; at: string } | null;
}): HandoffStep[] {
  const steps: HandoffStep[] = [];
  if (passedFrom) steps.push({ key: "passed-from", text: `передано ${fromName(passedFrom.name)}`, at: passedFrom.at, state: "done", anchor: "handed" });
  if (delegate && delegate.status !== "revoked") {
    const name = delegate.assignee?.full_name ?? "";
    const who = shortName(name) || "Сотрудник";
    const at = delegatedAt ?? delegate.created_at ?? null;
    if (at) {
      steps.push({ key: "delegated", text: `Делегировано ${dativeName(name) || "сотруднику"}`, at, state: "done", anchor: "work" });
      // where the work stands now is said without a time: nothing has happened yet
      if (delegate.status === "sent") steps.push({ key: "untaken", text: `${who} · ещё не принято`, at: "", state: "current", anchor: "work" });
    }
    if (delegate.accepted_at) steps.push({ key: "taken", text: `${who} · принято`, at: delegate.accepted_at, state: "done", anchor: "work" });
    if (delegate.completed_at && (delegate.status === "pending_review" || delegate.status === "done")) {
      steps.push({ key: "handed-in", text: `${who} · сдано`, at: delegate.completed_at, state: "done", anchor: "work" });
    }
    // the head accepts the person's work first — only then the task goes up for review
    if (at && delegate.status === "pending_review") {
      const text = reader === "holder" ? "Ждёт вашей проверки" : holder ? `Проверяет ${shortName(holder)}` : "Ждёт приёмки";
      steps.push({ key: "awaits", text, at: "", state: reader === "above" ? "current" : "warn", anchor: "work" });
    }
    if (delegate.status === "done" && delegate.closed_at) steps.push({ key: "accepted", text: "Принята", at: delegate.closed_at, state: "done", anchor: "work" });
    if (delegate.status === "declined") steps.push({ key: "refused", text: `${who} · отказ`, at: delegate.closed_at ?? at ?? "", state: "bad", anchor: "work" });
  }
  if (passed) steps.push({ key: "passed", text: `Передано ${dativeName(passed.to) || passed.to}`, at: passed.at, state: "done", anchor: "closed" });
  return steps.filter((step) => step.at || TIMELESS.has(step.key));
}

/**
 * The doer's own subtask once their head accepted it while the order above is still open (D-269,
 * `aboveOf`): under «На проверке» — «Принято · Марат · 14:30», then who checks the order now
 * («Проверяет директор», «Проверяет руководитель»), or «Директор вернул на доработку» when the order
 * came back. The head is the subtask's author — the doer never reads the order above. Nothing open
 * above — no steps: the task's own stations say it.
 */
export function aboveSteps(task: AboveTask & { closed_at?: string | null; author?: { full_name: string } | null }): HandoffStep[] {
  const above = aboveOf(task);
  if (!above) return [];
  const head = shortName(task.author?.full_name);
  const steps: HandoffStep[] = [];
  if (task.closed_at) steps.push({ key: "head-accepted", text: head ? `Принято · ${head}` : "Принято руководителем", at: task.closed_at, state: "done", anchor: "review" });
  if (above.kind === "review") {
    steps.push({ key: "above-review", text: above.by === "head" ? "Проверяет руководитель" : "Проверяет директор", at: "", state: "current", anchor: "review" });
  } else {
    steps.push({ key: "above-returned", text: `${task.above_lane === "head" ? "Руководитель" : "Директор"} вернул на доработку`, at: "", state: "redo", anchor: "review" });
  }
  return steps;
}

/** The steps that say where the work stands now, not what happened: drawn without a time. */
const TIMELESS: ReadonlySet<string> = new Set(["untaken", "awaits", "above-review", "above-returned"]);

/** The second station of `stepsOf` while the task is simply being done. */
const IN_WORK = "В работе";

const isWaitingState = (state: StepState) => state === "current" || state === "warn" || state === "redo" || state === "bad";

/**
 * The path of a task passed down: the four stations of `stepsOf` and «Делегирована» (`RELAY_LABEL`)
 * between «В работе» and «На проверке» — a station as the others, with the time of the delegation. While the
 * person works or the head has not accepted the work yet, the task waits there (the breath, the
 * deadline ring, amber and red move to it from «В работе»); once the work is accepted it is passed,
 * and «На проверке» is the director's. What the person did hangs under the new station. A task not
 * delegated, one refused, or one sent back for rework, keeps its four stations.
 */
export function delegatedPath(steps: readonly Step[], handoffs: readonly HandoffStep[]): { steps: Step[]; branch: HandoffStep[] } {
  const delegated = handoffs.find((step) => step.key === "delegated");
  const index = steps.findIndex((step) => step.key === "work");
  const work = steps[index];
  const same = { steps: [...steps], branch: [...handoffs] };
  // only the ordinary «В работе»: the same place holds «Отказ» and «Доработка» (`stepsOf`), and
  // neither is a station the task has passed — those keep their four stations and the branch
  if (!delegated || !work || work.label !== IN_WORK) return same;
  const accepted = handoffs.some((step) => step.key === "accepted");
  const waits = isWaitingState(work.state);
  if (work.state !== "done" && !(waits && !accepted)) return same;
  const station: Step = { key: "delegated", label: RELAY_LABEL, at: delegated.at, state: waits ? work.state : "done" };
  return {
    steps: [...steps.slice(0, index), waits ? { ...work, state: "done" } : work, station, ...steps.slice(index + 1)],
    branch: handoffs.filter((step) => step !== delegated).map((step) => (step.anchor === "work" ? { ...step, anchor: "delegated" } : step)),
  };
}

/** «11:49» today, «вчера 11:49», «пт 11:49», «27.11 11:49» before — the time a handoff is said with. */
export function handoffTime(iso: string, now: Date): string {
  const text = humanAqtobe(new Date(iso), now);
  return text.startsWith("сегодня ") ? text.slice("сегодня ".length) : text;
}

/**
 * Who wrote a card's last word (D-223, D-226): «Вы»; the name the read brought with it; the holder; the
 * person the work was passed down to (`doers` — the task's subtasks) — the holder's name never stands
 * over somebody else's words (a report passed up is its doer's). Nobody known — «Сотрудник».
 */
export function wordAuthorOf(
  last: { sender_id: string; sender?: { full_name: string } | null },
  task: { assignee_id: string; assignee?: { full_name: string } | null },
  meId: string,
  doers: readonly ({ assignee_id?: string; assignee?: { full_name: string } | null } | null | undefined)[] = [],
): string {
  if (last.sender_id === meId) return "Вы";
  if (last.sender?.full_name) return last.sender.full_name;
  if (last.sender_id === task.assignee_id) return task.assignee?.full_name ?? "Сотрудник";
  return doers.find((doer) => doer?.assignee_id === last.sender_id)?.assignee?.full_name ?? "Сотрудник";
}

/** «Делегировано Стасу · 11:49» — one step in words. */
export function handoffLine(step: HandoffStep, now: Date): string {
  return step.at ? `${step.text} · ${handoffTime(step.at, now)}` : step.text;
}
