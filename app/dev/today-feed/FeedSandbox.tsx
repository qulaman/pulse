"use client";

import { Megaphone } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";

import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/today.css";
import "@/app/desk/today-ether.css";
import "@/app/desk/today-feed.css";
import "@/app/desk/today-line.css";

import { DayAgenda } from "@/components/desk/today/day/DayAgenda";
import { DayEther, type DayPin } from "@/components/desk/today/day/DayEther";
import { DayFeed } from "@/components/desk/today/day/DayFeed";
import { DayLine } from "@/components/desk/today/day/DayLine";
import { useHotLinks } from "@/components/desk/today/day/hot";
import { Folded, useFirstArrival } from "@/components/desk/today/day/kit";
import { AQTOBE_OFFSET_MS, aqtobeDay } from "@/lib/ai/time";
import type { CalendarEvent } from "@/lib/calendar/queries";
import type { Announcement } from "@/lib/ether/queries";
import type { Person } from "@/lib/people/queries";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import type { TvEvent, TvKind } from "@/lib/tv/feed";
import { useHydrated } from "@/lib/useHydrated";

export type SandboxAir = "reach" | "all" | "held" | "none";
export type SandboxSetup = {
  air: SandboxAir;
  quietDay: boolean;
  theme: "dark" | "light";
  width: number;
  at: string;
  landMs: number;
  /** the line asks an hour into an order line (D-251): the director's screen; false — a head's, no order line */
  ask?: boolean;
};

export const TEAM = ["Айгуль Сарсенова", "Марат Жумабаев", "Ерлан Бекетов", "Стас Ким", "Алексей Смирнов", "Дина Ахметова", "Тимур Оспанов", "Сауле Нурланова", "Руслан Ибраев"].map(
  (full_name, index) => ({ id: `p${index + 1}`, full_name }) as unknown as Person,
);
export const idOf = (name: string) => TEAM.find((person) => person.full_name === name)?.id ?? null;

type Step = [time: string, kind: TvKind, name: string, title: string | null, task: string | null, amount?: number];

export const WORDS = "Завтра в 9:00 планёрка в переговорной. Всем быть, с собой — статус по своим объектам.";

/** A busy working day of a small company, as the wall would have told it: 30 events, one quarter of an hour with six. */
export const DAY: Step[] = [
  ["08:40", "task_sent", "Айгуль Сарсенова", "Сверить акты с поставщиком", "t1"],
  ["08:52", "task_accepted", "Айгуль Сарсенова", "Сверить акты с поставщиком", "t1"],
  ["09:02", "points", "Руслан Ибраев", "за выход в субботу", null, 20],
  ["09:05", "task_sent", "Марат Жумабаев", "Счёт для ТОО «Арлан»", "t2"],
  ["09:08", "task_sent", "Дина Ахметова", "Чертежи входной группы", "t9"],
  ["09:10", "task_sent", "Ерлан Бекетов", "Замеры на объекте", "t3"],
  ["09:12", "task_accepted", "Дина Ахметова", "Чертежи входной группы", "t9"],
  ["09:14", "task_accepted", "Ерлан Бекетов", "Замеры на объекте", "t3"],
  ["09:30", "task_accepted", "Марат Жумабаев", "Счёт для ТОО «Арлан»", "t2"],
  ["10:00", "announcement", "Нурлан Директор", WORDS, null],
  ["11:20", "task_review", "Айгуль Сарсенова", "Сверить акты с поставщиком", "t1"],
  ["11:45", "task_done", "Айгуль Сарсенова", "Сверить акты с поставщиком", "t1"],
  ["12:10", "points", "Айгуль Сарсенова", "за акты", null, 50],
  ["12:40", "task_sent", "Тимур Оспанов", "Заявка на материалы", "t10"],
  ["12:55", "task_accepted", "Тимур Оспанов", "Заявка на материалы", "t10"],
  ["13:05", "task_review", "Ерлан Бекетов", "Замеры на объекте", "t3"],
  ["13:30", "merch", "Марат Жумабаев", "Термокружка", null],
  ["13:50", "task_review", "Тимур Оспанов", "Заявка на материалы", "t10"],
  ["14:00", "task_sent", "Стас Ким", "Разработать проект по вентиляции", "t4"],
  ["14:10", "task_accepted", "Стас Ким", "Разработать проект по вентиляции", "t4"],
  ["15:00", "event", "", "Планёрка по объекту «Южный»", null],
  ["15:30", "task_done", "Стас Ким", "Разработать проект по вентиляции", "t4"],
  ["15:40", "task_review", "Стас Ким", "Зайти к директору", "t5"],
  ["15:41", "task_done", "Стас Ким", "Зайти к директору", "t5"],
  ["16:05", "points", "Стас Ким", "за вентиляцию", null, 40],
  ["16:34", "task_sent", "Стас Ким", "Подготовить документы", "t6"],
  ["16:34", "task_sent", "Алексей Смирнов", "Подготовить документы", "t7"],
  ["16:34", "task_accepted", "Стас Ким", "Подготовить документы", "t6"],
  ["16:35", "task_review", "Стас Ким", "Подготовить документы", "t6"],
  ["16:37", "task_done", "Стас Ким", "Подготовить документы", "t6"],
];

