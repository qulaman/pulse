import type { Database } from "@/lib/supabase/types";

/**
 * The label of a person's key on the people keyboard: the first name, and with namesakes the first name and the
 * surname's initial («Ерлан Б.», «Ерлан Д.»). The order of people does not change — the keyboard is
 * remembered by the fingers, so a lit key does not move to the top.
 */
export function keyLabels(people: { id: string; full_name: string }[]): Map<string, string> {
  const parts = people.map((p) => {
    const [first = "", ...rest] = p.full_name.trim().split(/\s+/);
    return { id: p.id, first: first || p.full_name, surname: rest[0] ?? "" };
  });
  const seen = new Map<string, number>();
  for (const p of parts) seen.set(p.first, (seen.get(p.first) ?? 0) + 1);
  return new Map(
    parts.map((p) => [
      p.id,
      (seen.get(p.first) ?? 0) > 1 && p.surname ? `${p.first} ${p.surname[0]}.` : p.first,
    ]),
  );
}

/* ---- roles: pure, so the console (/ops) takes them without the browser's Supabase client ---- */

type Role = Database["public"]["Enums"]["user_role"];

/** A role in a word. */
export const ROLE_LABEL: Record<Role, string> = {
  director: "Директор",
  manager: "Руководитель",
  employee: "Сотрудник",
  shopkeeper: "Завхоз магазина",
  secretary: "Секретарь",
  tv: "ТВ-экран",
};

/** Roles in the order of the role picker (TeamRoster), the wall last. */
export const ROLE_ORDER: Record<Role, number> = { director: 0, manager: 1, secretary: 2, shopkeeper: 3, employee: 4, tv: 9 };

/** The position when it says more than the role («Снабженец» beside «Сотрудник»); null when it repeats the role or is empty. */
export function positionBeyondRole(person: { role: Role; position: string | null }): string | null {
  return person.position && person.position.toLowerCase() !== ROLE_LABEL[person.role].toLowerCase() ? person.position : null;
}

/** «Сотрудник · Снабженец» — the role, and the position when it says more than the role. */
export function roleLine(person: { role: Role; position: string | null }): string {
  return [ROLE_LABEL[person.role], positionBeyondRole(person)].filter(Boolean).join(" · ");
}
