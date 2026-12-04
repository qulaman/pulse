import { departmentAddress, type DepartmentRef } from "@/lib/ai/departments";
import type { Note } from "@/lib/notes/queries";
import { shortName } from "@/lib/people/names";
import { fits, searchWords } from "@/lib/people/search";
import { AWAY_WORD } from "@/lib/tasks/issued";

import type { Who } from "./assignPoint";
import { branchesOf } from "./tree";

/**
 * «Раздать поручения» on the desk (D-254), as arithmetic: whom a line goes to (people, or a
 * department — then its head), by when, and what a point takes with it. A point and its sub-points
 * are handed out two ways, and the screen never asks which: every sub-point with its own «Кому» is
 * a task of its own; a point with a «Кому» takes the sub-points that have none inside its task, as
 * a list — «целиком одному». Pure — tests in `handout.test.ts`.
 */

/** Whom a line goes to: a person; `via` — picked as a department, the person is its head (D-225). */
export type Addressee = Who & { via?: { id: string; name: string } };

/** A line's choice. `deadlineIso`: undefined — follows «Срок всем», null — «без срока» said for this line. */
export type LinePick = { people: Addressee[]; deadlineIso?: string | null; urgent: boolean };

/** A line of the hand-out: a point with the sub-points that have words, or one of those sub-points. */
export type HandLine = { row: Note; sub: boolean; parentId: string | null; kids: Note[] };

export const EMPTY_PICK: LinePick = { people: [], urgent: false };

const hasWords = (row: Pick<Note, "text">) => row.text.trim().length > 0;
const isOpen = (row: Pick<Note, "converted_task_id">) => row.converted_task_id === null;
const hasPeople = (pick: LinePick | undefined): pick is LinePick => Boolean(pick && pick.people.length > 0);

/** The lines in the order of the board: points, each with its sub-points; only what has words. */
export function handLines(rows: readonly Note[]): HandLine[] {
  return branchesOf(rows).flatMap(({ point, children }) => {
    const kids = children.filter(hasWords);
    return [...(hasWords(point) ? [{ row: point, sub: false, parentId: null, kids }] : []), ...kids.map((kid) => ({ row: kid, sub: true, parentId: point.id, kids: [] }))];
  });
}

/**
 * The sub-points a point takes inside its task: still open, not ticked, with nothing said about
 * them. A sub-point with a «Кому», a deadline or «срочно» of its own stands on its own line — a
 * list inside a task has no place for them, and nothing the director set is dropped unseen.
 */
export function foldedKids(line: HandLine, picks: ReadonlyMap<string, LinePick>): Note[] {
  if (line.sub || !isOpen(line.row) || !hasPeople(picks.get(line.row.id))) return [];
  return line.kids.filter((kid) => isOpen(kid) && kid.done_at === null && !picks.has(kid.id));
}

/** Whose task a sub-point goes inside — its point's people — or null: it stands on its own. */
export function foldedInto(line: HandLine, lines: readonly HandLine[], picks: ReadonlyMap<string, LinePick>): Addressee[] | null {
  if (!line.sub || !line.parentId) return null;
  const parent = lines.find((other) => other.row.id === line.parentId);
  if (!parent || !foldedKids(parent, picks).some((kid) => kid.id === line.row.id)) return null;
  return picks.get(parent.row.id)?.people ?? null;
}

/** One request of the hand-out: a line, its people, its deadline, the sub-points inside it. */
export type Send = { row: Note; people: Addressee[]; deadlineIso: string | null; urgent: boolean; kids: Note[] };

/** What «Отправить» sends: every open line with a «Кому», its own deadline or the one for all. */
export function sendsOf(lines: readonly HandLine[], picks: ReadonlyMap<string, LinePick>, commonIso: string | null): Send[] {
  return lines.flatMap((line) => {
    const pick = picks.get(line.row.id);
    if (!isOpen(line.row) || !hasPeople(pick)) return [];
    return [{ row: line.row, people: pick.people, deadlineIso: pick.deadlineIso === undefined ? commonIso : pick.deadlineIso, urgent: pick.urgent, kids: foldedKids(line, picks) }];
  });
}

/** How many tasks the sends make: one per person of a line. */
export function taskCount(sends: readonly Send[]): number {
  return sends.reduce((sum, send) => sum + send.people.length, 0);
}

/**
 * What a send is, as a key: the same line to the same people with the same deadline, urgency and
 * sub-points. The `client_request_id` is kept per signature (principle 7): a second press after a
 * lost answer lands on the tasks already made, and a changed line is a new request.
 */
export function sendSignature(send: Send): string {
  return JSON.stringify([send.row.id, send.people.map((person) => person.id), send.deadlineIso, send.urgent, send.kids.map((kid) => kid.id)]);
}

