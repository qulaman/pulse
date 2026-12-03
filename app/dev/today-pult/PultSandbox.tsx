"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";

import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/today.css";
import "@/app/desk/today-pult.css";
import "@/app/desk/today-figures.css";

import { ReportsTile, WeekTile } from "@/components/desk/today/day/DayFigures";
import { DayPult } from "@/components/desk/today/day/DayPult";
import { calendarKeys } from "@/lib/calendar/queries";
import type { TeamDay, TeamDayRow } from "@/lib/daily-report/types";
import { usePendingErrands } from "@/lib/errands/pending";
import { errandKeys, secretaryKeys, type DeliveryRow, type Errand, type SecretaryPerson } from "@/lib/errands/queries";
import { peopleKeys } from "@/lib/people/queries";
import type { RatingRow } from "@/lib/points/queries";
import { DEFAULT_SECRETARY_ACTIONS, parseCompanySettings, type SecretaryAction } from "@/lib/settings";
import { settingsKey } from "@/lib/settings-query";
import type { Me } from "@/lib/tasks/queries";
import { useHydrated } from "@/lib/useHydrated";

/**
 * calm — nothing on its way; busy — coffee in hand, the door closed, tea waiting; question — the
 * secretary asks (a line), two keys wait; alarm — the alarm's line, coffee in hand; away — the
 * secretary stepped out; loading — the bones; wait — three keys wait, one with the push's receipt;
 * carry — in hand on time, late, without a promised time; twice — two coffees at once; words — a
 * request in words and a question (two lines) beside a key at work; done — coffee in hand turns
 * done a moment after the page opens; offline — a key's request and one in words wait for the
 * network (lines).
 */
export type SandboxScene = "calm" | "busy" | "question" | "alarm" | "away" | "loading" | "wait" | "carry" | "twice" | "words" | "done" | "offline";

/** The sandbox's data is made up: nothing ever asks the server again to refresh it. */
class SandboxClient extends QueryClient {
  override invalidateQueries(): Promise<void> {
    return Promise.resolve();
  }
  override refetchQueries(): Promise<void> {
    return Promise.resolve();
  }
}

export const ME = { userId: "me", companyId: "c", role: "director", isActive: true, fullName: "Нурлан Директор" } as Me;
const MINUTE = 60_000;

const by = (codes: readonly string[]) => codes.map((code) => DEFAULT_SECRETARY_ACTIONS.find((action) => action.code === code)).filter((action): action is SecretaryAction => Boolean(action));
const MORE: SecretaryAction[] = [
  { code: "water", label: "Вода", icon: "💧", synonyms: [] },
  { code: "taxi", label: "Вызвать машину", icon: "🚕", synonyms: [] },
  { code: "print", label: "Распечатать", icon: "🖨", synonyms: [] },
];
const CATALOGUES: Record<5 | 7 | 10, SecretaryAction[]> = {
  5: by(["coffee", "tea", "dnd", "come", "security"]),
  7: DEFAULT_SECRETARY_ACTIONS,
  10: [...DEFAULT_SECRETARY_ACTIONS, ...MORE],
};

export function errandOf(now: number, minutesAgo: number, fields: Pick<Errand, "id" | "kind" | "label" | "status"> & Partial<Errand>): Errand {
  const created = new Date(now - minutesAgo * MINUTE).toISOString();
  return {
    accepted_at: null,
    answer: null,
    answered_at: null,
    asked_at: null,
    audio_path: null,
    author_id: ME.userId,
    claimed_by: null,
    client_request_id: null,
    company_id: ME.companyId,
    created_at: created,
    decline_reason: null,
    done_at: null,
    due_at: null,
    due_reminded_at: null,
    escalated_at: null,
    eta_at: null,
    inbox_item_id: null,
    note: null,
    nudged_at: null,
    question: null,
    result: null,
    source_transcript: null,
    thanked_at: null,
    until_at: null,
    updated_at: created,
    urgent: false,
    claimed: null,
    author: { full_name: ME.fullName },
    ...fields,
  };
}

