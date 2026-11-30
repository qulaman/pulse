"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useMemo, type ReactNode } from "react";

import { springs } from "@/lib/design/tokens";
import { initialsOf, shortName } from "@/lib/people/names";
import { branchSize, nodeSize, orgTree, type Department, type OrgNode } from "@/lib/people/org";
import { ROLE_LABEL, type Person } from "@/lib/people/queries";
import { pluralRu } from "@/lib/tasks/status-text";

export type RosterView = "list" | "structure";

/** The departments as a screen hands them down: the list once it has come, and how its read stands. */
export type DepartmentsRead = { data: Department[] | undefined; isLoading: boolean; isLoadingError: boolean };

const VIEWS: { key: RosterView; label: string }[] = [
  { key: "list", label: "Список" },
  { key: "structure", label: "Структура" },
];

/** «Список · Структура» over the roster: two segments, the thumb is a thing (D-166). */
export function RosterViewSwitch({ value, onChange }: { value: RosterView; onChange: (view: RosterView) => void }) {
  return (
    <div role="radiogroup" aria-label="Вид" className="seg flex gap-1 rounded-[14px] p-1" data-testid="roster-view">
      {VIEWS.map(({ key, label }) => {
        const active = key === value;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(key)}
            className={`relative min-h-[40px] flex-1 rounded-[10px] px-1 font-display text-[13px] font-semibold leading-4 tracking-[-0.01em] transition-colors duration-[120ms] ${
              active ? "text-text" : "text-muted active:text-text"
            }`}
            data-testid={`roster-view-${key}`}
          >
            {active ? <motion.span layoutId="roster-view-thumb" transition={springs.object} className="seg-thumb absolute inset-0 rounded-[10px]" /> : null}
            <span className="relative z-[1]">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

const people = (n: number) => `${n} ${pluralRu(n, ["человек", "человека", "человек"])}`;

/** A row of the structure: a link to the card, or plain when the viewer has no card to open there. */
function Row({ href, children }: { href: string | null; children: ReactNode }) {
  const base = "flex min-h-[48px] items-center gap-3 rounded-[12px] px-2 py-1.5";
  return href ? (
    <Link href={href} className={`${base} transition-transform duration-[120ms] active:scale-[0.99] active:bg-surface-2`} data-testid="structure-person">
      {children}
    </Link>
  ) : (
    <div className={base} data-testid="structure-person">
      {children}
    </div>
  );
}

function Circle({ person, big }: { person: Person; big: boolean }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold text-bg ${big ? "h-10 w-10 text-[14px]" : "h-9 w-9 text-[13px]"}`}
      style={{ background: "linear-gradient(135deg, var(--accent), #1FA88F)" }}
    >
      {initialsOf(person.full_name)}
    </span>
  );
}

/** One person of the structure: the circle, the name, what they do; a tap opens their card. */
function PersonLine({ person, href, head = false }: { person: Person; href: string | null; head?: boolean }) {
  const what = head ? "руководитель" : person.position && person.position.toLowerCase() !== ROLE_LABEL[person.role].toLowerCase() ? person.position : ROLE_LABEL[person.role];
  return (
    <li>
      <Row href={href}>
        <Circle person={person} big={head} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[16px] leading-[22px] ${head ? "font-semibold" : ""}`}>{shortName(person.full_name)}</span>
          <span className="block truncate text-[13px] leading-4 text-muted">{what}</span>
        </span>
      </Row>
    </li>
  );
}

/** A department: its name and size, the head (or «Без руководителя»), its people, the departments inside — indented. */
function DepartmentBlock({ node, hrefOf, depth }: { node: OrgNode<Person>; hrefOf: (person: Person) => string | null; depth: number }) {
  const own = nodeSize(node);
  const all = branchSize(node);
  return (
    <section className={depth === 0 ? "card px-2 py-3" : "ml-2 border-l border-border pl-3 pt-2"} aria-label={`Отдел ${node.department.name}`} data-testid="structure-department">
      <h3 className="flex items-baseline gap-2 px-2">
        <span className={`min-w-0 truncate font-semibold ${depth === 0 ? "text-[17px] leading-[22px]" : "text-[15px] leading-5"}`}>{node.department.name}</span>
        <span className="nums shrink-0 text-[13px] leading-4 text-muted">
          {people(own)}
          {node.children.length > 0 ? ` · всего ${all}` : ""}
        </span>
      </h3>
      <ul className="mt-1">
        {node.head ? (
          <PersonLine person={node.head} href={hrefOf(node.head)} head />
        ) : (
          <li className="flex min-h-[40px] items-center px-2 text-[14px] font-medium leading-[18px] text-warn" data-testid="structure-vacant">
            Без руководителя
          </li>
        )}
      </ul>
      {node.members.length > 0 ? (
        <ul className="ml-3">
          {node.members.map((person) => (
            <PersonLine key={person.id} person={person} href={hrefOf(person)} />
          ))}
        </ul>
      ) : null}
      {node.children.map((child) => (
        <DepartmentBlock key={child.department.id} node={child} hrefOf={hrefOf} depth={depth + 1} />
      ))}
    </section>
  );
}

/**
 * «Структура» of the roster on the phone (D-221), read only: department after department — the
 * head, then their people, the departments inside indented under them — and «Без отдела» last. A
 * tap opens the person's card; departments are made and changed on the computer, the card's
 * «Отдел» is the phone's one way to move a person.
 */
export function StructureList({ people: roster, departments, failed, loading, hrefOf }: { people: Person[]; departments: Department[] | undefined; failed: boolean; loading: boolean; hrefOf: (person: Person) => string | null }) {
  const tree = useMemo(() => orgTree(roster, departments ?? []), [roster, departments]);
  // the top: the directors, and the secretary beside them — she belongs to no department (D-236)
  const directors = roster.filter((p) => p.is_active && (p.role === "director" || p.role === "secretary")).sort((a, b) => Number(a.role === "secretary") - Number(b.role === "secretary"));

  if (loading) return <p className="mt-4 card px-4 py-6 text-center text-[16px] leading-[22px] text-muted">Загружаю отделы…</p>;
  if (failed) {
    return (
      <p className="mt-4 card px-4 py-6 text-center text-[16px] leading-[22px] text-muted" data-testid="structure-failed">
        Отделы не загрузились. Список людей — во вкладке «Список»
      </p>
    );
  }
  return (
    <div className="mt-4 flex flex-col gap-3" data-testid="structure-list">
      {directors.length > 0 ? (
        <section className="card px-2 py-2" aria-label="Директор">
          <ul>
            {directors.map((person) => (
              <li key={person.id}>
                <Row href={hrefOf(person)}>
                  <Circle person={person} big />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px] font-semibold leading-[22px]">{shortName(person.full_name)}</span>
                    <span className="block text-[13px] leading-4 text-muted">{person.role === "secretary" ? "секретарь" : "директор"}</span>
                  </span>
                </Row>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {(departments ?? []).length === 0 ? (
        <p className="px-1 text-[13px] leading-[18px] text-muted" data-testid="structure-none">
          Отделов пока нет — их заводят на компьютере, в «Команде → Структура».
        </p>
      ) : null}
      {tree.roots.map((node) => (
        <DepartmentBlock key={node.department.id} node={node} hrefOf={hrefOf} depth={0} />
      ))}
      {tree.loose.length > 0 ? (
        <section className="rounded-[16px] border border-dashed border-border px-2 py-3" aria-label="Без отдела" data-testid="structure-loose">
          <h3 className="flex items-baseline gap-2 px-2">
            <span className="text-[17px] font-semibold leading-[22px]">Без отдела</span>
            <span className="nums text-[13px] leading-4 text-muted">{people(tree.loose.length)} · подчиняются директору</span>
          </h3>
          <ul className="mt-1">
            {tree.loose.map((person) => (
              <PersonLine key={person.id} person={person} href={hrefOf(person)} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
