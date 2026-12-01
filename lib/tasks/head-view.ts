import { awayHeadOf, awayOf, deciderOf, isDirectorTask, isNearestHead, runsTask, waitsForHead, type AskingTask, type HeadTree, type LaneTask, type Reach } from "./department";
import { shortName } from "@/lib/people/names";
import type { Json } from "@/lib/supabase/types";

import { AWAY_WORD, holderByline, standInWords, type BylineTask } from "./issued";
import { metaOf } from "./lifecycle";
import { awaitsMyMove } from "./my-move";
import type { DirectorTab, StatusScreen } from "./overview";
import type { Me, TaskRow } from "./query-core";

/**
 * The head's «Дела» (D-222, D-224): a head is an employee first — their own orders, as everybody's —
 * and runs a department besides. The tab holds both, by a switch of two parts: «Мои дела» (the
 * employee's screen as it is) and «Отдел» (the director's screen on the department's work the head
 * runs). Pure rules, so the switch, its first look and its numbers are tested, not eyeballed.
 */

export type HeadView = "mine" | "department";

type Who = Pick<Me, "userId" | "role">;

/** The address keeps the choice (`?view=department`); anything else is no choice yet. */
export function headViewOf(param: string | null | undefined): HeadView | null {
  return param === "department" || param === "mine" ? param : null;
}

/** Only a head with a department has the switch: everybody else's «Дела» stay as they were. */
export function hasDepartmentView(me: Pick<Me, "role"> | null | undefined, department: unknown): boolean {
  return me?.role === "manager" && Boolean(department);
}

/**
 * What waits for the head in the department (`waitsForHead`): handed in, refused, a question or a
 * request for time — on the tasks the head runs and, with the tree given, is the nearest head of
 * (D-224): what a group's own head decides waits for him, not for the head above.
 */
export function decisionsOf<T extends AskingTask>(rows: readonly T[], me: Who, reach: Reach, tree?: HeadTree | null): T[] {
  return rows.filter((task) => waitsForHead(task, me, reach, tree));
}

/**
 * The first look of the head's «Дела»: «Отдел» when something there waits for the head's decision,
 * «Мои дела» otherwise — the head's own orders are the default, as for anybody (D-173).
 */
export function defaultHeadView(rows: readonly AskingTask[], me: Who, reach: Reach, tree?: HeadTree | null): HeadView {
  return decisionsOf(rows, me, reach, tree).length > 0 ? "department" : "mine";
}

/** The head's tabs of «Отдел» (CONTRACT §1): the head's move, the department's hands, history. */
export const HEAD_TAB_LABEL: Record<DirectorTab, string> = { yours: "Ждут меня", working: "У отдела", closed: "Закрытые" };

/** The quiet word on a task the director gave the head's person directly: seen, not run (D-222). */
export const FROM_DIRECTOR = "от директора";

/**
 * Who gave a quiet task, said by the person's name on the head's «Отдел»: the director's order
 * «от директора», a department's above the head's «от Марата» — the task belongs to that department.
 */
export function quietWord(task: BylineTask): string {
  return isDirectorTask(task) ? FROM_DIRECTOR : (holderByline(task) ?? FROM_DIRECTOR);
}

/**
 * The department's work as the head's «Отдел» shows it: the tasks of the departments the head runs
 * (whoever gave them), and — quiet, with no keys — whatever else the head's people hold: the
 * director's orders and a department's above, seen and not run. The head's own orders are «Мои
 * дела», never here.
 */