/** What «+ событие» plays next, one press a step: a task goes its whole way, then points. */
const NEXT: Step[] = [
  ["", "task_accepted", "Алексей Смирнов", "Подготовить документы", "t7"],
  ["", "task_review", "Алексей Смирнов", "Подготовить документы", "t7"],
  ["", "task_done", "Алексей Смирнов", "Подготовить документы", "t7"],
  ["", "points", "Алексей Смирнов", "за документы", null, 30],
  ["", "task_sent", "Дина Ахметова", "Позвонить в банк", "t8"],
  ["", "task_done", "Марат Жумабаев", "Счёт для ТОО «Арлан»", "t2"],
];

/** The director's meetings of the day: one over, two at once, one on at 16:40, one ahead without an end. */
export const MEETINGS: [id: string, from: string, to: string | null, title: string, people: number][] = [
  ["m1", "10:00", "10:45", "Обход объекта", 5],
  ["m2", "14:00", "15:00", "Планёрка по объекту «Казангапа»", 4],
  ["m3", "14:30", "15:30", "Приёмка этажа", 3],
  ["m4", "16:30", "17:30", "Созвон с заказчиком", 3],
  ["m5", "18:00", null, "Разбор недели", 6],
];

/** The director's deadlines of the day: two already gone, three at six o'clock, one just before. t2, t7, t9, t10 are tasks of the feed. */
export const DUE: [id: string, time: string, title: string, who: string][] = [
  ["t2", "11:15", "Счёт для ТОО «Арлан»", "Марат Жумабаев"],
  ["d1", "15:00", "Смета по фасаду", "Стас Ким"],
  ["t9", "17:50", "Чертежи входной группы", "Дина Ахметова"],
  ["t7", "18:00", "Подготовить документы", "Алексей Смирнов"],
  ["t10", "18:00", "Заявка на материалы", "Тимур Оспанов"],
  ["d4", "18:00", "Отчёт по охране труда", "Сауле Нурланова"],
];

/** A time of an Aqtobe day (its number, `aqtobeDay`) as a moment. */
export function clockOf(day: number, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  return new Date(day * 86_400_000 - AQTOBE_OFFSET_MS + ((h ?? 0) * 60 + (m ?? 0)) * 60_000);
}

export function eventOf(step: Step, at: Date, id: string): TvEvent {
  const [, kind, name, title, task, amount] = step;
  const payload = { name: name || null, title, amount: amount ?? null };
  return { id, kind, created_at: at.toISOString(), payload, payload_guest: payload, task_id: task };
}

export function meetingOf(day: number, [id, from, to, title, people]: (typeof MEETINGS)[number]): CalendarEvent {
  return {
    id,
    title,
    starts_at: clockOf(day, from).toISOString(),
    ends_at: to ? clockOf(day, to).toISOString() : null,
    author_id: "d",
    cancelled_at: null,
    participants: TEAM.slice(0, people).map((person) => ({ user_id: person.id, status: "going", person: { full_name: person.full_name } })),
  } as unknown as CalendarEvent;
}

export function dueOf(day: number, [id, time, title, who]: (typeof DUE)[number]): TaskWithPeople {
  return { id, title, deadline: clockOf(day, time).toISOString(), status: "accepted", assignee_id: idOf(who), assignee: { full_name: who } } as unknown as TaskWithPeople;
}

export function FeedSandbox(setup: SandboxSetup) {
  // the day is said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox {...setup} /> : null;
}

