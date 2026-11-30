"use client";

import { Megaphone } from "lucide-react";
import { useLayoutEffect, useMemo, useState } from "react";

import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/today.css";
import "@/app/desk/today-ether.css";
import "@/app/desk/today-feed.css";

import { DayEther, type DayPin } from "@/components/desk/today/day/DayEther";
import { DayFeed } from "@/components/desk/today/day/DayFeed";
import { QuietStrip } from "@/components/desk/today/day/QuietStrip";
import { AQTOBE_OFFSET_MS, aqtobeDay } from "@/lib/ai/time";
import type { Announcement } from "@/lib/ether/queries";
import type { Person } from "@/lib/people/queries";
import type { TvEvent, TvKind } from "@/lib/tv/feed";
import { useHydrated } from "@/lib/useHydrated";

export type SandboxAir = "reach" | "all" | "held" | "none";

const TEAM = ["Айгуль Сарсенова", "Марат Жумабаев", "Ерлан Бекетов", "Стас Ким", "Алексей Смирнов", "Дина Ахметова", "Тимур Оспанов", "Сауле Нурланова", "Руслан Ибраев"].map(
  (full_name, index) => ({ id: `p${index + 1}`, full_name }) as unknown as Person,
);
const idOf = (name: string) => TEAM.find((person) => person.full_name === name)?.id ?? null;

type Step = [time: string, kind: TvKind, name: string, title: string | null, task: string | null, amount?: number];

const WORDS = "Завтра в 9:00 планёрка в переговорной. Всем быть, с собой — статус по своим объектам.";

/** A working day of a small company, as the wall would have told it. */
const DAY: Step[] = [
  ["08:40", "task_sent", "Айгуль Сарсенова", "Сверить акты с поставщиком", "t1"],
  ["08:52", "task_accepted", "Айгуль Сарсенова", "Сверить акты с поставщиком", "t1"],
  ["09:05", "task_sent", "Марат Жумабаев", "Счёт для ТОО «Арлан»", "t2"],
  ["09:10", "task_sent", "Ерлан Бекетов", "Замеры на объекте", "t3"],
  ["09:15", "task_accepted", "Ерлан Бекетов", "Замеры на объекте", "t3"],
  ["09:30", "task_accepted", "Марат Жумабаев", "Счёт для ТОО «Арлан»", "t2"],
  ["10:00", "announcement", "Нурлан Директор", WORDS, null],
  ["11:20", "task_review", "Айгуль Сарсенова", "Сверить акты с поставщиком", "t1"],
  ["11:45", "task_done", "Айгуль Сарсенова", "Сверить акты с поставщиком", "t1"],
  ["12:10", "points", "Айгуль Сарсенова", "за акты", null, 50],
  ["13:05", "task_review", "Ерлан Бекетов", "Замеры на объекте", "t3"],
  ["13:30", "merch", "Марат Жумабаев", "Термокружка", null],
  ["14:00", "task_sent", "Стас Ким", "Разработать проект по вентиляции", "t4"],
  ["14:10", "task_accepted", "Стас Ким", "Разработать проект по вентиляции", "t4"],
  ["15:00", "event", "", "Планёрка по объекту «Южный»", null],
  ["15:30", "task_done", "Стас Ким", "Разработать проект по вентиляции", "t4"],
  ["15:40", "task_review", "Стас Ким", "Зайти к директору", "t5"],
  ["15:41", "task_done", "Стас Ким", "Зайти к директору", "t5"],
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

/** A time of an Aqtobe day (its number, `aqtobeDay`) as a moment. */
function clockOf(day: number, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  return new Date(day * 86_400_000 - AQTOBE_OFFSET_MS + ((h ?? 0) * 60 + (m ?? 0)) * 60_000);
}

function eventOf(step: Step, at: Date, id: string): TvEvent {
  const [, kind, name, title, task, amount] = step;
  const payload = { name: name || null, title, amount: amount ?? null };
  return { id, kind, created_at: at.toISOString(), payload, payload_guest: payload, task_id: task };
}

export function FeedSandbox({ air, quietDay, theme }: { air: SandboxAir; quietDay: boolean; theme: "dark" | "light" }) {
  // the day is said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox air={air} quietDay={quietDay} theme={theme} /> : null;
}

function Sandbox({ air, quietDay, theme }: { air: SandboxAir; quietDay: boolean; theme: "dark" | "light" }) {
  const [day] = useState(() => aqtobeDay(new Date()));
  // the made-up day stands at 16:40
  const [now, setNow] = useState(() => clockOf(day, "16:40"));
  const [events, setEvents] = useState<TvEvent[]>(() => (quietDay ? [] : DAY.map((step, index) => eventOf(step, clockOf(day, step[0]), `e${index}`))));
  const [played, setPlayed] = useState(0);
  const [read, setRead] = useState(air === "all" ? TEAM.length : 5);
  const [opened, setOpened] = useState<string | null>(null);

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
    const at = new Date(now.getTime() + 60_000);
    setNow(at);
    setEvents((was) => [eventOf(step, at, `n${played}`), ...was]);
    setPlayed((n) => n + 1);
  };

  const cards = (
    <>
      {pin ? (
        <DayEther pin={pin} more={air === "reach" ? 1 : 0} team={TEAM} director loading={false} note={null} now={now} onAnnounce={() => undefined} index={0} />
      ) : (
        <QuietStrip items={[{ key: "ether", icon: Megaphone, ink: "pen", text: "Объявлений сегодня нет", more: "объявить", onPress: () => undefined }]} />
      )}
      <DayFeed events={events} loading={false} failed={false} note={null} now={now} idOf={idOf} taskOf={() => null} onOpenTask={setOpened} etherHrefOf={() => "/desk/ether"} index={0} />
    </>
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
        <span style={{ color: "var(--ink-3)" }}>открыта задача: {opened ?? "—"}</span>
      </div>
      <div className="flex flex-wrap items-start gap-8">
        <div className="day-side" style={{ width: 420 }} data-testid="sandbox-narrow">
          {cards}
        </div>
        <div className="day-side" style={{ width: 860 }} data-testid="sandbox-wide">
          {cards}
        </div>
      </div>
    </div>
  );
}