export function departmentLane<T extends LaneTask & { id: string }>(
  rows: readonly T[],
  me: Who,
  reach: Reach,
  tree?: HeadTree | null,
): { all: T[]; quiet: ReadonlySet<string>; far: ReadonlySet<string> } {
  const all = rows.filter((task) => task.assignee_id !== me.userId && (runsTask(task, me, reach) || reach.people.has(task.assignee_id)));
  const quiet = new Set(all.filter((task) => !runsTask(task, me, reach)).map((task) => task.id));
  // a group's work its own head decides (D-224): the head above sees it «У отдела» and may decide it,
  // but it waits for nobody's move on his screen — no reason, no «Ждут меня», no number
  const far = new Set(tree ? all.filter((task) => !quiet.has(task.id) && !isNearestHead(task, me, tree)).map((task) => task.id) : []);
  return { all, quiet, far };
}

/**
 * The words beside the tasks a head decides now only because their own head is away (D-236) — «за
 * Ерлана: в отпуске» — by task id: the head above stands in, and his «Отдел» says for whom, quietly by
 * the holder's name (the card's tail, as «без руководителя» is the director's). Empty with no tree.
 */
export function standInsOf<T extends LaneTask & { id: string }>(rows: readonly T[], me: Who, tree: HeadTree | null | undefined): ReadonlyMap<string, string> {
  const words = new Map<string, string>();
  if (!tree) return words;
  const people = tree.people ?? [];
  for (const task of rows) {
    if (!isNearestHead(task, me, tree)) continue;
    const away = awayHeadOf(task, tree.departments, people);
    if (away && away.id !== me.userId) words.set(task.id, standInWords(people.find((person) => person.id === away.id)?.full_name, away.away));
  }
  return words;
}

/**
 * The «Отдел» of a head who is away himself (D-236): who decides its work meanwhile — «Вы в отпуске —
 * решения по отделу сейчас принимает Марат» (the nearest head above at work) or «… принимает
 * директор». His department's work waits for that one, not for him; back at work — his again. Null —
 * the head is at work, or the tree is not read.
 */
export function awayNotice(me: Who, tree: HeadTree | null | undefined): string | null {
  if (!tree || me.role !== "manager") return null;
  const people = tree.people ?? [];
  const away = awayOf(people.find((person) => person.id === me.userId));
  const own = tree.departments.find((department) => department.head_id === me.userId);
  if (!away || !own) return null;
  const decider = deciderOf(own.id, tree.departments, people);
  const who = decider ? shortName(people.find((person) => person.id === decider)?.full_name) || "руководитель выше" : "директор";
  return `Вы ${AWAY_WORD[away]} — решения по отделу сейчас принимает ${who}`;
}

/**
 * One number for the head's «Дела» — the tab, the Пульс ball, the app icon (`/api/push/badge`):
 * their own orders waiting for their move, and the department's work waiting for them (`decisionsOf`).
 */
export function headWaitingCount(
  own: readonly Pick<TaskRow, "status" | "deadline">[],
  department: readonly AskingTask[],
  me: Who,
  reach: Reach,
  now: Date,
  tree?: HeadTree | null,
): number {
  return own.filter((task) => awaitsMyMove(task, now)).length + decisionsOf(department, me, reach, tree).length;
}

/**
 * One work, one card on a head's «Отдел» (D-223, D-234): a task and its subtask both in the list are the
 * same work — «Марат · делает Ерлан» already says who does it — so the subtask goes, all the way down a
 * chain; unless it calls the reader himself (`callsMe` — it has his reason: handed in to him, refused
 * to him, a question to him), when it stands as the card with his keys. Rows keep their order.
 */
export function oneCardPerWork<T extends { id: string; delegated_from?: string | null }>(rows: readonly T[], callsMe: (id: string) => boolean): T[] {
  const ids = new Set(rows.map((row) => row.id));
  const shown = rows.filter((row) => !row.delegated_from || !ids.has(row.delegated_from) || callsMe(row.id));
  return shown.length === rows.length ? (rows as T[]) : shown;
}

/** The director's status screen said for a department: «у отдела», not «у команды». */
export function headScreen(screen: StatusScreen): StatusScreen {
  const words = (text: string) => text.replace(/у команды/g, "у отдела");
  return { ...screen, eyebrow: words(screen.eyebrow), label: words(screen.label), detail: words(screen.detail) };
}