function Sandbox({ air, quietDay, theme, width, at, landMs, ask = true }: SandboxSetup) {
  // what the line asked the order line for: shown in a corner, as the order line would take it
  const [asked, setAsked] = useState<string | null>(null);
  const [day] = useState(() => aqtobeDay(new Date()));
  const [now, setNow] = useState(() => clockOf(day, at));
  const [events, setEvents] = useState<TvEvent[]>(() => (quietDay ? [] : DAY.map((step, index) => eventOf(step, clockOf(day, step[0]), `e${index}`))));
  const meetings = useMemo(() => (quietDay ? [] : MEETINGS.map((row) => meetingOf(day, row))), [day, quietDay]);
  const due = useMemo(() => (quietDay ? [] : DUE.map((row) => dueOf(day, row))), [day, quietDay]);
  const [played, setPlayed] = useState(0);
  const [read, setRead] = useState(air === "all" ? TEAM.length : 5);
  const [opened, setOpened] = useState<string | null>(null);
  // `land=<ms>`: the day is still loading for that long, then lands on a line already standing
  const [loading, setLoading] = useState(landMs > 0);
  const arrive = useFirstArrival();
  const hot = useHotLinks();

  useEffect(() => {
    if (landMs <= 0) return;
    const timer = window.setTimeout(() => setLoading(false), landMs);
    return () => clearTimeout(timer);
  }, [landMs]);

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

  const pin = useMemo<DayPin | null>(() => {
    if (air === "none") return null;
    const item = {
      id: "a1",
      company_id: "c",
      author_id: "d",
      audio_path: null,
      created_at: clockOf(day, "10:00").toISOString(),
      transcript: WORDS,
      author: { full_name: "Нурлан Директор" },
      acks: air === "held" ? [] : TEAM.slice(0, read).map((person) => ({ user_id: person.id, created_at: clockOf(day, "10:05").toISOString(), user: { full_name: person.full_name } })),
    } as Announcement;
    return { item, until: air === "held" ? clockOf(day + 1, "08:00").toISOString() : null };
  }, [air, day, read]);

  const play = () => {
    const step = NEXT[played % NEXT.length];
    if (!step) return;
    const next = new Date(now.getTime() + 60_000);
    setNow(next);
    setEvents((was) => [eventOf(step, next, `n${played}`), ...was]);
    setPlayed((n) => n + 1);
  };

  const ether = pin ? (
    <DayEther pin={pin} more={air === "reach" ? 1 : 0} team={TEAM} director loading={false} note={null} now={now} onAnnounce={() => undefined} index={0} />
  ) : (
    <Folded icon={Megaphone} sign="ether" title="Эфир" words="объявлений сегодня нет" />
  );
  const feed = (
    <DayFeed events={events} loading={loading} failed={false} note={null} now={now} idOf={idOf} taskOf={() => null} onOpenTask={setOpened} etherHrefOf={() => "/desk/ether"} index={0} />
  );
  const agenda = <DayAgenda events={meetings} due={due} reminders={{ count: 2, next: clockOf(day, "17:00") }} onOpenTask={setOpened} now={now} note={null} index={0} />;
  // the page's columns under the line, as the screen's grid gives them (today.css): 4 : 5 : 3 on a
  // wide monitor, two equal columns on a laptop
  const wide = width >= 1560;
  const column = (children: ReactNode, testId: string) => (
    <div className="flex min-w-0 flex-col gap-4" data-testid={testId}>
      {children}
    </div>
  );

  return (
    <div className="min-h-dvh p-6" style={{ background: "var(--page)", color: "var(--ink)" }}>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
        <button type="button" className="rounded-[8px] px-3 py-1.5" style={{ background: "var(--hover)" }} onClick={play} data-testid="sandbox-play">
          + событие
        </button>
        <button type="button" className="rounded-[8px] px-3 py-1.5" style={{ background: "var(--hover)" }} onClick={() => setRead((n) => Math.min(TEAM.length, n + 1))} data-testid="sandbox-read">
          + ознакомился
        </button>
        <span style={{ color: "var(--ink-3)" }}>
          ширина {width} · открыта задача: <span data-testid="sandbox-opened">{opened ?? "—"}</span>
        </span>
      </div>
      {/* the screen's root: the first showing's wave and the linking under the hand */}
      <div
        ref={hot}
        className="day-side"
        style={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: 16, width }}
        data-arrive={arrive ? "" : undefined}
        data-testid="sandbox-page"
      >
        <DayLine feed={events} events={meetings} due={due} now={now} onOpenTask={setOpened} loading={loading} onAsk={ask ? setAsked : undefined} />
        <div className="grid items-start gap-4" style={{ gridTemplateColumns: wide ? "minmax(0, 4fr) minmax(0, 5fr) minmax(0, 3fr)" : "repeat(2, minmax(0, 1fr))" }}>
          {column(feed, "sandbox-work")}
          {wide ? (
            <>
              {column(ether, "sandbox-people")}
              {column(agenda, "sandbox-day")}
            </>
          ) : (
            column(
              <>
                {ether}
                {agenda}
              </>,
              "sandbox-day",
            )
          )}
        </div>
      </div>
      {ask ? (
        <p
          className="fixed bottom-4 right-4 rounded-[8px] px-3 py-2 text-[13px] leading-5"
          style={{ background: "var(--sheet)", boxShadow: "var(--shadow-pop)", color: "var(--ink)", whiteSpace: "pre" }}
          data-testid="sandbox-asked"
        >
          строка поручения: {asked === null ? "—" : `«${asked}▏»`}
        </p>
      ) : null}
    </div>
  );
}
