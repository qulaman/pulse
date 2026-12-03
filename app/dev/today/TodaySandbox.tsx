"use client";

import { useLayoutEffect, useMemo, useState } from "react";

import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/today.css";
import "@/app/desk/today-work.css";
import "@/app/desk/today-people.css";

import { LoadNote } from "@/components/desk/tasks/LoadState";
import { PeopleNowView } from "@/components/desk/today/PeopleNow";
import { JustSent } from "@/components/desk/today/TodayParts";
import { DeskPage } from "@/components/desk/ui/PageTitle";
import { setCompanyNames, useNamesKey } from "@/lib/people/names";
import type { TaskWithPeople } from "@/lib/tasks/queries";

import { CASES, companyOf, NOW, rowsOf, type TodayCase } from "./fixtures";

/** How the block stands: drawn, its frame while the data lands, or the departments failed. */
export type SandboxState = "ready" | "loading" | "failed";

/** The block over it on the live screen — so the two labels can be compared. */
const SENT = [
  { id: "t-1", title: "Подготовить КП для «Казцинка» с доставкой до Риддера", status: "sent", deadline: null, created_at: "2026-11-30T07:12:00Z", assignee: { full_name: "Марат Оспанов" } },
  { id: "t-2", title: "Сверить остатки по складу", status: "accepted", deadline: "2026-12-01T12:00:00Z", created_at: "2026-11-30T07:05:00Z", assignee: { full_name: "Динара Касымова" } },
] as unknown as TaskWithPeople[];

/**
 * «Люди» of «Сегодня» on a made-up company (D-239), dev only: the very block (`PeopleNowView`) in
 * the screen's own grid (`.day-side` → the people's column) inside a frame as wide as
 * the desk's work area (the side menu and the gutters taken off). Nothing is read or written: the
 * rows are made the way the screen makes them, a click chooses a person and opens a stand-in card.
 */
export function TodaySandbox({ initialCase, theme, chosen, state }: { initialCase: TodayCase; theme: "dark" | "light"; chosen: string | null; state: SandboxState }) {
  const [which, setWhich] = useState<TodayCase>(initialCase);
  const [chosenId, setChosenId] = useState<string | null>(chosen);
  const company = useMemo(() => companyOf(which), [which]);
  const rows = useMemo(() => rowsOf(company.people), [company]);
  // the names told apart against the company, as the roster does on /desk: «Марат О.»
  useNamesKey();
  useLayoutEffect(() => setCompanyNames(company.people.map((p) => p.full_name)), [company]);

  // the desk's look on <html>, as DESK_SHEET_SCRIPT puts it on /desk
  useLayoutEffect(() => {
    const root = document.documentElement;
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
  }, [theme]);

  const pick = (next: TodayCase) => {
    setWhich(next);
    setChosenId(null);
    const url = new URL(window.location.href);
    url.searchParams.set("case", next);
    url.searchParams.delete("p");
    window.history.replaceState(null, "", url);
  };

  const opened = rows.find((row) => row.id === chosenId) ?? null;
  const failed = state === "failed";

  return (
    <div className="min-h-dvh" style={{ background: "var(--page)", color: "var(--text)", paddingLeft: 253 }}>
      <main id="desk-main" className="relative isolate">
        <DeskPage width="full">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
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
          <div className="@container">
            <div className="day-side">
              <div className="day-stack" data-area="work">
                <div className="day-slot">
                  <JustSent tasks={SENT} now={NOW} onOpen={() => undefined} openId={null} />
                </div>
              </div>
              <div className="day-stack" data-area="people">
                <div className="day-slot">
                  <PeopleNowView
                    rows={rows}
                    loading={state === "loading"}
                    failed={false}
                    chosenId={chosenId}
                    onOpen={(id) => setChosenId((was) => (was === id ? null : id))}
                    onMenu={(_id, event) => event.preventDefault()}
                    note={failed ? <LoadNote state={{ kind: "failed", offline: false }} failed="Отделы не загрузились — люди показаны без них" onRetry={() => undefined} /> : null}
                    people={company.people}
                    departments={failed ? null : company.departments}
                    card={
                      opened ? (
                        <div className="flex flex-col gap-1" data-testid="today-person-panel">
                          <p className="desk-figure truncate text-[20px] leading-7">{opened.name}</p>
                          <p className="text-[13px] leading-[18px] text-muted">{opened.line}</p>
                          <p className="text-[13px] leading-[18px] text-muted">Здесь на живом экране — карточка человека: его задачи и «Дать задачу».</p>
                        </div>
                      ) : null
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </DeskPage>
      </main>
    </div>
  );
}
