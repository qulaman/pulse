"use client";

import { useLayoutEffect, type MouseEvent } from "react";

import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/today.css";
import "@/app/desk/today-work.css";

import { Attention, Decisions, JustSent, Overdue, Working, type WatchItem } from "@/components/desk/today/TodayParts";
import type { MenuItem } from "@/components/desk/ui/Menu";
import { CrewCircle } from "@/components/pulse/CrewCircle";
import { relayStage, rowMoves, todayCounts, type Move } from "@/lib/desk/tasks";
import { lookOf, wordOf } from "@/lib/idle/look";
import { crewRowOf, tasksOf, withRelay } from "@/lib/idle/people";
import { initialsOf } from "@/lib/people/names";
import type { BoardTask } from "@/lib/pulse/board";
import { doerStatus } from "@/lib/tasks/department";
import type { DeskItem, DeskReason } from "@/lib/tasks/desk";
import { directorScreen } from "@/lib/tasks/overview";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import type { TaskStatus } from "@/lib/tasks/status-text";

/** The sandbox's moment: 14:30 in Aqtobe. Every line is said against it. */
const NOW = new Date("2026-12-10T09:30:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const ahead = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString();
const BOSS = "p-boss";

function task(id: string, title: string, holder: string, more: Partial<BoardTask> = {}): BoardTask {
  return {
    id,
    title,
    status: "accepted",
    deadline: ahead(60 * 26),
    created_at: ago(60 * 5),
    scheduled_send_at: null,
    completed_at: null,
    closed_at: null,
    updated_at: ago(30),
    assignee_id: `p-${id}`,
    author_id: BOSS,
    assignee: { full_name: holder },
    author: { full_name: "Аян Сапаров" },
    above_status: null,
    above_lane: null,
    question: null,
    question_id: null,
    question_at: null,
    decline_reason: null,
    time_request: null,
    suggestion: null,
    nudged_at: null,
    partial: false,
    last_message: null,
    seen_seq: 0,
    ...more,
  } as unknown as BoardTask;
}

/** Each order's live subtask: who does it below its holder and at which step (D-269). */
const DOER: Record<string, { status: TaskStatus; assignee: { full_name: string } }> = {
  d1: { status: "accepted", assignee: { full_name: "Ерлан Бекмуханов" } },
  a1: { status: "sent", assignee: { full_name: "Дана Жумабаева" } },
  a2: { status: "accepted", assignee: { full_name: "Стас Ковалев" } },
  l1: { status: "accepted", assignee: { full_name: "Стас Ковалев" } },
  l2: { status: "sent", assignee: { full_name: "Айгуль Сейтказиева" } },
  s1: { status: "sent", assignee: { full_name: "Бекзат Алиев" } },
  w1: { status: "sent", assignee: { full_name: "Ерлан Бекмуханов" } },
  w2: { status: "accepted", assignee: { full_name: "Стас Ковалев" } },
  w3: { status: "rework", assignee: { full_name: "Айгуль Сейтказиева" } },
  w4: { status: "pending_review", assignee: { full_name: "Бекзат Алиев" } },
  w5: { status: "declined", assignee: { full_name: "Дана Жумабаева" } },
};

const DECISIONS: DeskItem[] = [
  { reason: "time", task: task("d1", "Каталог для «Достык» на январь", "Марат Оспанов", { time_request: { id: "r1", proposed: ahead(60 * 50), words: "Ерлан ждёт образцы", at: ago(25), senderId: "p-d1" } as BoardTask["time_request"] }) },
  { reason: "question", task: task("d2", "Акт скрытых работ", "Димаш Оспанов", { question: "Подписываем без геодезии?", question_at: ago(14) }) },
];
const WATCH: WatchItem[] = [
  { reason: "no_push", task: task("a1", "Обновить прайс опта", "Мади Каримов") },
  // the moment between a head's «Делегировать» and his own acceptance reaching the board: the order
  // still «sent», its subtask already live
  { reason: "unaccepted", task: task("a2", "Заявка на бетон М300 на пятницу", "Марат Оспанов", { status: "sent", created_at: ago(47) }) },
];
const LATE: DeskItem[] = [
  { reason: "overdue", task: task("l1", "Сдать кассовую книгу филиала", "Ербол Нурланов", { deadline: ago(60 * 3) }) },
  { reason: "overdue", task: task("l2", "Отгрузить заказ 1184 до обеда", "Марат Оспанов", { deadline: ago(40) }) },
  { reason: "overdue", task: task("l3", "Сверка актов", "Алексей Смирнов", { deadline: ago(70) }) },
];
const SENT = [task("s1", "Инвентаризация витрины", "Ербол Нурланов", { created_at: ago(12) }), task("s2", "Позвонить в банк по аккредитиву", "Тимур Оспанов", { status: "sent", created_at: ago(8) })];
/** «В работе»: the five steps of an order passed down, and one that is not. */
const WORKING = [
  task("w1", "Развесить плакаты акции", "Ербол Нурланов", { deadline: ahead(90) }),
  task("w2", "Стенд к строительной выставке", "Марат Оспанов", { deadline: ahead(210) }),
  task("w3", "Переклеить ценники на новую коллекцию", "Ербол Нурланов", { deadline: ahead(60 * 21) }),
  task("w4", "Помыть витрины к открытию", "Ербол Нурланов", { deadline: ahead(60 * 27) }),
  task("w5", "Заменить вывеску над входом", "Мади Каримов", { deadline: ahead(60 * 50) }),
  task("w6", "Пропуска для бригады на понедельник", "Жулдыз Ахметжанова", { deadline: ahead(60 * 75) }),
];

const relayOf = (one: TaskWithPeople) => relayStage(one, DOER[one.id], BOSS, NOW);

/**
 * «Люди» over the same orders, as `TodayScreen` builds its circles: `crewRowOf` → `withRelay` →
 * `tasksOf` → `lookOf` — a holder of an order passed down lit in «Делегирована», his loudest task's
 * words under the circle.
 */
function Circles() {
  const all: BoardTask[] = [...DECISIONS.map((item) => item.task), ...WATCH.map((item) => item.task), ...LATE.map((item) => item.task), ...SENT, ...WORKING];
  const crew = tasksOf(
    all.map((one) => withRelay(crewRowOf(one, BOSS), one, DOER[one.id])),
    NOW.getTime(),
  );
  const holders = [...new Set(all.map((one) => one.assignee_id))];
  return (
    <div className="flex flex-wrap gap-5" data-testid="sandbox-circles">
      {holders.map((id) => {
        const tasks = (crew[id] ?? []).filter((one) => one.status !== "done");
        const look = lookOf(tasks);
        const name = all.find((one) => one.assignee_id === id)?.assignee?.full_name ?? "";
        return (
          <div key={id} className="flex w-[120px] flex-col items-center gap-1 text-center" data-relay-circle={look.lead?.relay ? "" : undefined}>
            <CrewCircle id={id} initials={initialsOf(name)} size={56} look={look} />
            <span className="text-[13px] leading-4" style={{ color: "var(--ink)" }}>
              {name.split(" ")[0]}
            </span>
            <span className="text-[11px] leading-[14px]" style={{ color: "var(--ink-3)" }}>
              {look.lead ? wordOf(look.lead) : "—"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * «Момент» over the same orders, by the rules of the screen (`TodayScreen`): `directorScreen` with the
 * live subtasks and `todayCounts` by `doerStatus` — and, beside it, what the order's own status alone
 * would say, so a difference is seen at once.
 */
function MomentLine() {
  const all: BoardTask[] = [...DECISIONS.map((item) => item.task), ...WATCH.map((item) => item.task), ...LATE.map((item) => item.task), ...SENT, ...WORKING];
  const reasons = new Map<string, DeskReason>([...DECISIONS, ...LATE].map((item) => [item.task.id, item.reason]));
  const doers = new Map(Object.entries(DOER));
  const noPush = new Set(WATCH.map((item) => item.task.assignee_id));
  const say = (by: "doer" | "own") => {
    const statusOf = (one: BoardTask) => (by === "doer" ? doerStatus(one, doers.get(one.id)) : one.status);
    const screen = directorScreen(all, reasons, NOW, { noPush, doers: by === "doer" ? doers : undefined });
    const counts = todayCounts(all, all, reasons, statusOf, NOW);
    const bar = screen.segments.map((segment) => `${segment.count} ${segment.label}`).join(", ");
    const watch = (screen.attention?.items ?? []).map((item) => `${item.id}:${item.reason}`).join(" ") || "—";
    return `${screen.value} ${screen.label} · ${screen.detail} | полоса: ${bar} | В работе ${counts.working} · Не приняты ${counts.untaken} · Просрочено ${counts.overdue} | внимание: ${watch}`;
  };
  return (
    <div className="flex flex-col gap-1 text-[12px]" style={{ color: "var(--ink-2)" }}>
      <span data-testid="sandbox-moment">по исполнителю (экран): {say("doer")}</span>
      <span data-testid="sandbox-moment-own" style={{ color: "var(--ink-3)" }}>
        по своему статусу: {say("own")}
      </span>
    </div>
  );
}
const noMenu = (): MenuItem[] => [];
const noop = (_: unknown, event?: MouseEvent) => event?.preventDefault();

/**
 * The director's «Сегодня» lists with orders his heads passed down (D-269): «Делегирована · Ерлан · в
 * работе» on every card, all five steps in «В работе», a late one red. Dev only; nothing is read or written.
 */
export function RelaySandbox({ width, theme }: { width: number; theme: "dark" | "light" }) {
  // the desk's look on <html>, as DESK_SHEET_SCRIPT puts it on /desk
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.surface = "desk";
    root.dataset.graphite = "";
    root.dataset.deskTheme = theme;
    return () => {
      delete root.dataset.surface;
      delete root.dataset.graphite;
      delete root.dataset.deskTheme;
    };
  }, [theme]);

  const movesOf = (item: DeskItem): Move[] => rowMoves(item.task, item.reason, { request: item.task.time_request, suggestion: item.task.suggestion, nudgedAt: item.task.nudged_at }, NOW);
  return (
    <div className="h-dvh overflow-y-auto p-6" style={{ background: "var(--page)", color: "var(--ink)" }} data-testid="sandbox-scroller">
      <div className="flex flex-col gap-4" style={{ width }} data-testid="sandbox-relay">
        <MomentLine />
        <Circles />
        <Decisions
          items={DECISIONS}
          limit={5}
          openId={null}
          cursorId={null}
          movesOf={movesOf}
          onMove={() => undefined}
          onOpen={() => undefined}
          menuOf={noMenu}
          onMenu={noop}
          now={NOW}
          drafts={new Set()}
          extras={[]}
          failed={false}
          extrasNote={null}
          extrasUnknown={false}
          watching
          relayOf={relayOf}
        />
        <Attention items={WATCH} openId={null} moveOf={(item) => rowMoves(item.task, null, { nudgedAt: item.task.nudged_at }, NOW)[0] ?? null} onMove={() => undefined} onOpen={() => undefined} menuOf={noMenu} onMenu={noop} now={NOW} relayOf={relayOf} />
        <Overdue items={LATE} openId={null} cursorId={null} movesOf={movesOf} onMove={() => undefined} onOpen={() => undefined} menuOf={noMenu} onMenu={noop} now={NOW} drafts={new Set()} relayOf={relayOf} />
        <JustSent tasks={SENT} now={NOW} onOpen={() => undefined} openId={null} relayOf={relayOf} />
        <Working tasks={WORKING} total={WORKING.length} openId={null} onOpen={() => undefined} menuOf={noMenu} onMenu={noop} now={NOW} relayOf={relayOf} />
      </div>
    </div>
  );
}