function errandsOf(scene: SandboxScene, now: number): Errand[] {
  const saule = { claimed_by: "s1", claimed: { full_name: "Сауле Нурланова" } };
  const at = (minutes: number) => new Date(now + minutes * MINUTE).toISOString();
  if (scene === "busy") {
    return [
      errandOf(now, 4, { id: "e1", kind: "coffee", label: "Кофе", note: "без сахара", status: "accepted", accepted_at: at(-2), eta_at: at(3), ...saule }),
      errandOf(now, 10, { id: "e2", kind: "dnd", label: "Не беспокоить на час", status: "accepted", accepted_at: at(-9), until_at: at(50), ...saule }),
      errandOf(now, 1, { id: "e3", kind: "tea", label: "Чай", status: "sent" }),
    ];
  }
  if (scene === "question") {
    return [
      errandOf(now, 6, { id: "e4", kind: "guest", label: "Пригласи гостя", status: "accepted", question: "Гость пришёл раньше — пустить сейчас?", asked_at: at(-1), accepted_at: at(-5), ...saule }),
      errandOf(now, 2, { id: "e5", kind: "coffee", label: "Кофе", status: "sent" }),
      errandOf(now, 1, { id: "e6", kind: "doctor", label: "Врач", status: "sent" }),
    ];
  }
  if (scene === "alarm") {
    return [
      errandOf(now, 1, { id: "e7", kind: "security", label: "Охрана", status: "sent", urgent: true }),
      errandOf(now, 3, { id: "e8", kind: "coffee", label: "Кофе", status: "accepted", accepted_at: at(-2), eta_at: at(2), ...saule }),
    ];
  }
  if (scene === "wait") {
    return [
      errandOf(now, 6, { id: "w1", kind: "coffee", label: "Кофе", note: "без сахара", status: "sent" }),
      errandOf(now, 2, { id: "w2", kind: "doctor", label: "Врач", status: "sent" }),
      errandOf(now, 0, { id: "w3", kind: "come", label: "Зайди ко мне", status: "sent" }),
    ];
  }
  if (scene === "carry") {
    return [
      errandOf(now, 4, { id: "c1", kind: "coffee", label: "Кофе", note: "без сахара", status: "accepted", accepted_at: at(-2), eta_at: at(3), ...saule }),
      errandOf(now, 12, { id: "c2", kind: "tea", label: "Чай", status: "accepted", accepted_at: at(-10), eta_at: at(-4), ...saule }),
      errandOf(now, 5, { id: "c3", kind: "guest", label: "Пригласи гостя", status: "accepted", accepted_at: at(-3), ...saule }),
      errandOf(now, 3, { id: "c4", kind: "doctor", label: "Врач", status: "sent" }),
    ];
  }
  if (scene === "twice") {
    return [
      errandOf(now, 6, { id: "t1", kind: "coffee", label: "Кофе", status: "accepted", accepted_at: at(-4), eta_at: at(2), ...saule }),
      errandOf(now, 1, { id: "t2", kind: "coffee", label: "Кофе", status: "sent" }),
      errandOf(now, 3, { id: "t3", kind: "tea", label: "Чай", status: "accepted", accepted_at: at(-2), eta_at: at(4), ...saule }),
    ];
  }
  if (scene === "words") {
    return [
      errandOf(now, 4, { id: "f1", kind: "coffee", label: "Кофе", status: "accepted", accepted_at: at(-2), eta_at: at(3), ...saule }),
      errandOf(now, 5, { id: "f2", kind: "free", label: "Принеси воду в переговорную", note: "Принеси воду в переговорную, на шестерых", status: "accepted", accepted_at: at(-3), eta_at: at(2), ...saule }),
      errandOf(now, 6, { id: "f3", kind: "guest", label: "Пригласи гостя", status: "accepted", question: "Гость пришёл раньше — пустить сейчас?", asked_at: at(-1), accepted_at: at(-5), ...saule }),
    ];
  }
  if (scene === "done") {
    return [
      errandOf(now, 4, { id: "d1", kind: "coffee", label: "Кофе", status: "accepted", accepted_at: at(-3), eta_at: at(0), ...saule }),
      errandOf(now, 2, { id: "d2", kind: "tea", label: "Чай", status: "sent" }),
    ];
  }
  if (scene === "offline") {
    return [errandOf(now, 3, { id: "o1", kind: "coffee", label: "Кофе", status: "accepted", accepted_at: at(-2), eta_at: at(3), ...saule })];
  }
  return [];
}

