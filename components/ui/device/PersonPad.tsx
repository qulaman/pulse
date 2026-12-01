"use client";

import { useMemo, useState } from "react";

import { PeoplePicker } from "@/components/people/PeoplePicker";
import { keyLabels } from "@/lib/people/labels";
import { initialsOf } from "@/lib/people/names";
import type { Person } from "@/lib/people/queries";
import { absenceOf, type Absence } from "@/lib/people/team";

import { Avatar, Key, PersonName, padClass, personKeyClass } from "./Device";

/**
 * The people keypad of the remote: one key per person. A press — the caller decides what that person means (on the
 * wall for ten minutes). One press, no confirmation sheet (principle 1: value = actions removed). The active person's
 * key is lit, like the scene on the wall; what a second press does is the caller's.
 *
 * A small team is all here, four across, in the order it came (the thumb learns where Marat is), the people who are
 * away last and dimmed. A team larger than two rows shows the people who are here — as many as fit two rows — and
 * «Вся команда · N» as the last key: it opens the app's one people picker (D-108), with its search. Whoever is on
 * the wall always has a key, so the lit one is never out of sight.
 *
 * The caller hands in the people it means (the remote — the team, `teamOf`): the pad draws whoever it is given.
 */

/** Two rows of four: past this the pad stops being a glance. */
const PAD_KEYS = 8;

const AWAY: Record<Absence, string> = { vacation: "в отпуске", sick: "на больничном", out: "не на месте" };

export function PersonPad({
  people,
  activeId,
  onPick,
  groupLabel,
  ariaFor,
  now,
}: {
  people: Person[];
  /** Whose key is lit right now. */
  activeId: string | null;
  onPick: (person: Person) => void;
  /** Accessible name of the keypad and the picker's title: what picking a person does («Кого показать»). */
  groupLabel: string;
  /** Accessible name of one key, lit or not. */
  ariaFor: (person: Person, active: boolean) => string;
  /** The remote's clock: who is away is told by it. */
  now: Date;
}) {
  const [picking, setPicking] = useState(false);
  const labels = useMemo(() => keyLabels(people), [people]);
  const ids = useMemo(() => new Set(people.map((person) => person.id)), [people]);
  // the people who are here first, the absent after them — each group in the order it came
  const at = now.getTime();
  const ordered = useMemo(
    () => [...people.filter((person) => absenceOf(person, at) === null), ...people.filter((person) => absenceOf(person, at) !== null)],
    [people, at],
  );
  const many = ordered.length > PAD_KEYS;
  const keys = useMemo(() => {
    if (!many) return ordered;
    const shown = ordered.slice(0, PAD_KEYS - 1);
    const active = activeId ? ordered.find((person) => person.id === activeId) : undefined;
    // the one on the wall takes the last place of the row when they are not among the first
    return active && !shown.includes(active) ? [...shown.slice(0, PAD_KEYS - 2), active] : shown;
  }, [ordered, many, activeId]);

  if (people.length === 0) return <p className="py-3 text-center text-[14px] leading-[18px] text-muted">В команде пока никого</p>;

  return (
    <>
      <div className={padClass} role="group" aria-label={groupLabel} data-testid="remote-people">
        {keys.map((person) => {
          const active = person.id === activeId;
          const away = absenceOf(person, at);
          return (
            <Key
              key={person.id}
              on={active}
              className={personKeyClass}
              aria-label={ariaFor(person, active)}
              title={[person.position, away ? AWAY[away] : null].filter(Boolean).join(" · ") || undefined}
              style={away && !active ? { opacity: 0.5 } : undefined}
              data-testid="remote-person"
              onClick={() => onPick(person)}
            >
              <Avatar initials={initialsOf(person.full_name)} />
              <PersonName>{labels.get(person.id) ?? person.full_name}</PersonName>
            </Key>
          );
        })}
        {many ? (
          <Key className={personKeyClass} data-testid="remote-people-all" onClick={() => setPicking(true)}>
            <Avatar initials={String(people.length)} />
            <PersonName>Вся команда</PersonName>
          </Key>
        ) : null}
      </div>
      {many ? (
        <PeoplePicker
          open={picking}
          onClose={() => setPicking(false)}
          title={groupLabel}
          onlyIds={ids}
          currentId={activeId}
          onPick={(picked) => {
            const person = people.find((p) => p.id === picked.id);
            if (person) onPick(person);
          }}
        />
      ) : null}
    </>
  );
}
