"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useLayoutEffect, useState, type ReactNode } from "react";

import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/today.css";
import "@/app/desk/today-figures.css";

import type { ReminderReader } from "@/components/desk/reports/RollCall";
import { ReportsTile } from "@/components/desk/today/day/DayFigures";
import { ToastHost } from "@/components/ui/Toast";
import { REMIND_PATH } from "@/lib/daily-report/actions";
import type { DailyReportReminder, TeamDay, TeamDayRow } from "@/lib/daily-report/types";
import { useHydrated } from "@/lib/useHydrated";

/*
 * «Отчёты» of the desk's «Сегодня» with «Напомнить» (D-251) on made-up days. «Напомнить» never
 * reaches the server from here: the page answers `/api/reports/remind` itself (a fixture, as the
 * route would answer), and then marks the people reminded, as the day's refetch would.
 */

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

/** An Aqtobe hour of the sandbox's day, 3 December 2026 (UTC+5). */
const at = (hm: string) => new Date(`2026-12-03T${hm}:00+05:00`);

type Reminded = { by: DailyReportReminder["by"]; hm: string; seen?: number; sent?: boolean };

/** A made-up day: `handed` in, then `missed`, the rest still owing; `reminded` — the owing ones got a push. */
function dayOf(scene: string, people: number, handed: number, missed: number, options: { workday?: boolean; reminded?: Reminded; remindedOnly?: number } = {}): TeamDay {
  const { workday = true, reminded, remindedOnly } = options;
  let owingIndex = 0;
  const rows = Array.from({ length: people }, (_, index): TeamDayRow => {
    const state: TeamDayRow["state"] = !workday ? "off" : index < handed ? "submitted" : index < handed + missed ? "missed" : "pending";
    let push: DailyReportReminder | null = null;
    if (state === "pending" && reminded && (remindedOnly === undefined || owingIndex < remindedOnly)) {
      push = {
        at: at(reminded.hm).toISOString(),
        by: reminded.by,
        by_id: reminded.by === "auto" ? null : reminded.by === "manager" ? "head-1" : "boss",
        sent_at: reminded.sent === false ? null : at(reminded.hm).toISOString(),
        seen_at: owingIndex < (reminded.seen ?? 0) ? at(reminded.hm).toISOString() : null,
      };
    }
    if (state === "pending") owingIndex += 1;
    return {
      user_id: `${scene}-${index}`,
      full_name: NAMES[index % NAMES.length],
      position: null,
      avatar_url: null,
      availability: "active",
      state,
      report: state === "submitted" ? ({ submitted_at: at(`${String(9 + (index % 8)).padStart(2, "0")}:${String((index * 7) % 60).padStart(2, "0")}`).toISOString() } as TeamDayRow["report"]) : null,
      tasks: [],
      activity: { accepted: 0, handed_over: 0, closed: 0, messages: 0 },
      hours: null,
      reminded: push,
    };
  });
  const count = (state: TeamDayRow["state"]) => rows.filter((row) => row.state === state).length;
  return {
    date: "2026-12-03",
    today: true,
    workday,
    rows,
    totals: { team: people, submitted: count("submitted"), missed: count("missed"), pending: count("pending"), away: 0, excused: 0, handed_over: 0, closed: 0 },
  } as unknown as TeamDay;
}

const DIRECTOR: ReminderReader = { role: "director", userId: "boss" };
const HEAD: ReminderReader = { role: "manager", userId: "head-1" };

type Scene = { key: string; label: string; day: TeamDay; now: Date; reader: ReminderReader | null };

