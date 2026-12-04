"use client";

import { useLayoutEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";

import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/today.css";
import "@/app/desk/today-band.css";

import { LoadNote } from "@/components/desk/tasks/LoadState";
import type { MomentAct, MomentCounter } from "@/components/desk/tasks/MomentBar";
import { DayMoment } from "@/components/desk/today/day/DayMoment";
import { DayNext, nextUp } from "@/components/desk/today/day/DayNext";
import { meetingNow } from "@/components/desk/today/day/NowBand";
import { DeskPanelProvider, useDeskPanelState } from "@/components/desk/ui/DeskPanel";
import { AQTOBE_OFFSET_MS, aqtobeDay } from "@/lib/ai/time";
import type { CalendarEvent } from "@/lib/calendar/queries";
import type { StatusScreen } from "@/lib/tasks/overview";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import type { Visit, VisitAnswer } from "@/lib/visits/queries";
import { useHydrated } from "@/lib/useHydrated";

export type MomentCase = "calm" | "done" | "warn" | "late" | "act";
export type NextCase = "door" | "door3" | "on" | "soon" | "event" | "due" | "none" | "failed";
export type View = "band" | "moment" | "next";

const MOMENT_LIST: readonly MomentCase[] = ["calm", "done", "warn", "late", "act"];
const NEXT_LIST: readonly NextCase[] = ["door", "door3", "on", "soon", "event", "due", "none", "failed"];

/** The band's cells at the widths the page gives them (the lead's grid, D-250). */
const ROWS: { label: string; moment: number; next: number }[] = [
  { label: "2560 — 744 + 558", moment: 744, next: 558 },
  { label: "1920 — 540 + 395", moment: 540, next: 395 },
  { label: "ноутбук — 560 + 560", moment: 560, next: 560 },
];

/** A time of an Aqtobe day (its number, `aqtobeDay`) as a moment. */
function clockOf(day: number, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  return new Date(day * 86_400_000 - AQTOBE_OFFSET_MS + ((h ?? 0) * 60 + (m ?? 0)) * 60_000);
}

/* ---- the moment ------------------------------------------------------------------------------ */

const counter = (key: string, label: string, value: number): MomentCounter => ({ key, label, value, href: `/dev/today-band?filter=${key}` });

export function momentOf(which: MomentCase, bump: number): { screen: StatusScreen; counters: MomentCounter[]; queue: number; act: MomentAct | null } {
  const base = { segments: [{ key: "working", label: "в работе", count: 6, tone: "ok" as const }], open: 6, nearest: null, closedToday: 2, closedWeek: 9 } satisfies Partial<StatusScreen>;
  const set = (working: number, untaken: number, today: number, overdue: number, held: number) => [
    counter("working", "В работе", working),
    ...(untaken > 0 ? [counter("untaken", "Не приняты", untaken)] : []),
    counter("today", "Сегодня", today),
    counter("overdue", "Просрочено", overdue),
    counter("held", "Отложены", held),
  ];
  if (which === "calm") {
    return {
      screen: { ...base, eyebrow: "Всё идёт по плану", tone: "ok", value: 6 + bump, label: "задач у команды", detail: "решений от вас не ждут" },
      counters: set(6 + bump, 0, 2, 0, 1),
      queue: 0,
      act: null,
    };
  }
  if (which === "done") {
    return {
      screen: { ...base, segments: [], open: 0, eyebrow: "Всё закрыто", tone: "ok", value: null, label: "Открытых задач нет", detail: "", closedToday: 3, closedWeek: 12 },
      counters: set(0, 0, 0, 0, 0),
      queue: 0,
      act: null,
    };
  }
  if (which === "warn") {
    return {
      screen: { ...base, eyebrow: "Ваш ход", tone: "warn", value: 3 + bump, label: "задачи ждут вас", detail: "2 на проверке · 1 просьба о сроке" },
      counters: set(6, 1 + bump, 2, 0, 1),
      queue: 3 + bump,
      act: null,
    };
  }
  if (which === "late") {
    return {
      screen: { ...base, eyebrow: "Ваш ход", tone: "danger", value: 4 + bump, label: "задачи ждут вас", detail: "2 на проверке · 1 вопрос · 1 просрочка — «Узел примыкания кровли», Стас, на 1 день" },
      counters: set(5, 2, 3, 1 + bump, 0),
      queue: 4 + bump,
      act: null,
    };
  }
  return {
    screen: { ...base, eyebrow: "Требует внимания", tone: "warn", value: 1 + bump, label: "задача не принята", detail: "Куаныш · «Заявка на бетон М300» — не принята 47 мин, не открывал с 9:14" },
    counters: set(6, 1, 2, 0, 0),
    queue: 0,
    act: { label: "Напомнить", title: "Напомнить: «Заявка на бетон М300»", onPress: () => undefined },
  };
}

/* ---- the door, the meetings, the deadlines -------------------------------------------------- */

const visit = (id: string, note: string, status: string, created_at: Date, kind = "visitor"): Visit =>
  ({ id, note, status, kind, created_at: created_at.toISOString(), closed_at: null, author: { full_name: "Юлия Секретарь" } }) as unknown as Visit;

const PEOPLE = ["Алексей Сергеевич", "Бекзат Муратов", "Айгуль Сарсенова", "Ерлан Бекетов", "Стас Ким", "Дина Ахметова"];

const meeting = (id: string, title: string, from: Date, minutes: number | null, people: number): CalendarEvent =>
  ({
    id,
    title,
    starts_at: from.toISOString(),
    ends_at: minutes === null ? null : new Date(from.getTime() + minutes * 60_000).toISOString(),
    cancelled_at: null,
    author_id: "p0",
    participants: PEOPLE.slice(0, people).map((full_name, index) => ({ user_id: `p${index}`, status: "going", person: { full_name } })),
  }) as unknown as CalendarEvent;

const task = (id: string, title: string, deadline: Date, who: string, whoId: string): TaskWithPeople =>
  ({ id, title, deadline: deadline.toISOString(), status: "accepted", assignee_id: whoId, assignee: { full_name: who }, author: null }) as unknown as TaskWithPeople;

type NextFixture = { visitors: Visit[]; messages: Visit[]; doorFailed: boolean; doorNote: ReactNode; events: CalendarEvent[]; tasks: TaskWithPeople[]; calendarNote: ReactNode };

export function nextOf(which: NextCase, day: number, now: Date): NextFixture {
  const at = (time: string, shift = 0) => clockOf(day + shift, time);
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
  const smeta = task("t-smeta", "Смета по объекту на Казангапа", at("16:00"), "Бекзат Муратов", "p1");
  const krovlya = task("t-krovlya", "Узел примыкания кровли — пересчитать с новым утеплителем", at("18:00", 1), "Стас Ким", "p4");
  const base: NextFixture = { visitors: [], messages: [], doorFailed: false, doorNote: null, events: [], tasks: [smeta, krovlya], calendarNote: null };
  const stale = <LoadNote state={{ kind: "stale", failedAt: ago(1).getTime(), dataAt: ago(6).getTime() }} failed="" now={now} onRetry={() => undefined} />;
  switch (which) {
    case "door":
      return { ...base, visitors: [visit("v1", "Ринат, подрядчик по кровле", "waiting", ago(4))] };
    case "door3":
      return {
        ...base,
        visitors: [
          visit("v1", "Тимур Нурланов, «АлматыСтрой»", "waiting", ago(1)),
          visit("v2", "Курьер DHL — документы на подпись", "wait", ago(12)),
          visit("v3", "Айдар из банка", "wait", ago(25)),
        ],
        messages: [visit("m1", "Звонил заказчик с Казангапа — перезвоните до 15:00, номер у меня.", "waiting", ago(8), "message")],
        doorNote: stale,
        events: [meeting("e-on", "Планёрка по объекту «Казангапа»", at("14:00"), 60, 4)],
      };
    case "on":
      return { ...base, events: [meeting("e-on", "Планёрка по объекту «Казангапа»", at("14:00"), 60, 4), meeting("e-17", "Созвон с заказчиком", at("17:00"), 30, 3)] };
    case "soon":
      return { ...base, events: [meeting("e-soon", "Заказчик: приёмка этажа", at("14:30"), 60, 4)] };
    case "event":
      return { ...base, tasks: [krovlya], events: [meeting("e-1630", "Созвон с заказчиком по фасаду — облицовка кассетами и бюджет", at("16:30"), 45, 6), meeting("e-fri", "Планёрка", at("09:00", 2), null, 2)] };
    case "due":
      return { ...base, tasks: [krovlya], events: [meeting("e-fri", "Планёрка с прорабами", at("10:00", 2), 60, 5)] };
    case "failed":
      return {
        ...base,
        tasks: [],
        calendarNote: <LoadNote state={{ kind: "failed", offline: false }} failed="Встречи не загрузились" now={now} onRetry={() => undefined} />,
      };
    case "none":
    default:
      return { ...base, tasks: [] };
  }
}

/* ---- the page ------------------------------------------------------------------------------- */

export function BandSandbox(props: { moment: MomentCase; next: NextCase; view: View; panel: boolean; theme: "dark" | "light" }) {
  // the day is said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox {...props} /> : null;
}

function Sandbox({ moment: firstMoment, next: firstNext, view, panel: panelOpen, theme }: { moment: MomentCase; next: NextCase; view: View; panel: boolean; theme: "dark" | "light" }) {
  const [day] = useState(() => aqtobeDay(new Date()));
  // the made-up day stands at 14:12
  const [now] = useState(() => clockOf(day, "14:12"));
  const [whichMoment, setMoment] = useState<MomentCase>(firstMoment);
  const [whichNext, setNext] = useState<NextCase>(firstNext);
  const [bump, setBump] = useState(0);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [opened, setOpened] = useState<string | null>(null);
  const { api } = useDeskPanelState();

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

  // the column stands beside the screen: the Moment's button steps back to a quiet one
  const { claim, release } = api;
  useLayoutEffect(() => {
    if (!panelOpen) return;
    claim("sandbox", "sandbox", () => undefined, "right", "card");
    return () => release("sandbox");
  }, [panelOpen, claim, release]);

  const answer = (visitItem: Visit, value: VisitAnswer) => {
    setOpened(`${visitItem.note} → ${value}`);
    setGone((was) => new Set([...was, visitItem.id]));
  };

  const momentCell = (which: MomentCase) => {
    const m = momentOf(which, which === whichMoment ? bump : 0);
    return <DayMoment screen={m.screen} counters={m.counters} queue={m.queue} act={m.act} />;
  };
  const nextCell = (which: NextCase) => <NextCell which={which} day={day} now={now} gone={gone} onAnswer={answer} onOpenTask={setOpened} />;

  return (
    <DeskPanelProvider value={api}>
      <div className="min-h-dvh" style={{ background: "var(--page)", color: "var(--ink)" }}>
        <main id="desk-main" className="relative isolate p-6">
          <div className="mb-5 flex flex-wrap items-center gap-2 text-[13px]" data-testid="sandbox-controls">
            {MOMENT_LIST.map((key) => (
              <Pick key={key} on={whichMoment === key} onClick={() => setMoment(key)} testId={`m-${key}`}>
                {key}
              </Pick>
            ))}
            <Pick on={false} onClick={() => setBump((n) => n + 1)} testId="bump">
              +1
            </Pick>
            <span style={{ width: 16 }} />
            {NEXT_LIST.map((key) => (
              <Pick
                key={key}
                on={whichNext === key}
                onClick={() => {
                  setNext(key);
                  setGone(new Set());
                }}
                testId={`n-${key}`}
              >
                {key}
              </Pick>
            ))}
            <span style={{ color: "var(--ink-3)" }}>последнее: {opened ?? "—"}</span>
          </div>

          {view === "band" ? (
            <div className="flex flex-col gap-8">
              {ROWS.map((row) => (
                <Row key={row.label} label={row.label}>
                  <Band columns={[row.moment, row.next]}>
                    {momentCell(whichMoment)}
                    {nextCell(whichNext)}
                  </Band>
                </Row>
              ))}
              <Row label="одна колонка — 1000">
                <div className="flex flex-col gap-4" style={{ width: 1000 }}>
                  <Band columns={[1000]}>{momentCell(whichMoment)}</Band>
                  <Band columns={[1000]}>{nextCell(whichNext)}</Band>
                </div>
              </Row>
            </div>
          ) : view === "moment" ? (
            <div className="flex flex-col gap-6">
              {MOMENT_LIST.map((key) => (
                <Row key={key} label={key}>
                  <Band columns={[744, 540, 440, 1000]}>
                    {momentCell(key)}
                    {momentCell(key)}
                    {momentCell(key)}
                    {momentCell(key)}
                  </Band>
                </Row>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {NEXT_LIST.map((key) => (
                <Row key={key} label={key}>
                  <Band columns={[558, 395, 560]}>
                    {nextCell(key)}
                    {nextCell(key)}
                    {nextCell(key)}
                  </Band>
                </Row>
              ))}
            </div>
          )}
        </main>
      </div>
    </DeskPanelProvider>
  );
}

function NextCell({ which, day, now, gone, onAnswer, onOpenTask }: { which: NextCase; day: number; now: Date; gone: ReadonlySet<string>; onAnswer: (visit: Visit, answer: VisitAnswer) => void; onOpenTask: (id: string) => void }) {
  const fixture = useMemo(() => nextOf(which, day, now), [which, day, now]);
  const visitors = fixture.visitors.filter((item) => !gone.has(item.id));
  const messages = fixture.messages.filter((item) => !gone.has(item.id));
  const current = fixture.calendarNote ? null : meetingNow(fixture.events, now);
  const upcoming = nextUp(fixture.events, fixture.tasks, now, current);
  return (
    <DayNext
      visitors={visitors}
      messages={messages}
      onAnswer={onAnswer}
      busyId={null}
      doorNote={fixture.doorNote}
      doorFailed={fixture.doorFailed}
      meeting={current}
      upcoming={upcoming}
      calendarNote={which === "failed" ? fixture.calendarNote : null}
      now={now}
      onOpenTask={onOpenTask}
    />
  );
}

/** A row of the band: its cells at fixed widths, as tall as the band (the keypad's height on the real page). */
function Band({ columns, children }: { columns: number[]; children: ReactNode }) {
  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: columns.map((width) => `${width}px`).join(" "), gridAutoRows: "minmax(244px, auto)" } as CSSProperties}>
      {(Array.isArray(children) ? children : [children]).map((child, index) => (
        <div key={index} className="day-cell min-w-0">
          {child}
        </div>
      ))}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <p className="text-[12px]" style={{ color: "var(--ink-3)" }}>
        {label}
      </p>
      {children}
    </section>
  );
}

function Pick({ on, onClick, testId, children }: { on: boolean; onClick: () => void; testId: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-[8px] px-3 py-1.5"
      style={{ background: on ? "var(--pen)" : "var(--hover)", color: on ? "var(--sheet)" : "var(--ink)" }}
      data-testid={`sandbox-${testId}`}
    >
      {children}
    </button>
  );
}
