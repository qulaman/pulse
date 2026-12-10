import { relayCallsHolder, relayOf, type Relay } from "@/lib/tasks/chain";
import { bossText, runnerOf } from "@/lib/tasks/issued";
import { isOverdue, pluralRu, type TaskStatus } from "@/lib/tasks/status-text";

/**
 * A head's own orders that are out of his hands (D-269) — what his home shows as a block of its own,
 * under the decisions: the orders he passed down («Делегировано», the stage of `lib/tasks/chain`,
 * each with its deadline) and the orders he handed in, waiting for the check above («Сдано
 * директору»). An order that calls him — late, sent back, new — is not here: it stands on top
 * among his moves. Pure: the screen reads, this sorts.
 */

/** His own order as the block needs it. */
export type ChainOrder = { id: string; status: TaskStatus; deadline: string | null; created_at?: string; department_id?: string | null; assignee_id?: string };

/** The live subtask of an order, or the one «Делегировать» is making right now (`useDelegatingStore`). */
export type Doer = { status: TaskStatus; assignee?: { full_name: string } | null };

/** «Делегировать» on its way to the server: who the subtask goes to (`Delegating` of `lib/tasks/delegating`). */
export type Passing = Readonly<Record<string, { name: string }>>;

export type PassedOrder<O> = { task: O; relay: Relay; overdue: boolean };

export type OwnChain<O> = {
  /** «Делегировано»: passed down, the work is with somebody below — what waits for him below first (handed in, refused, late), then the nearest deadline */
  passed: PassedOrder<O>[];
  /** handed in and waiting for whoever checks it above — the nearest deadline first */
  handed: O[];
  /** the ids of both: the screen draws them apart from «Ваши дела» (`MyWork apart`) */
  apart: ReadonlySet<string>;
};

/** The order as the boss words read it: whose department, whose hands. */
const asBoss = (task: ChainOrder) => ({ department_id: task.department_id ?? null, assignee_id: task.assignee_id ?? null });

const dueAt = (task: { deadline: string | null }) => (task.deadline ? new Date(task.deadline).getTime() : Number.POSITIVE_INFINITY);
const byDue = <O extends ChainOrder>(a: O, b: O) => dueAt(a) - dueAt(b) || (a.created_at ?? "").localeCompare(b.created_at ?? "");

/**
 * Who does the work of each order passed down: its live subtask (`delegatesByParent`), else — while
 * «Делегировать» waits out its «Отменить» and the server has not made the subtask yet — the person
 * picked, untaken: the order stands as passed down from the tap on, with no frame in between.
 */
export function doerOf(delegates: ReadonlyMap<string, Doer>, passing: Passing = {}): (id: string) => Doer | null {
  return (id) => {
    const live = delegates.get(id);
    if (live) return live;
    const picked = passing[id];
    return picked ? { status: "sent", assignee: { full_name: picked.name } } : null;
  };
}

/**
 * The head's orders out of his hands. `calls` — the ids that stand on top among his moves
 * (`ownCalling`): an order passed down that runs late or comes back is his to move again, so it is
 * drawn there and not here.
 */
export function ownChain<O extends ChainOrder>(own: readonly O[], now: Date, calls: ReadonlySet<string>, doer: (id: string) => Doer | null): OwnChain<O> {
  const passed: PassedOrder<O>[] = [];
  const handed: O[] = [];
  for (const task of own) {
    if (calls.has(task.id)) continue;
    if (task.status === "pending_review") {
      handed.push(task);
      continue;
    }
    const relay = relayOf(task, doer(task.id));
    if (relay) passed.push({ task, relay, overdue: isOverdue(task, now) });
  }
  // what waits for him below — handed in, refused, late — first; then the nearest deadline
  const urgent = (one: PassedOrder<O>) => (one.overdue || relayCallsHolder(one.relay) ? 0 : 1);
  passed.sort((a, b) => urgent(a) - urgent(b) || byDue(a.task, b.task));
  handed.sort(byDue);
  return { passed, handed, apart: new Set([...passed.map((one) => one.task.id), ...handed.map((task) => task.id)]) };
}

/**
 * Who checks his orders handed in: the director, a head above, or — of several — both kinds. Null —
 * nothing is handed in. `runnerOf` — the rule the cards' «у директора / у руководителя» follow.
 */
export type CheckedBy = "director" | "head" | "both";

export function checkedBy(handed: readonly ChainOrder[]): CheckedBy | null {
  if (handed.length === 0) return null;
  const lanes = new Set(handed.map((task) => runnerOf(asBoss(task))));
  return lanes.size > 1 ? "both" : lanes.has("head") ? "head" : "director";
}

/** «На проверке у директора» — the stage of one order he handed in, in the words of who checks it. */
export function handedLabel(task: ChainOrder): string {
  return bossText("На проверке у директора", asBoss(task));
}

/** «Сдано директору» — the head of the group, in the words of who checks what is in it. */
export function handedTitle(by: CheckedBy | null): string {
  return by === "head" ? "Сдано руководителю" : by === "both" ? "Сдано на проверку" : "Сдано директору";
}

/** The folded row's one line: one order — its title; several — where they wait («на проверке у директора»). */
export function handedHint(handed: readonly (ChainOrder & { title: string })[], by: CheckedBy | null): string {
  if (handed.length === 1) return handed[0].title;
  return by === "head" ? "на проверке у руководителя" : by === "both" ? "на проверке" : "на проверке у директора";
}

/** How many orders passed down stand as cards; the rest are one row «Ещё», opened in place. */
export const PASSED_SHOWN = 3;

const PASSED: [string, string, string] = ["делегирована", "делегированы", "делегировано"];

/** «2 делегированы» — a piece of the home's one line, in the words of the line's other pieces («1 не принята давно»). */
export function passedWords(count: number): string {
  return `${count} ${pluralRu(count, PASSED)}`;
}

/** «1 на проверке у директора» — the same for what he handed in; of both kinds — «на проверке» alone. */
export function handedWords(count: number, by: CheckedBy | null): string {
  return `${count} ${by === "head" ? "на проверке у руководителя" : by === "both" ? "на проверке" : "на проверке у директора"}`;
}
