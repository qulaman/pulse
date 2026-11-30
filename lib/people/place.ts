import { bossOf, departmentOf, departmentPath, headedBy, type Department, type OrgPerson } from "./org";

/**
 * Where a person stands in the structure (A-10, D-221), for the phone's card, the rows of «Команда»
 * and one's own profile: the department they head or belong to, and whom they answer to — the head
 * of the department or the nearest head above (`bossOf`), else the director. Pure.
 */
export type Place = {
  /** «Продажи › Опт» — the department the person heads; null — they head none. */
  heads: string | null;
  /** The department the person belongs to, when they head none; null — no department. */
  department: string | null;
  /** The full name of whom they answer to; null — the director. */
  boss: string | null;
};

/**
 * Null — nothing to say, and the screen says nothing: a company without departments (it works as
 * it did before them), the director and the wall (they stand in no department), who left.
 */
export function placeOf<P extends OrgPerson>(person: P, people: readonly P[], departments: readonly Department[]): Place | null {
  if (departments.length === 0 || !person.is_active || person.role === "director" || person.role === "tv") return null;
  const led = headedBy(person.id, departments);
  const own = led ? null : departmentOf(person, departments);
  const boss = bossOf(person, people, departments);
  return { heads: led ? departmentPath(led, departments) : null, department: own ? departmentPath(own, departments) : null, boss: boss?.full_name ?? null };
}

/**
 * The place in two parts — where, and whom to: «Продажи › Опт» · «подчиняется: Марат А.»,
 * «Ведёт «Склад»» · «подчиняется: директору», «Без отдела» · «подчиняется: директору». The same words
 * as the card's editor («Подчиняется: …», `PersonForm`); `nameOf` shortens the name (`shortName`).
 */
export function placeWords(place: Place, nameOf: (fullName: string) => string = (fullName) => fullName): { where: string; boss: string } {
  const where = place.heads ? `Ведёт «${place.heads}»` : (place.department ?? "Без отдела");
  return { where, boss: `подчиняется: ${place.boss ? nameOf(place.boss) : "директору"}` };
}

/** Every person's place at once — a list of a hundred people reads the structure once, not per row. */
export function placesOf<P extends OrgPerson>(people: readonly P[], departments: readonly Department[] | undefined): ReadonlyMap<string, Place> {
  const places = new Map<string, Place>();
  if (!departments || departments.length === 0) return places;
  for (const person of people) {
    const place = placeOf(person, people, departments);
    if (place) places.set(person.id, place);
  }
  return places;
}