/**
 * The accept of a subtask that sends the task it came from up to the director (D-223): the database
 * does it on the same call when the one accepting holds that task and it is in work — so the tap says
 * so and the task shows «на проверке» at once. `parent` — the task as the phone has it; not known (not
 * in any list on the phone) — the tap says a plain «Принято», the server sends it up all the same.
 * The director accepting a subtask leaves the head's task alone.
 */
export function approveSendsUp(
  task: Pick<TaskRow, "delegated_from">,
  me: Who,
  parent: Pick<TaskRow, "id" | "assignee_id" | "status"> | null | undefined,
): boolean {
  if (me.role !== "manager" || task.delegated_from == null || !parent || parent.id !== task.delegated_from) return false;
  return parent.assignee_id === me.userId && parent.status === "accepted";
}

/** The receipt of that accept, with its «Отменить» (D-139). */
export const SENT_UP = "Принято · задача ушла директору";

/** How long the word that rides with «Делегировать» may be (`POST /api/tasks/[id]/delegate`). */
export const HAND_NOTE_MAX = 500;

/**
 * The first «Пару слов» of «Делегировать» (D-223): a task the director sent back for rework carries
 * his words down to whoever will redo it — the head may clear them; any other task starts empty.
 */
export function delegateNoteOf(task: { status: string }, reworkWords: string | null | undefined): string {
  if (task.status !== "rework") return "";
  return (reworkWords ?? "").trim().slice(0, HAND_NOTE_MAX);
}

/** The director's newest words with a return for rework in a thread (`meta.rework_comment`); null — none. */
export function lastReworkWords(messages: readonly { seq: number; content: string | null; meta: Json }[] | null | undefined): string | null {
  let best: { seq: number; text: string } | null = null;
  for (const message of messages ?? []) {
    const text = message.content?.trim();
    if (!text || metaOf(message.meta).rework_comment !== true) continue;
    if (!best || message.seq > best.seq) best = { seq: message.seq, text };
  }
  return best?.text ?? null;
}

/**
 * «Выдать снова» goes to the same person in one press (D-139) only while that person still works here
 * and — for a head — is still of his branch: the head's new task is his «Новая задача», and the server
 * refuses anybody else (`not_your_person`). Otherwise the choice opens first. `people` — the roster as
 * the phone knows it (null — not read: no objection from it); `onlyIds` — the head's branch, null for
 * the director.
 */
export function reissueNeedsChoice(
  task: { assignee_id: string | null; assignee?: { full_name: string } | null },
  people: readonly { id: string; is_active: boolean }[] | null,
  onlyIds: ReadonlySet<string> | null | undefined,
): boolean {
  if (!task.assignee_id || !task.assignee?.full_name) return true;
  const gone = people ? !people.some((person) => person.id === task.assignee_id && person.is_active) : false;
  return gone || Boolean(onlyIds && !onlyIds.has(task.assignee_id));
}

/** The key on a refusal suggesting somebody outside the head's branch: it opens the choice, so it names nobody (the computer's word too). */
export const HANDOFF_CHOICE = "Передать…";

/**
 * The colleague a refusal suggests, as a head may take him up (D-222, D-226): «Передать · Айгуль» is
 * one press only while Айгуль is of the head's branch — the server refuses anybody else
 * (`not_your_person`). Outside it: the key says «Передать…» and the words the choice among the head's
 * own people opens with are these. Null — one press is fine (the person is of the branch, or the
 * reader is the director — `people` null).
 */
export function outsideBranch(suggestion: { id: string; name: string }, people: ReadonlySet<string> | null | undefined): string | null {
  if (!people || people.has(suggestion.id)) return null;
  return `${shortName(suggestion.name) || "Этот человек"} — не из вашего отдела. Передать можно своим людям`;
}
