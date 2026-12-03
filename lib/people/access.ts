import type { Role } from "@/lib/routes";

/** Somebody on the roster, as far as the rules below care. */
export type Who = { id: string; role: Role };

/** People roles in the order the role picker shows them; the kiosk is not a person. */
export const PERSON_ROLES = ["employee", "manager", "secretary", "shopkeeper", "director"] as const satisfies readonly Role[];

/**
 * The roles an editor may hand out (D-104). The director — any; the secretary — anything
 * but director, so nobody climbs by her hand. A kiosk login is created as a kiosk and
 * stays one: a person never becomes the wall and the wall never becomes a person.
 * «Руководитель» is never handed out here (R13, D-229): the role follows heading a department,
 * set in «Структура»; a person who is one keeps it in the list, so the card can show it and
 * the editor can take it off. `target` is the person's current role, `null` while the person is
 * being created.
 */
export function assignableRoles(editor: Role, target: Role | null): Role[] {
  if (target === "tv") return ["tv"];
  const people: Role[] = (
    editor === "director" ? [...PERSON_ROLES] : editor === "secretary" ? PERSON_ROLES.filter((r) => r !== "director") : []
  ).filter((role) => role !== "manager" || target === "manager");
  return target === null && people.length > 0 ? [...people, "tv"] : people;
}

/** Whether the picker should show «Руководитель» as a word it does not offer (R13): an editor who hands out roles, a role not his to pick. */
export function managerByStructure(editor: Role, roles: readonly Role[]): boolean {
  return (editor === "director" || editor === "secretary") && roles.length > 1 && !roles.includes("manager");
}

/** Whether the editor may change this person's card at all (name, position, aliases, status). */
export function canEditPerson(editor: Who, target: Who): boolean {
  if (editor.role === "director") return true;
  if (editor.role === "secretary") return target.role !== "director";
  return editor.id === target.id;
}

/**
 * Role, manager and «работает в компании»: never on one's own card — a director who
 * demotes themself or a secretary who switches herself off locks the door from inside.
 */
export function canChangeAccess(editor: Who, target: Who): boolean {
  if (editor.id === target.id) return false;
  if (editor.role !== "director" && editor.role !== "secretary") return false;
  return canEditPerson(editor, target);
}

/**
 * Who may delete a card at all (the owner, 2026-11-04, narrowing D-104 §7): by the rule of
 * editing it, and never oneself or a director. That a card has no history is decided apart
 * (lib/people/history.ts): only a duplicate or a typo goes, everything else is a firing.
 */
export function canDeletePerson(editor: Who, target: Who): boolean {
  return target.role !== "director" && canChangeAccess(editor, target);
}

/** What a head may change on a card of his own people (D-229): the work of a team, never the access. */
export type HeadField = "position" | "phone" | "photo" | "availability" | "department";

export const HEAD_FIELDS: readonly HeadField[] = ["position", "phone", "photo", "availability", "department"];

const NO_FIELDS: readonly HeadField[] = [];

/**
 * The fields a head may change on this card (D-229): a working person of his branch (`branch` —
 * `useMyBranch`) — the position, the phone, the photo, vacation and sick leave, the department
 * inside his tree. The name, the role, the spoken forms, the login stay the director's and the
 * secretary's; his own card is the profile's, as anybody's; who left is history. The same rule
 * stands in SQL (`profiles_guard`, `profiles_update_manager`).
 */
export function headEditable(editor: Who, target: Who & { is_active?: boolean }, branch: ReadonlySet<string>): readonly HeadField[] {
  if (editor.role !== "manager" || editor.id === target.id) return NO_FIELDS;
  if (target.is_active === false || target.role === "director" || target.role === "tv") return NO_FIELDS;
  return branch.has(target.id) ? HEAD_FIELDS : NO_FIELDS;
}

/** A head may change this card at all (some of its fields — `headEditable`). */
export function canHeadEdit(editor: Who, target: Who & { is_active?: boolean }, branch: ReadonlySet<string>): boolean {
  return headEditable(editor, target, branch).length > 0;
}

/**
 * Whether this viewer's screen may ask about a person's way in at all — the routes answer only
 * them (live pass 2026-12-01: a head's cards asked on every mount and got 403): the login itself
 * (`/api/people/[id]/login`) — the director and the secretary; the last code
 * (`/api/people/[id]/login-code`) — they, and anybody about themselves (a code for one's own
 * other device). Who of them may then act is the route's own rule: `canResetLogin` for the login,
 * `canIssueCode` for the code.
 */
export function mayAskLogin(viewer: { userId: string; role: string } | null | undefined, targetId: string, what: "login" | "code"): boolean {
  if (!viewer) return false;
  if (viewer.role === "director" || viewer.role === "secretary") return true;
  return what === "code" && viewer.userId === targetId;
}

/**
 * Login (password and email): the director — anyone but another director; the secretary —
 * anyone but a director. Taking over a director's login is the one escalation that matters.
 */
export function canResetLogin(editor: Who, target: Who): boolean {
  if (editor.role === "director") return target.role !== "director" || target.id === editor.id;
  if (editor.role === "secretary") return target.role !== "director";
  return false;
}

/**
 * A one-time sign-in code (D-135): anybody to themselves («Войти на другом устройстве»); the
 * director to any person, another director too: his card offers the code alone (the password, the
 * email and the sessions stay `canResetLogin`'s), though a code is a whole way in — directors trust
 * each other with it, and the card says who issued the last one; the secretary to anyone but a director, so nobody walks
 * into a director's account by her hand. The route checks the company apart.
 */
export function canIssueCode(editor: Who, target: Who): boolean {
  if (editor.id === target.id) return true;
  if (editor.role === "director") return true;
  if (editor.role === "secretary") return target.role !== "director";
  return false;
}
