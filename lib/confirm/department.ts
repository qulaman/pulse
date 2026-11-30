import type { AddressedDepartment } from "@/lib/ai/departments";
import type { AssigneeMatch } from "@/lib/matchName";
import { shortName } from "@/lib/people/names";
import { AWAY_WORD, standInWords } from "@/lib/tasks/issued";

/**
 * What a confirm card says when the words named a department, not a person (D-225) — the same
 * words on the phone and on the desk. The task goes to the head; the card names the person and,
 * quietly beside them, why it is that person: «руководитель · Продажи». A head away (D-236): the
 * nearest head above at work takes it — «за Ерлана: в отпуске» beside his name — or, with nobody
 * above, the card says the head is away and asks for a person.
 */

type Match = AssigneeMatch | null | undefined;

/**
 * The department the card stands on, while its head is the person on the card — nothing once somebody
 * else was put there. The department says which (`chosen`): one person may head two of the departments
 * said (a head standing in for an away head below him, D-236). A route without one (older parses) is
 * read by the person, and only while he heads one of them alone.
 */
export function routedDepartment(match: Match, chosenId: string | null): AddressedDepartment | null {
  if (!match?.department || !chosenId) return null;
  const { options, chosen } = match.department;
  if (chosen) {
    const department = options.find((d) => d.id === chosen);
    return department && department.head_id === chosenId ? department : null;
  }
  const headed = options.filter((d) => d.head_id === chosenId);
  return headed.length === 1 ? headed[0]! : null;
}

/** «руководитель · Продажи» beside the name — «за Ерлана: в отпуске» when he stands in for an away head — or null. */
export function headLabel(match: Match, chosenId: string | null): string | null {
  const department = routedDepartment(match, chosenId);
  if (!department) return null;
  return department.away ? standInWords(department.away.full_name, department.away.availability) : `руководитель · ${department.name}`;
}

/** «руководитель Ерлан в отпуске» — the one department's head is away and nobody above stands in; null otherwise. */
function awayHead(department: { head_id: string | null; away?: { full_name: string; availability: "vacation" | "sick" } }): string | null {
  if (department.head_id || !department.away) return null;
  return `руководитель ${shortName(department.away.full_name) || "отдела"} ${AWAY_WORD[department.away.availability]}`;
}

/** Why the card asks for a person although a department was named, or null — then it asks as for any name. */
export function departmentQuestion(match: Match): string | null {
  const route = match?.department;
  if (!route || match.status === "matched" || route.options.length === 0) return null;
  if (route.options.length === 1) {
    if (route.options[0].head_id) return null;
    const away = awayHead(route.options[0]);
    if (away) return `«${route.options[0].name}»: ${away} — выберите человека`;
    return `В отделе «${route.options[0].name}» нет руководителя — выберите человека`;
  }
  // several departments and none with a head: nothing to choose between, the card asks for a person
  return departmentChoices(match).length > 0 ? "Не понял, какому отделу" : null;
}

/** The desk's short status line for the same question: «в отделе «Склад» нет руководителя», «какому отделу?». */
export function departmentStatus(match: Match): string | null {
  const route = match?.department;
  if (!route || match.status === "matched" || route.options.length === 0) return null;
  if (route.options.length === 1) {
    if (route.options[0].head_id) return null;
    return awayHead(route.options[0]) ?? `в отделе «${route.options[0].name}» нет руководителя`;
  }
  return departmentChoices(match).length > 0 ? "какому отделу?" : null;
}

/** A department the card offers: the department itself (its id, its name on the chip) and the head who gets the task. */
export type DepartmentChoice = { department_id: string; user_id: string; full_name: string; label: string };

/**
 * The departments the words fit alike, each a chip of its own by its name, with the head to put on the
 * card — two departments may share that head (D-236), the chip is the department; a department with no
 * head cannot be given it.
 */
export function departmentChoices(match: Match): DepartmentChoice[] {
  const route = match?.department;
  if (!match || !route || route.options.length < 2) return [];
  return route.options.flatMap((d) => {
    const head = match.candidates.find((c) => c.user_id === d.head_id);
    return head ? [{ department_id: d.id, user_id: head.user_id, full_name: head.full_name, label: d.name }] : [];
  });
}

/**
 * The shortlist under an ambiguous card, in order — the computer's buttons and its keys 1–4 read the
 * same list: a department each when the words fit several (`departmentChoices`; `label` — its name),
 * else the matcher's people (`label` null — the card names the person).
 */
export type Shortlisted = { key: string; user_id: string; full_name: string; department_id: string | null; label: string | null };

export function shortlistOf(match: Match): Shortlisted[] {
  const departments = departmentChoices(match);
  if (departments.length > 0) return departments.map((pick) => ({ key: pick.department_id, user_id: pick.user_id, full_name: pick.full_name, department_id: pick.department_id, label: pick.label }));
  return (match?.candidates ?? []).map((candidate) => ({ key: candidate.user_id, user_id: candidate.user_id, full_name: candidate.full_name, department_id: null, label: null }));
}

/**
 * The match once the director has put a person on the card by hand. How the words reached a
 * department stays with it: the label beside the name still shows when it is that department's head.
 * `department_id` — the department chip tapped (`departmentChoices`): the card stands on it; a person
 * picked otherwise leaves the card on no department in particular.
 */
export function pickedMatch(before: Match, person: { user_id: string; full_name: string; department_id?: string | null }): AssigneeMatch {
  return {
    status: "matched",
    user_id: person.user_id,
    candidates: [{ user_id: person.user_id, full_name: person.full_name, score: 1 }],
    flag: "ok",
    ...(before?.department ? { department: { ...before.department, chosen: person.department_id ?? null } } : {}),
  };
}
