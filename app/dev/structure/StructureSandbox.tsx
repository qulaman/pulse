"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useState } from "react";

import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/structure.css";

import { DeskAddress } from "@/components/desk/DeskAddress";
import { DeskScope } from "@/components/desk/DeskScope";
import type { StructureActions } from "@/components/desk/team/DepartmentDialogs";
import { TeamStructure } from "@/components/desk/team/TeamStructure";
import { TeamTable } from "@/components/desk/team/TeamTable";
import { StructureList } from "@/components/people/StructureList";
import { teamWorkKey } from "@/lib/people/loads";
import { applyDelete, applyJoin, applySave, headedBy, type Department } from "@/lib/people/org";
import { DepartmentRefusal } from "@/lib/people/org-mutations";
import { departmentKeys } from "@/lib/people/org-queries";
import { peopleKeys, type Person } from "@/lib/people/queries";
import { taskKeys, type Me } from "@/lib/tasks/queries";

import { CASES, companyOf, HEAD_ID, headCompanyOf, stateFor, workOf, type StructureCase } from "./fixtures";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The structure on a made-up company (D-221), dev only: the desk's tree with its dialogs working on
 * the page's own copy — the SQL's refusals played here (`name_taken`, `head_taken`, `cycle`) — or
 * the phone's read-only list (`?phone=1`). Nothing is read or written.
 */
export function StructureSandbox({ initialCase, phone, theme, as = null }: { initialCase: StructureCase; phone: boolean; theme: "dark" | "light"; as?: SandboxViewer | null }) {
  const [which, setWhich] = useState<StructureCase>(initialCase);
  const [company, setCompany] = useState(() => companyOf(initialCase));
  const [openId, setOpenId] = useState<string | null>(null);

  // the desk's look on <html>, as DESK_SHEET_SCRIPT puts it on /desk; the phone keeps the app's own
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (phone) return;
    root.dataset.surface = "desk";
    root.dataset.journal = "";
    root.dataset.graphite = "";
    root.dataset.deskTheme = theme;
    return () => {
      delete root.dataset.surface;
      delete root.dataset.journal;
      delete root.dataset.graphite;
      delete root.dataset.deskTheme;
    };
  }, [phone, theme]);

  const pick = (next: StructureCase) => {
    setWhich(next);
    setCompany(companyOf(next));
    setOpenId(null);
    const url = new URL(window.location.href);
    url.searchParams.set("case", next);
    window.history.replaceState(null, "", url);
  };

  // the SQL's rules as the sandbox plays them, on the company as it was at the press: the same codes reach the same dialogs
  const actions: StructureActions = {
    save: async (input) => {
      await wait(350);
      const name = input.name.trim().toLowerCase();
      if (!name || name.length > 60) throw new DepartmentRefusal("invalid_name", "Название отдела — от 1 до 60 знаков");
      if (company.departments.some((d) => d.id !== input.id && d.name.trim().toLowerCase() === name)) throw new DepartmentRefusal("name_taken", "Такой отдел уже есть");
      const led = input.head_id ? headedBy(input.head_id, company.departments) : null;
      if (led && led.id !== input.id) throw new DepartmentRefusal("head_taken", "Этот человек уже ведёт другой отдел");
      const id = input.id ?? `d-${input.client_request_id.slice(0, 8)}`;
      setCompany((was) => applySave(was.departments, was.people, { ...input, id }, id, new Date().toISOString()));
    },
    remove: async ({ id }) => {
      await wait(350);
      setCompany((was) => applyDelete(was.departments, was.people, id));
    },
    join: async ({ ids, departmentId }) => {
      await wait(350);
      setCompany((was) => ({ departments: was.departments, people: applyJoin(was.people, ids, departmentId) }));
    },
  };

  const opened = company.people.find((p) => p.id === openId) ?? null;
  const switcher = (
    <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
      {CASES.map((c) => (
        <button
          key={c.key}
          type="button"
          onClick={() => pick(c.key)}
          className="rounded-[8px] px-3 py-1.5"
          style={{ background: which === c.key ? "var(--accent)" : "var(--surface-2)", color: which === c.key ? "var(--bg)" : "var(--text)" }}
          data-testid={`case-${c.key}`}
        >
          {c.label}
        </button>
      ))}
    </div>
  );

  if (phone) {
    return (
      <main className="mx-auto w-full max-w-lg px-4 pb-24 pt-6">
        {switcher}
        <StructureList people={company.people} departments={company.departments} failed={false} loading={false} hrefOf={(person) => `#${person.id}`} />
      </main>
    );
  }

  if (as) {
    return (
      <div className="min-h-dvh py-6" style={{ background: "var(--page)", color: "var(--text)", paddingLeft: 277, paddingRight: 28 }}>
        {switcher}
        <ViewerDesk key={which} which={which} as={as} />
      </div>
    );
  }

  return (
    // the desk's work area as wide as on /desk: the side menu and the gutters taken off (1440 → 1135, 1280 → 975)
    <div className="min-h-dvh py-6" style={{ background: "var(--page)", color: "var(--text)", paddingLeft: 277, paddingRight: 28 }}>
      <div>
        {switcher}
        <TeamStructure
          people={company.people}
          departments={company.departments}
          canManage
          stateOf={stateFor}
          faded={() => false}
          chosenId={openId}
          openId={openId}
          card={opened ? <StubCard person={opened} departments={company.departments} /> : null}
          onOpen={(id) => setOpenId((was) => (was === id ? null : id))}
          onCard={() => undefined}
          onMenu={() => undefined}
          actions={actions}
        />
      </div>
    </div>
  );
}

