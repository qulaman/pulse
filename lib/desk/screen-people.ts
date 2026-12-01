import { crewLanes } from "@/lib/desk/crew-lanes";
import { departmentPath, type Department } from "@/lib/people/org";
import { absenceOf, teamOf, type PresencePerson } from "@/lib/people/team";
import { tvTime } from "@/lib/tv/clock";

/**
 * «Кого показать» of the desk's remote for a team of fifty (D-194, D-239): the team only (`teamOf`),
 * those who are here first and the absent after them with the reason in their row — vacation, sick
 * leave, «не на месте до 14:00» (`absenceOf`) — and, in a company with departments, a group per
 * department in the order of «Структура» (`crewLanes`: the head first, the groups under their
 * department, the people of no department last). The search narrows by name, position and the
 * department's name; a group nobody of it matches is not drawn. Pure: the screen only draws this.
 */

type PickPerson = PresencePerson & { id: string; full_name: string; position: string | null; department_id: string | null; role: string };

export type PickRow<P> = { id: string; name: string; person: P; away: string | null };

/** A group of the list; `title` null — the company has no departments, one flat list. */
export type PickGroup<P> = { key: string; title: string | null; rows: PickRow<P>[] };

const lower = (text: string) => text.toLowerCase().replace(/ё/g, "е");

/** Why the person is not here, in the row's words; null — here. */
export function awayWords(person: PresencePerson, now: number): string | null {
  const absence = absenceOf(person, now);
  if (absence === "vacation") return "в отпуске";
  if (absence === "sick") return "на больничном";
  if (absence === "out") return person.away_until ? `не на месте до ${tvTime(new Date(person.away_until))}` : "не на месте";
  return null;
}

/** Here first; inside each part the order it came in (the head first, then by name). */
const hereFirst = <P>(a: PickRow<P>, b: PickRow<P>) => Number(a.away !== null) - Number(b.away !== null);
const byName = <P>(a: PickRow<P>, b: PickRow<P>) => a.name.localeCompare(b.name, "ru");

export function pickGroups<P extends PickPerson>(people: readonly P[], departments: readonly Department[] | null | undefined, query: string, now: number): PickGroup<P>[] {
  const known = departments ?? [];
  const placeName = new Map(known.map((department) => [department.id, departmentPath(department, known)]));
  const needle = lower(query.trim());
  const rows: PickRow<P>[] = teamOf(people)
    .filter((person) => !needle || lower(`${person.full_name} ${person.position ?? ""} ${(person.department_id && placeName.get(person.department_id)) || ""}`).includes(needle))
    .map((person) => ({ id: person.id, name: person.full_name, person, away: awayWords(person, now) }));
  const order = (a: PickRow<P>, b: PickRow<P>) => hereFirst(a, b) || byName(a, b);
  const lanes = crewLanes(rows, people, departments, { order });
  if (!lanes) return rows.length > 0 ? [{ key: "all", title: null, rows: [...rows].sort(order) }] : [];
  return lanes
    .filter((lane) => lane.rows.length > 0)
    // the whole way, «Продажи › Опт»: in one list a group's own name alone would not say where it stands
    .map((lane) => ({ key: lane.key, title: lane.path, rows: [...lane.rows].sort(hereFirst) }));
}
