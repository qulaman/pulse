import type { AddressedDepartment } from "@/lib/ai/departments";
import type { AssigneeMatch } from "@/lib/matchName";

/**
 * What a confirm card says when the words named a department, not a person (D-225) — the same
 * words on the phone and on the desk. The task goes to the head; the card names the person and,
 * quietly beside them, why it is that person: «руководитель · Продажи».
 */

type Match = AssigneeMatch | null | undefined;

/** The department whose head is the person on the card now — nothing once somebody else was put there. */
export function routedDepartment(match: Match, chosenId: string | null): AddressedDepartment | null {
  if (!match?.department || !chosenId) return null;
  return match.department.options.find((d) => d.head_id === chosenId) ?? null;
}

/** «руководитель · Продажи» beside the name, or null. */
export function headLabel(match: Match, chosenId: string | null): string | null {
  const department = routedDepartment(match, chosenId);
  return department ? `руководитель · ${department.name}` : null;
}

/** Why the card asks for a person although a department was named, or null — then it asks as for any name. */
export function departmentQuestion(match: Match): string | null {
  const route = match?.department;
  if (!route || match.status === "matched" || route.options.length === 0) return null;
  if (route.options.length === 1) {
    return route.options[0].head_id ? null : `В отделе «${route.options[0].name}» нет руководителя — выберите человека`;
  }
  // several departments and none with a head: nothing to choose between, the card asks for a person
  return departmentChoices(match).length > 0 ? "Не понял, какому отделу" : null;
}

/** The desk's short status line for the same question: «в отделе «Склад» нет руководителя», «какому отделу?». */
export function departmentStatus(match: Match): string | null {
  const route = match?.department;
  if (!route || match.status === "matched" || route.options.length === 0) return null;
  if (route.options.length === 1) return route.options[0].head_id ? null : `в отделе «${route.options[0].name}» нет руководителя`;
  return departmentChoices(match).length > 0 ? "какому отделу?" : null;
}

/** The departments the words fit alike, each as its head to put on the card; a department with no head cannot be given it. */
export function departmentChoices(match: Match): { user_id: string; full_name: string; label: string }[] {
  const route = match?.department;
  if (!match || !route || route.options.length < 2) return [];
  return route.options.flatMap((d) => {
    const head = match.candidates.find((c) => c.user_id === d.head_id);
    return head ? [{ user_id: head.user_id, full_name: head.full_name, label: d.name }] : [];
  });
}

/**
 * The match once the director has put a person on the card by hand. How the words reached a
 * department stays with it: the label beside the name still shows when it is that department's head.
 */
export function pickedMatch(before: Match, person: { user_id: string; full_name: string }): AssigneeMatch {
  return {
    status: "matched",
    user_id: person.user_id,
    candidates: [{ user_id: person.user_id, full_name: person.full_name, score: 1 }],
    flag: "ok",
    ...(before?.department ? { department: before.department } : {}),
  };
}