/** The push's receipt of a request nobody has taken (principle 8): «не открывал с 9:14». */
function receiptOf(scene: SandboxScene, id: string, now: number): DeliveryRow | null {
  const unopened = (scene === "wait" && id === "w1") || (scene === "carry" && id === "c4");
  if (!unopened) return null;
  return { status: "sent", sent_at: new Date(now - 5 * MINUTE).toISOString(), seen_at: null, acted_at: null } as DeliveryRow;
}

/** The outbox of the offline scene: a key's request and one in words wait for the network. */
function offlineRows(now: number) {
  return [
    { id: "p1", code: "tea", label: "Чай", icon: "", note: null, at: now - 40_000, waiting: true },
    { id: "p2", code: "free", label: "Распечатай договор для", icon: "", note: "Распечатай договор для Ерлана", at: now - 20_000, waiting: true },
  ];
}

/** One client a scene: the catalogue, the secretary, the director's requests — as the screen would have read them. */
export function clientOf(keys: 5 | 7 | 10, scene: SandboxScene, now: number): QueryClient {
  const client = new SandboxClient({
    defaultOptions: { queries: { staleTime: Infinity, gcTime: Infinity, retry: false, refetchOnMount: false, refetchOnWindowFocus: false, refetchOnReconnect: false } },
  });
  if (scene !== "loading") client.setQueryData(settingsKey, parseCompanySettings({ secretary: { actions: CATALOGUES[keys] } }));
  const secretaries: SecretaryPerson[] = [{ id: "s1", full_name: "Сауле Нурланова", away_until: scene === "away" ? new Date(now + 25 * MINUTE).toISOString() : null }];
  client.setQueryData(secretaryKeys.all, secretaries);
  const errands = errandsOf(scene, now);
  client.setQueryData(errandKeys.list(), errands);
  for (const errand of errands) client.setQueryData(["errand-receipt", errand.id], receiptOf(scene, errand.id, now));
  client.setQueryData(calendarKeys.list(), []);
  client.setQueryData(peopleKeys.all, []);
  return client;
}

export function PultSandbox(props: { keys: 5 | 7 | 10; scene: SandboxScene; theme: "dark" | "light"; part: "pult" | "figures" }) {
  // the made-up day is said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox {...props} /> : null;
}

function Sandbox({ keys, scene, theme, part }: { keys: 5 | 7 | 10; scene: SandboxScene; theme: "dark" | "light"; part: "pult" | "figures" }) {
  const [client] = useState(() => clientOf(keys, scene, Date.now()));

  // done: the secretary brings the coffee a moment after the page opens — its key says «готово»
  useEffect(() => {
    if (scene !== "done") return;
    const timer = window.setTimeout(() => {
      const at = new Date().toISOString();
      client.setQueryData<Errand[]>(errandKeys.list(), (rows) => rows?.map((row) => (row.id === "d1" ? { ...row, status: "done", done_at: at, result: "На столе" } : row)));
    }, 1_500);
    return () => clearTimeout(timer);
  }, [client, scene]);
  // offline: the outbox holds what waits for the network (this page never sends it)
  useEffect(() => {
    if (scene !== "offline") return;
    const rows = offlineRows(Date.now());
    for (const row of rows) usePendingErrands.getState().add(row);
    return () => {
      for (const row of rows) usePendingErrands.getState().drop(row.id);
    };
  }, [scene]);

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

  return (
    <QueryClientProvider client={client}>
      <div className="min-h-dvh p-6" style={{ background: "var(--page)", color: "var(--ink)" }}>
        {part === "pult" ? <Pults /> : <Figures />}
      </div>
    </QueryClientProvider>
  );
}

/** A cell of the band: the card fills it, the band is at least 232 px tall; the laptop's strip is as tall as its card. */
function Cell({ width, label, band = true, children }: { width: number; label: string; band?: boolean; children: ReactNode }) {
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-[12px]" style={{ color: "var(--ink-3)" }}>
        {label}
      </figcaption>
      <div style={{ display: "grid", width, minHeight: band ? 232 : undefined }} data-testid={`sandbox-cell-${width}`}>
        {children}
      </div>
    </figure>
  );
}

function Pults() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start gap-6">
        <Cell width={657} label="полоса · 1920 px · 657">
          <DayPult me={ME} index={0} />
        </Cell>
        <Cell width={930} label="полоса · 2560 px · 930">
          <DayPult me={ME} index={0} />
        </Cell>
      </div>
      <Cell width={1135} label="ноутбук · 1440 px · полоса 1135" band={false}>
        <DayPult me={ME} index={0} />
      </Cell>
      <Cell width={1593} label="1920 px · полоса 1593" band={false}>
        <DayPult me={ME} index={0} />
      </Cell>
    </div>
  );
}