/**
 * «Каждому подпункту»: the point's choice goes down to every sub-point it would have taken inside
 * its task — each becomes a task of its own for the same people and deadline — and the point itself
 * is no longer sent. Null — the point has nothing to give down.
 */
export function fillDown(line: HandLine, picks: ReadonlyMap<string, LinePick>): Map<string, LinePick> | null {
  const pick = picks.get(line.row.id);
  const kids = foldedKids(line, picks);
  if (!hasPeople(pick) || kids.length === 0) return null;
  const next = new Map(picks);
  for (const kid of kids) next.set(kid.id, { ...pick, people: [...pick.people] });
  next.delete(line.row.id);
  return next;
}

/** «Ерлан», «Продажи · Марат» — a chosen addressee on its chip. */
export function addresseeLabel(person: Addressee): string {
  const name = shortName(person.full_name) || person.full_name;
  return person.via ? `${person.via.name} · ${name}` : name;
}

/* ------------------------------------------------------------------ a department in «Кому» */

type RosterRow = { id: string; full_name: string; aliases?: string[] | null; is_active: boolean; availability?: string | null };

/** A department the typed words fit: its head gets the task; `why` — it cannot be given one, and the reason. */
export type DepartmentOption = { id: string; name: string; head: Who | null; standsFor: string | null; why: string | null };

/** A word that says «a department», not which one: «отд», «отдел», «отделу». */
const isGeneric = (word: string) => (word.length >= 2 && "отдел".startsWith(word)) || word.startsWith("отдел");

/**
 * The departments a typed «Кому» fits (two letters at least): by the words of the name — «прод»,
 * «бухгалтерии» — and «отдел» alone lists them all, past `limit`. Whom the task goes to is the route of a spoken
 * «отделу продаж» (D-225, D-236): the head, or who stands in while the head is away; a department
 * with nobody to take it is shown with the reason and cannot be picked. `selfId` — who is giving
 * the task (he is not among `people`): a department that comes to him says so, not «нет руководителя».
 */
export function departmentOptions(typed: string, departments: readonly DepartmentRef[], people: readonly RosterRow[], limit = 4, selfId: string | null = null): DepartmentOption[] {
  const words = searchWords(typed);
  if (words.join("").length < 2 || departments.length === 0) return [];
  const naming = words.filter((word) => !isGeneric(word));
  if (naming.length === 0 && !words.some(isGeneric)) return [];
  const roster = people.map((person) => ({ ...person, aliases: person.aliases ?? [] }));
  const byId = new Map(roster.map((person) => [person.id, person]));
  return departments
    .filter((department) => {
      const name = searchWords(department.name);
      return naming.every((word) => name.some((part) => fits(word, part)));
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ru"))
    .slice(0, naming.length === 0 ? undefined : limit)
    .map((department) => {
      const address = departmentAddress(department, departments, roster);
      const head = address.head_id ? byId.get(address.head_id) : undefined;
      if (head) {
        return { id: department.id, name: department.name, head: { id: head.id, full_name: head.full_name }, standsFor: address.away ? `за ${shortName(address.away.full_name)}: ${AWAY_WORD[address.away.availability]}` : null, why: null };
      }
      const why =
        selfId !== null && department.head_id === selfId
          ? "руководитель — вы"
          : address.away
            ? `руководитель ${shortName(address.away.full_name) || "отдела"} ${AWAY_WORD[address.away.availability]}`
            : "нет руководителя";
      return { id: department.id, name: department.name, head: null, standsFor: null, why };
    });
}

/* ------------------------------------------------------------------ what a point's sub-points came to */

type TaskLike = { id: string; status: string };

/**
 * «2 из 3» at a point whose sub-points were handed out as tasks of their own: how many of them are
 * done — ticked on the board, every task of the line accepted, or, for a sub-point that went inside
 * the point's task, that task accepted (`ownDone`). Null — none of them is a task of its own
 * (nothing handed, or they all went inside the point's task): there is nothing to count.
 */
export function branchProgress(kids: readonly Note[], tasksOf: (row: Note) => readonly TaskLike[], ownTaskId: string | null, ownDone = false): { done: number; total: number } | null {
  const lines = kids.filter(hasWords);
  let handed = 0;
  let done = 0;
  for (const kid of lines) {
    const tasks = tasksOf(kid);
    const own = kid.converted_task_id !== null && kid.converted_task_id !== ownTaskId;
    const inside = kid.converted_task_id !== null && kid.converted_task_id === ownTaskId;
    if (own) handed += 1;
    if (kid.done_at !== null || (inside && ownDone) || (own && tasks.length > 0 && tasks.every((task) => task.status === "done"))) done += 1;
  }
  return handed === 0 ? null : { done, total: lines.length };
}
