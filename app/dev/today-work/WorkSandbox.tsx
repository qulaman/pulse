"use client";

import { useEffect, useLayoutEffect, useMemo, useState, type MouseEvent } from "react";

import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/today.css";
import "@/app/desk/today-work.css";

import { Attention, Decisions, JustSent, Overdue, Working, type ExtraDecision, type WatchItem } from "@/components/desk/today/TodayParts";
import type { MenuItem } from "@/components/desk/ui/Menu";
import { cursorStep, rowMoves, type Move } from "@/lib/desk/tasks";
import type { BoardTask } from "@/lib/pulse/board";
import type { DeskItem, DeskReason } from "@/lib/tasks/desk";

/** The sandbox's moment: 14:30 in Aqtobe. Every line is said against it. */
export const NOW = new Date("2026-12-03T09:30:00Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const ahead = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString();

let seq = 0;
export function task(id: string, title: string, person: string, more: Partial<BoardTask> = {}): BoardTask {
  seq += 1;
  return {
    id,
    title,
    status: "accepted",
    deadline: ahead(60 * 26),
    created_at: ago(60 * 5 + seq),
    scheduled_send_at: null,
    completed_at: null,
    closed_at: null,
    updated_at: ago(30),
    assignee_id: `p-${id}`,
    author_id: "p-boss",
    assignee: { full_name: person },
    author: { full_name: "Ерлан Сапаров" },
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

export const DECISIONS: DeskItem[] = [
  {
    reason: "review",
    task: task("d1", "Смета по объекту на Казангапа", "Бекзат Кайратов", {
      status: "pending_review",
      completed_at: ago(12),
      last_message: { id: "m1", content: "всё во вложении, проверьте раздел 4", type: "photo", sender_id: "p-d1", seq: 3, created_at: ago(12) },
    }),
  },
  {
    reason: "review",
    task: task("d2", "Акт сверки с поставщиком за ноябрь — подписать и отсканировать оба экземпляра", "Айгуль Сарсенова", {
      status: "pending_review",
      deadline: ago(60 * 20),
      completed_at: ago(55),
    }),
  },
  {
    reason: "time",
    task: task("d3", "Планировка второго этажа", "Жулдыз Ахметжанова", {
      time_request: { id: "r1", proposed: ahead(60 * 50), words: "жду обмеры от геодезистов", at: ago(25), senderId: "p-d3" },
    }),
  },
  {
    reason: "question",
    task: task("d4", "Акт скрытых работ", "Димаш Оспанов", { question: "Подписываем без геодезии?", question_at: ago(14) }),
  },
  {
    reason: "declined",
    task: task("d5", "Узел примыкания кровли", "Стас Ким", {
      status: "declined",
      decline_reason: "нет доступа на объект до понедельника",
      suggestion: { id: "p-x", name: "Алексей Смирнов" },
      closed_at: ago(40),
    }),
  },
  {
    reason: "declined",
    task: task("d6", "Замеры на объекте «Южный»", "Ерлан Бекетов", { status: "declined", decline_reason: "уехал в Актау", closed_at: ago(90) }),
  },
];

export const EXTRAS: ExtraDecision[] = [
  {
    key: "dispute:1",
    kind: "dispute",
    name: "Марат Жумабаев",
    title: "Оспаривает −20 · опоздание на планёрку",
    line: "«Я был на объекте с 8 утра» · 2 ч назад",
    href: "/desk/rating",
    moves: [
      { key: "keep", label: "Оставить", main: false, busy: false, onPress: () => undefined },
      { key: "refund", label: "Вернуть 20", main: true, busy: false, onPress: () => undefined },
    ],
  },
  {
    key: "order:1",
    kind: "order",
    name: "Дина Ахметова",
    title: "Термокружка",
    line: "заказ за 150 очков · 1 ч назад",
    href: "/desk/shop",
    moves: [{ key: "deliver", label: "Выдать", main: true, busy: false, onPress: () => undefined }],
  },
];

export const WATCH: WatchItem[] = [
  { reason: "unaccepted", task: task("a1", "Заявка на бетон М300 на пятницу", "Куаныш Ержанов", { status: "sent", created_at: ago(47) }) },
  { reason: "no_push", task: task("a2", "Счёт подрядчику до обеда", "Светлана Ким") },
  { reason: "soon", task: task("a3", "Отчёт по снабжению", "Ольга Ли", { deadline: ahead(40) }) },
];
export const TEL: Record<string, string> = { a2: "+7 701 555 12 34" };

export const LATE: DeskItem[] = [
  { reason: "overdue", task: task("l1", "Узел примыкания кровли — согласовать с проектировщиком", "Стас Ким", { deadline: ago(60 * 27), nudged_at: ago(10) }) },
  { reason: "overdue", task: task("l2", "Сверка актов", "Алексей Смирнов", { deadline: ago(40) }) },
];

export const SENT = [
  task("s1", "Счёт подрядчику на кровлю", "Светлана Ким", { status: "sent", created_at: ago(25) }),
  task("s2", "Позвонить в банк по аккредитиву", "Тимур Оспанов", { status: "accepted", created_at: ago(8) }),
];

/** «В работе» (D-251): taken work, the nearest deadline first, none last — as the screen orders it. Thursday 14:30. */
export const WORKING = [
  task("w1", "Договор с субподрядчиком на электрику — согласовать с юристом", "Айгуль Сарсенова", { deadline: ahead(90) }),
  task("w2", "Сверка остатков на складе", "Куаныш Ержанов", { deadline: ahead(210), status: "rework" }),
  task("w3", "Подготовить смету по объекту «Южный»", "Бекзат Кайратов", { deadline: ahead(60 * 21 + 30) }),
  task("w4", "Пропуска для бригады на понедельник", "Жулдыз Ахметжанова", { deadline: ahead(60 * 27 + 30) }),
  task("w5", "Отчёт по снабжению за ноябрь", "Ольга Ли", { deadline: ahead(60 * 91 + 30) }),
  task("w6", "График отпусков на январь", "Дина Ахметова", { deadline: ahead(60 * 291 + 30) }),
  task("w7", "Заказать бетон М300 на пятницу", "Димаш Оспанов", { deadline: null, priority: "high" } as Partial<BoardTask>),
  task("w8", "Разобрать архив чертежей", "Стас Ким", { deadline: null }),
];

const NEW_DECISION: DeskItem = { reason: "question" as DeskReason, task: task("d0", "Пропуск на объект для субподрядчика", "Руслан Ибраев", { question: "На сколько человек заказывать?", question_at: ago(2) }) };

export function WorkSandbox({ widths, quiet, theme, cursor, open, limit }: { widths: number[]; quiet: boolean; theme: "dark" | "light"; cursor: string; open: string; limit: number }) {
  const [decisions, setDecisions] = useState<DeskItem[]>(quiet ? [] : DECISIONS);
  const [openId, setOpenId] = useState<string | null>(quiet ? null : open || null);
  const [cursorId, setCursorId] = useState<string | null>(quiet ? null : cursor || null);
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

  const late = useMemo(() => (quiet ? [] : LATE), [quiet]);
  const ids = useMemo(() => [...decisions.slice(0, limit), ...late].map((item) => item.task.id), [decisions, late, limit]);

  // the screen's J/K: the cursor over the decisions and the late ones, brought into view as /desk/today does
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea")) return;
      const step = event.code === "KeyJ" ? 1 : event.code === "KeyK" ? -1 : 0;
      if (step === 0) return;
      const next = cursorStep(ids, cursorId, step);
      if (!next) return;
      setCursorId(next);
      document.querySelector(`[data-row-key="${CSS.escape(next)}"]`)?.scrollIntoView({ block: "nearest" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ids, cursorId]);

  const movesOf = (item: DeskItem): Move[] => rowMoves(item.task, item.reason, { request: item.task.time_request, suggestion: item.task.suggestion, nudgedAt: item.task.nudged_at }, NOW);
  const onMove = (move: Move, item: DeskItem) => {
    setCursorId(item.task.id);
    setSaid(`${move.action}: ${item.task.id}`);
  };
  const menuOf = (item: DeskItem): MenuItem[] => [
    { key: "open", label: "Открыть", onSelect: () => setOpenId(item.task.id) },
    { key: "edit", label: "Изменить", hint: "E", onSelect: () => setSaid(`edit: ${item.task.id}`) },
  ];
  const onMenu = (item: { task: { id: string } } | BoardTask, event: MouseEvent) => {
    event.preventDefault();
    setSaid(`menu: ${"task" in item ? item.task.id : item.id}`);
  };
  const onOpen = (id: string) => {
    setCursorId(id);
    setOpenId(id);
    setSaid(`open: ${id}`);
  };

  const lists = (
    <>
      <Decisions
        items={decisions}
        limit={limit}
        openId={openId}
        cursorId={cursorId}
        movesOf={movesOf}
        onMove={onMove}
        onOpen={onOpen}
        menuOf={menuOf}
        onMenu={onMenu}
        now={NOW}
        drafts={new Set(["d4", "l2"])}
        extras={quiet ? [] : EXTRAS}
        failed={false}
        extrasNote={null}
        extrasUnknown={false}
        watching={false}
      />
      <Attention
        items={quiet ? [] : WATCH}
        departments={quiet ? null : { text: "В отделах: 2 просрочены больше 2 дней", href: "/desk/tasks?tab=departments" }}
        openId={openId}
        moveOf={(item) => rowMoves(item.task, null, { nudgedAt: item.task.nudged_at }, NOW)[0] ?? null}
        telOf={(item) => TEL[item.task.id] ?? null}
        onMove={(move, pressed) => setSaid(`${move.action}: ${pressed.id}`)}
        onOpen={onOpen}
        menuOf={() => []}
        onMenu={onMenu}
        now={NOW}
      />
      <Overdue items={late} openId={openId} cursorId={cursorId} movesOf={movesOf} onMove={onMove} onOpen={onOpen} menuOf={menuOf} onMenu={onMenu} now={NOW} drafts={new Set(["l2"])} />
      <JustSent tasks={quiet ? [] : SENT} now={NOW} onOpen={onOpen} openId={openId} />
      <Working
        tasks={WORKING}
        total={quiet ? WORKING.length : WORKING.length + 3}
        openId={openId}
        onOpen={onOpen}
        menuOf={(one) => [{ key: "open", label: "Открыть", onSelect: () => setOpenId(one.id) }]}
        onMenu={(one, event) => {
          event.preventDefault();
          setSaid(`menu: ${one.id}`);
        }}
        now={NOW}
      />
    </>
  );

  return (
    // the desk's body never scrolls: its work area does (#desk-main) — so does this box
    <div className="h-dvh overflow-y-auto p-6" style={{ background: "var(--page)", color: "var(--ink)" }} data-testid="sandbox-scroller">
      <div className="mb-4 flex flex-wrap items-center gap-2 text-[13px]">
        <button type="button" className="rounded-[8px] px-3 py-1.5" style={{ background: "var(--hover)" }} onClick={() => setDecisions((was) => [NEW_DECISION, ...was.filter((item) => item.task.id !== "d0")])} data-testid="sandbox-add">
          + решение
        </button>
        <button type="button" className="rounded-[8px] px-3 py-1.5" style={{ background: "var(--hover)" }} onClick={() => setDecisions((was) => was.slice(1))} data-testid="sandbox-drop">
          − первое
        </button>
        <span style={{ color: "var(--ink-3)" }} data-testid="sandbox-said">
          открыта: {openId ?? "—"} · курсор: {cursorId ?? "—"} · {said}
        </span>
      </div>
      <div className="flex flex-wrap items-start gap-8">
        {widths.map((width) => (
          <div key={width} className="flex flex-col gap-4" style={{ width }} data-testid={`sandbox-${width}`}>
            <span className="text-[12px]" style={{ color: "var(--ink-3)" }}>
              {width} px
            </span>
            {lists}
          </div>
        ))}
      </div>
    </div>
  );
}
