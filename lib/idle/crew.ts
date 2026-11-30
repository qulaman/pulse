import { bossOf, type Department, type OrgPerson } from "@/lib/people/org";
import { pluralRu } from "@/lib/tasks/status-text";

import { lookOf, urgencyOf, wordOf, type CrewTask, type Look } from "./look";
import type { Member } from "./people";

/**
 * Who stands in the director's field (D-228). The waiting screen shows the people who answer to the
 * director himself — the heads of the top departments, the people of no department, the people of a
 * department with nobody heading it or any department above (`bossOf` is null). Everybody else stands
 * behind their boss: a head's circle carries the work of his whole branch and its alarms over the
 * director's own tasks, and his card lists the people who answer to him. A company without
 * departments — or before they are read — is the field as it always was: everybody.
 */

export type CrewTree<P> = {
  /** the circles of the field */
  top: P[];
  /** who answers to whom: a boss's id → the people right under him, in the order given */
  under: Map<string, P[]>;
};

/**
 * `field` — the people who may stand in the field (working, not the director, not the wall, not a
 * secretary); `people` — the whole roster, for `bossOf` (a head who has left heads nobody).
 */
export function crewTree<P extends OrgPerson>(
  field: readonly P[],
  people: readonly OrgPerson[],
  departments: readonly Department[] | null | undefined,
): CrewTree<P> {
  const under = new Map<string, P[]>();
  if (!departments || departments.length === 0) return { top: [...field], under };
  const inField = new Set(field.map((person) => person.id));
  const bossById = new Map<string, string>();
  for (const person of field) {
    const boss = bossOf(person, people, departments);
    if (boss && boss.id !== person.id && inField.has(boss.id)) bossById.set(person.id, boss.id);
  }
  // nobody is lost: whoever cannot reach the field through their bosses (a loop in odd rows) stands in it
  const reaches = (id: string) => {
    const seen = new Set<string>();
    for (let at: string | undefined = id; at; at = bossById.get(at)) {
      if (seen.has(at)) return false;
      seen.add(at);
    }
    return true;
  };
  const top: P[] = [];
  for (const person of field) {
    const boss = bossById.get(person.id);
    if (boss && reaches(person.id)) {
      const list = under.get(boss) ?? [];
      list.push(person);
      under.set(boss, list);
    } else top.push(person);
  }
  return { top, under };
}

/**
 * The field's members with their people inside: a head carries `people` (right under him, heads
 * of groups with their own), `branch` — every task of everybody under him at any depth — and `size`,
 * how many people that is. `make` turns a person into a member with his own tasks.
 */
export function fieldMembers<P extends { id: string }>(tree: CrewTree<P>, make: (person: P) => Member): Member[] {
  const build = (person: P, seen: ReadonlySet<string>): Member => {
    const member = make(person);
    const below = (tree.under.get(person.id) ?? []).filter((next) => !seen.has(next.id));
    if (below.length === 0) return member;
    const people = below.map((next) => build(next, new Set([...seen, next.id])));
    const branch = people.flatMap((next) => [...next.tasks, ...(next.branch ?? [])]);
    const size = people.reduce((sum, next) => sum + 1 + (next.size ?? 0), 0);
    return { ...member, people, branch, size };
  };
  return tree.top.map((person) => build(person, new Set([person.id])));
}

/** Everything a circle stands for: the person's own tasks and, for a head, his branch's. */
export function crewTasks(member: Pick<Member, "tasks" | "branch">): CrewTask[] {
  return member.branch?.length ? [...member.tasks, ...member.branch] : member.tasks;
}

/** The circle of a member, his branch included — a done task only while the screen keeps its gold. */
export function crewLook(member: Pick<Member, "tasks" | "branch">, keep: (task: CrewTask) => boolean = (task) => task.status !== "done"): Look {
  return lookOf(crewTasks(member).filter(keep));
}

/**
 * How loud a person's row is in «Люди отдела»: a refusal, a deadline gone, work handed in to the
 * director, something to read — then work, then nothing to do. A department's task is never loud.
 */
export function alarmRank(look: Look): number {
  if (!look.busy) return 6;
  if (look.badge === "declined") return 0;
  const lead = look.lead;
  const loud = lead && !lead.department ? urgencyOf(lead) : 9;
  if (loud <= 2) return loud;
  if (look.badge) return 3;
  return 4;
}

/** The people of a card, the ones that need the director first; within a rank — as given (by name). */
export function peopleOrder<T extends Pick<Member, "tasks" | "branch">>(people: readonly T[]): T[] {
  return people
    .map((member, index) => ({ member, index, rank: alarmRank(crewLook(member)) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.member);
}

/**
 * A row of «Люди отдела» in words: the stage of the task that matters most — the director's before a
 * department's — or «дел нет» (DESIGN §5: no word agrees with the person); the open tasks; for a head of
 * a group, how many people he has.
 */
export function personLine(member: Pick<Member, "tasks" | "branch" | "size">): { word: string; tasks: string | null; people: string | null } {
  const own = member.tasks.filter((task) => task.status !== "done");
  const look = lookOf(own);
  const open = own.length;
  return {
    word: look.lead ? wordOf(look.lead) : "дел нет",
    tasks: open > 0 ? `${open} ${pluralRu(open, ["задача", "задачи", "задач"])}` : null,
    people: member.size ? `${member.size} ${pluralRu(member.size, ["человек", "человека", "человек"])}` : null,
  };
}