/* ---- «Отчёты» and «Неделя» ------------------------------------------------------------------- */

const NAMES = [
  "Айгуль Сарсенова",
  "Марат Жумабаев",
  "Ерлан Бекетов",
  "Стас Ким",
  "Алексей Смирнов",
  "Дина Ахметова",
  "Тимур Оспанов",
  "Сауле Нурланова",
  "Руслан Ибраев",
  "Бекзат Омаров",
  "Жулдыз Касымова",
  "Димаш Есенов",
  "Куаныш Абилов",
  "Любовь Петрова",
  "Ольга Юн",
  "Мерген Даулет",
  "Нысан Ерланов",
  "Айболат Сеитов",
  "Дильназ Мухтар",
];

function rowOf(index: number, state: TeamDayRow["state"], at: number): TeamDayRow {
  return {
    user_id: `p${index}`,
    full_name: NAMES[index % NAMES.length] + (index >= NAMES.length ? ` ${Math.floor(index / NAMES.length) + 1}` : ""),
    position: null,
    avatar_url: null,
    availability: "active",
    state,
    report: state === "submitted" ? ({ submitted_at: new Date(at).toISOString() } as TeamDayRow["report"]) : null,
    tasks: [],
    hours: null,
    reminded: null,
  } as unknown as TeamDayRow;
}

export function dayOf(people: number, handed: number, missed: number): TeamDay {
  const now = Date.now();
  const rows = Array.from({ length: people }, (_, index) => rowOf(index, index < handed ? "submitted" : index < handed + missed ? "missed" : "pending", now - (people - index) * MINUTE));
  return {
    date: "2026-12-03",
    today: true,
    workday: true,
    rows,
    totals: { team: people, submitted: handed, missed, pending: people - handed - missed, away: 0, excused: 0, handed_over: 0, closed: 0 },
  };
}

function handIn(day: TeamDay): TeamDay {
  const next = day.rows.find((row) => row.state !== "submitted");
  if (!next) return day;
  const rows = day.rows.map((row) => (row === next ? ({ ...row, state: "submitted", report: { submitted_at: new Date().toISOString() } } as unknown as TeamDayRow) : row));
  return { ...day, rows };
}

export const RACE: RatingRow[] = [
  { user_id: "p9", display_name: "Бекзат Омаров", points: 18, rank: 1, delta_vs_prev: 18, on_time_pct: null, is_me: false },
  { user_id: "p3", display_name: "Стас Ким", points: 9, rank: 2, delta_vs_prev: 2, on_time_pct: null, is_me: false },
  { user_id: "p4", display_name: "Алексей Смирнов", points: 8, rank: 3, delta_vs_prev: -1, on_time_pct: null, is_me: false },
];

function Figures() {
  const [days, setDays] = useState(() => [dayOf(19, 0, 0), dayOf(19, 7, 2), dayOf(19, 19, 0), dayOf(45, 3, 1)]);
  const [race, setRace] = useState(RACE);
  const overtake = () =>
    setRace((rows) => {
      const bumped = rows.map((row) => (row.user_id === "p3" ? { ...row, points: row.points + 10 } : row));
      const sorted = [...bumped].sort((a, b) => b.points - a.points);
      return sorted.map((row, index) => ({ ...row, rank: index + 1 }));
    });
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <button type="button" className="rounded-[8px] px-3 py-1.5" style={{ background: "var(--hover)" }} onClick={() => setDays((list) => list.map(handIn))} data-testid="sandbox-hand-in">
          + сдал отчёт
        </button>
        <button type="button" className="rounded-[8px] px-3 py-1.5" style={{ background: "var(--hover)" }} onClick={overtake} data-testid="sandbox-overtake">
          + очки Стасу
        </button>
      </div>
      {[395, 558].map((width) => (
        <div key={width} className="flex flex-wrap items-start gap-6" data-testid={`sandbox-figures-${width}`}>
          {days.map((day, index) => (
            <div key={index} style={{ width }}>
              <ReportsTile day={day} index={0} />
            </div>
          ))}
          <div style={{ width }}>
            <WeekTile rows={race} index={1} />
          </div>
        </div>
      ))}
    </div>
  );
}