function scenes(): Scene[] {
  return [
    { key: "zero", label: "0/19 · утро 10:15", day: dayOf("zero", 19, 0, 0), now: at("10:15"), reader: DIRECTOR },
    { key: "busy", label: "7/19, двое не сдали · 17:20", day: dayOf("busy", 19, 7, 2), now: at("17:20"), reader: DIRECTOR },
    { key: "press", label: "нажать: ответ из фикстуры · 17:20", day: dayOf("press", 19, 7, 2), now: at("17:20"), reader: DIRECTOR },
    { key: "recent", label: "напомнил в 17:05 · 17:20", day: dayOf("recent", 19, 9, 0, { reminded: { by: "director", hm: "17:05", seen: 4 } }), now: at("17:20"), reader: DIRECTOR },
    { key: "part", label: "часть напомнил руководитель", day: dayOf("part", 19, 12, 0, { reminded: { by: "manager", hm: "16:50", seen: 2 }, remindedOnly: 5 }), now: at("17:20"), reader: DIRECTOR },
    { key: "head", label: "руководитель: директор напомнил", day: dayOf("head", 8, 3, 0, { reminded: { by: "director", hm: "17:05", seen: 1 } }), now: at("17:20"), reader: HEAD },
    { key: "auto", label: "вечер: авто-напоминание 18:00", day: dayOf("auto", 19, 14, 0, { reminded: { by: "auto", hm: "18:00", seen: 3 } }), now: at("18:40"), reader: DIRECTOR },
    { key: "early", label: "до окна доставки · 07:30", day: dayOf("early", 19, 0, 0), now: at("07:30"), reader: DIRECTOR },
    { key: "late", label: "после 21:00 — не шлём", day: dayOf("late", 19, 15, 0), now: at("21:30"), reader: DIRECTOR },
    { key: "all", label: "19/19", day: dayOf("all", 19, 19, 0), now: at("17:20"), reader: DIRECTOR },
    { key: "off", label: "не рабочий день", day: dayOf("off", 19, 0, 0, { workday: false }), now: at("12:00"), reader: DIRECTOR },
    { key: "nobody", label: "без права напоминать", day: dayOf("nobody", 19, 7, 0), now: at("17:20"), reader: null },
  ];
}

export function ReportsSandbox(props: { width: number; theme: "dark" | "light" }) {
  // the sandbox draws in the browser only: the made-up day never meets the server's clock
  return useHydrated() ? <Sandbox {...props} /> : null;
}

function Sandbox({ width, theme }: { width: number; theme: "dark" | "light" }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false }, mutations: { retry: false } } }));
  const [list, setList] = useState(scenes);
  const [said, setSaid] = useState("—");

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

  // «Напомнить» answered here: the push never leaves the page, whoever is signed in on this browser
  useLayoutEffect(() => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href);
      if (url.pathname !== REMIND_PATH) return real(input, init);
      const body = JSON.parse(String(init?.body ?? "{}")) as { user_ids?: string[]; client_request_id?: string };
      const ids = body.user_ids ?? [];
      setSaid(`POST ${REMIND_PATH}: ${ids.length} · ${body.client_request_id ? "client_request_id ✓" : "без client_request_id"}`);
      await new Promise((resolve) => window.setTimeout(resolve, 600));
      // the day's refetch after the answer: the people carry the push
      window.setTimeout(() => {
        const pushed: DailyReportReminder = { at: new Date().toISOString(), by: "director", by_id: "boss", sent_at: new Date().toISOString(), seen_at: null };
        setList((scenesNow) =>
          scenesNow.map((scene) => ({
            ...scene,
            day: { ...scene.day, rows: scene.day.rows.map((row) => (ids.includes(row.user_id) ? { ...row, reminded: pushed } : row)) },
          })),
        );
      }, 400);
      return new Response(JSON.stringify({ reminded: ids, skipped: [], deliver_after: null, duplicate: false }), { status: 200, headers: { "content-type": "application/json" } });
    };
    return () => {
      window.fetch = real;
    };
  }, []);

  return (
    <QueryClientProvider client={client}>
      <div className="min-h-dvh p-6" style={{ background: "var(--page)", color: "var(--ink)" }}>
        <p className="mb-4 text-[12px]" style={{ color: "var(--ink-3)" }} data-testid="sandbox-said">
          {width} px · {said}
        </p>
        <div className="flex flex-wrap items-start gap-6">
          {list.map((scene) => (
            <Cell key={scene.key} width={width} label={scene.label} testId={`sandbox-${scene.key}`}>
              <ReportsTile day={scene.day} index={0} remind={scene.reader} now={scene.now} />
            </Cell>
          ))}
        </div>
      </div>
      <ToastHost />
    </QueryClientProvider>
  );
}

function Cell({ width, label, testId, children }: { width: number; label: string; testId: string; children: ReactNode }) {
  return (
    <figure className="flex flex-col gap-2" style={{ width }} data-testid={testId}>
      <figcaption className="text-[12px]" style={{ color: "var(--ink-3)" }}>
        {label}
      </figcaption>
      {children}
    </figure>
  );
}