/** Whose «Команда» the sandbox shows on the desk's very screen (`?as=`). */
export type SandboxViewer = "head" | "director" | "secretary";

/**
 * The very «Команда» of a viewer on the sandbox's company: a head's (`?as=head`, D-229) with Марат
 * as `me`, the director's (`?as=director`) or the secretary's (`?as=secretary`) — the roster, the
 * departments and the open work put in the cache up front (R17: the director's red reads his own
 * lane only, a head's — his department's tasks). Writes go to the server as on the desk — the
 * screenshots answer them in the browser; nothing is written here.
 */
function ViewerDesk({ which, as }: { which: StructureCase; as: SandboxViewer }) {
  const queryClient = useQueryClient();
  const [me] = useState<Me>(() => {
    const company = as === "head" ? headCompanyOf(which) : companyOf(which);
    queryClient.setQueryData(peopleKeys.all, company.people);
    queryClient.setQueryData(departmentKeys.all, company.departments);
    // the secretary reads nobody's tasks (D-104): RLS hands her none
    queryClient.setQueryData(teamWorkKey, { rows: as === "secretary" ? [] : workOf(company.people, company.departments) });
    const id = as === "head" ? HEAD_ID : as === "director" ? "p-boss" : (company.people.find((p) => p.role === "secretary")?.id ?? "p-boss");
    if (as === "director") queryClient.setQueryData(taskKeys.sent(id), []);
    const viewer = company.people.find((p) => p.id === id);
    return { userId: id, companyId: "dev-company", role: as === "head" ? "manager" : as === "director" ? "director" : "secretary", isActive: true, fullName: viewer?.full_name ?? "Сотрудник" };
  });
  return (
    <DeskAddress>
      <DeskScope me={me} role={as === "secretary" ? "secretary" : "director"} pointsEnabled={false}>
        <TeamTable />
      </DeskScope>
    </DeskAddress>
  );
}

/** The card of the grid stands here on the live screen; the sandbox shows where it hangs. */
function StubCard({ person, departments }: { person: Person; departments: Department[] }) {
  const led = headedBy(person.id, departments);
  return (
    <article className="team-card" data-testid="team-card">
      <h2 className="team-card-name">{person.full_name}</h2>
      <p className="team-card-line">{[person.position, led ? `ведёт «${led.name}»` : null].filter(Boolean).join(" · ")}</p>
      <p className="team-card-line">Здесь — карточка человека из сетки «Команды»: показатели, задачи, данные.</p>
    </article>
  );
}
