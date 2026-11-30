"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useLayoutEffect, useState } from "react";

import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/reports.css";

import { DeskAddress } from "@/components/desk/DeskAddress";
import { DeskScope } from "@/components/desk/DeskScope";
import { BulkPeople } from "@/components/desk/team/BulkPeople";
import { PlaceLine } from "@/components/people/PlaceLine";
import { TeamList } from "@/components/people/TeamList";
import { TeamRoster } from "@/components/people/TeamRoster";
import { ProfileCard } from "@/components/profile/ProfileCard";
import { Chip } from "@/components/ui/Chip";
import type { Load } from "@/lib/people/loads";
import { initialsOf } from "@/lib/people/names";
import { departmentKeys } from "@/lib/people/org-queries";
import { placeOf } from "@/lib/people/place";
import { peopleKeys, ROLE_LABEL, type Person } from "@/lib/people/queries";
import type { Me } from "@/lib/tasks/queries";

import { CASES, companyOf, type StructureCase } from "../structure/fixtures";

export type PeopleView = "team" | "roster" | "card" | "profile" | "bulk";

const VIEWS: { key: PeopleView; label: string }[] = [
  { key: "team", label: "Команда" },
  { key: "roster", label: "Секретарь" },
  { key: "card", label: "Карточка" },
  { key: "profile", label: "Профиль" },
  { key: "bulk", label: "Списком (компьютер)" },
];

/**
 * Loads made from the people's ids, the same every time: some all the director's, some a
 * department's work only — late there, yet not red for him (R17).
 */
function loadsOf(people: readonly Person[]): Record<string, Load> {
  const loads: Record<string, Load> = {};
  people.forEach((person, i) => {
    if (person.role === "director") return;
    const kind = i % 5;
    if (kind === 0) loads[person.id] = { active: 2, overdue: 1, review: 0, nearest: null, waiting: 0, own: { active: 2, overdue: 1, review: 0, waiting: 0, nearest: null } };
    if (kind === 1) loads[person.id] = { active: 3, overdue: 1, review: 1, nearest: null, waiting: 0, own: { active: 0, overdue: 0, review: 0, waiting: 0, nearest: null } };
    if (kind === 2) loads[person.id] = { active: 1, overdue: 0, review: 0, nearest: null, waiting: 1, own: { active: 1, overdue: 0, review: 0, waiting: 1, nearest: null } };
  });
  return loads;
}

/** The phone's people on a made-up company (A-10): nothing is read or written but the cache below. */
export function PeopleSandbox({ which, view, personId }: { which: StructureCase; view: PeopleView; personId: string | null }) {
  const queryClient = useQueryClient();
  const [company] = useState(() => {
    const made = companyOf(which);
    // the profile reads the shared cache; a smoke answers its reads again from the same company
    queryClient.setQueryData(peopleKeys.all, made.people);
    queryClient.setQueryData(departmentKeys.all, made.departments);
    return made;
  });
  const { people, departments } = company;
  const departmentsRead = { data: departments, isLoading: false, isLoadingError: false };
  const person = people.find((p) => p.id === personId) ?? people.find((p) => p.role === "manager") ?? people[1] ?? people[0];

  const href = (patch: Record<string, string>) => {
    const params = new URLSearchParams({ view, case: which, ...(personId ? { id: personId } : {}), ...patch });
    return `/dev/people?${params.toString()}`;
  };

  if (view === "bulk") return <BulkDesk people={people} />;

  return (
    <main className="mx-auto w-full max-w-lg px-4 pb-24 pt-4">
      <nav className="mb-3 flex flex-wrap gap-1.5 text-[12px]">
        {VIEWS.map((v) => (
          <Link key={v.key} href={href({ view: v.key })} className={`rounded-full px-2.5 py-1 ${v.key === view ? "bg-accent/20 text-accent" : "bg-surface-2 text-muted"}`}>
            {v.label}
          </Link>
        ))}
        <span className="mx-1 text-muted">·</span>
        {CASES.map((c) => (
          <Link key={c.key} href={href({ case: c.key })} className={`rounded-full px-2.5 py-1 ${c.key === which ? "bg-accent/20 text-accent" : "bg-surface-2 text-muted"}`}>
            {c.label}
          </Link>
        ))}
      </nav>

      {view === "team" ? <TeamList people={people} loads={loadsOf(people)} pointsOn={false} departments={departmentsRead} /> : null}
      {view === "roster" ? <TeamRoster people={people} me={{ id: "p-15", role: "secretary" }} departments={departmentsRead} /> : null}
      {view === "card" && person ? <CardHead person={person} people={people} departments={departments} /> : null}
      {view === "profile" && person ? <Profile person={person} /> : null}
    </main>
  );
}

/** The head of the director's card of a person (`PersonCard`): the circle, the chips, the place. */
function CardHead({ person, people, departments }: { person: Person; people: Person[]; departments: ReturnType<typeof companyOf>["departments"] }) {
  const place = placeOf(person, people, departments);
  return (
    <section className="card p-4" data-testid="sandbox-card">
      <p className="mb-3 text-[17px] font-semibold leading-[22px]">{person.full_name}</p>
      <div className="flex items-center gap-3">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-[22px] font-semibold text-bg" style={{ background: "linear-gradient(135deg, var(--accent), #1FA88F)" }}>
          {initialsOf(person.full_name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-1.5">
            <Chip tone="neutral" interactive={false}>
              {ROLE_LABEL[person.role]}
            </Chip>
          </div>
          {place ? <PlaceLine place={place} className="mt-1.5 block text-[13px] leading-[18px] text-muted" /> : null}
        </div>
      </div>
    </section>
  );
}

/** «Добавить списком» of the desk (`BulkPeople`) in the desk's look, the departments from the cache. */
function BulkDesk({ people }: { people: Person[] }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.surface = "desk";
    root.dataset.journal = "";
    root.dataset.graphite = "";
    root.dataset.deskTheme = "dark";
    return () => {
      delete root.dataset.surface;
      delete root.dataset.journal;
      delete root.dataset.graphite;
      delete root.dataset.deskTheme;
    };
  }, []);
  const director = people.find((p) => p.role === "director");
  const [me] = useState<Me>(() => ({ userId: director?.id ?? "p-boss", companyId: "dev-company", role: "director", isActive: true, fullName: director?.full_name ?? "Директор" }));
  return (
    <div className="min-h-dvh py-6" style={{ background: "var(--page)", color: "var(--text)", paddingLeft: 277, paddingRight: 28 }}>
      <DeskAddress>
        <DeskScope me={me} role="director" pointsEnabled={false}>
          <BulkPeople editor="director" people={people} onBusy={() => undefined} />
        </DeskScope>
      </DeskAddress>
    </div>
  );
}

/** One's own profile card, its numbers put in the cache up front. */
function Profile({ person }: { person: Person }) {
  const queryClient = useQueryClient();
  useState(() =>
    queryClient.setQueryData(["profile-stats", person.id], {
      done30: 4,
      onTimePct: 75,
      open: 2,
      position: person.position,
      availability: person.availability,
      since: "2026-09-01T04:00:00Z",
      strip: [0, 1, 0, 2, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1],
    }),
  );
  return <ProfileCard userId={person.id} fullName={person.full_name} role={person.role} />;
}
