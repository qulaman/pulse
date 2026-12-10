"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";

import { TaskDetail } from "@/components/tasks/detail/TaskDetail";
import { GiveSheet } from "@/components/tasks/give/GiveSheet";
import { DirectorTasksView } from "@/components/tasks/list/DirectorTasksView";
import { EmployeeTasksView } from "@/components/tasks/list/EmployeeTasksView";
import { HeadSwitch } from "@/components/tasks/list/HeadSwitch";
import { toast } from "@/components/ui/Toast";
import { rosterKey } from "@/lib/people/roster";
import type { BoardTask } from "@/lib/pulse/board";
import { delegatesByParent, type HeadTree, type Reach } from "@/lib/tasks/department";
import { awayNotice, decisionsOf, departmentLane, standInsOf, type HeadView } from "@/lib/tasks/head-view";
import type { TaskActions } from "@/lib/tasks/mutations";
import { taskKeys, type Me, type TaskMessage, type TaskWithPeople } from "@/lib/tasks/queries";
import type { TaskStatus } from "@/lib/tasks/status-text";

import { CAST, ROSTER } from "../fixtures/people";
import { DIRECTOR, messagesFor } from "../tasks/fixtures";

/**
 * A head of a department on fixtures (D-222, D-223): the task's own screen in every state of a task
 * passed down, and «Дела» with its «Мои дела · Отдел». Марат heads «Продажи», Мади and Айгуль are
 * his people. Nothing reaches the network: the actions change the fixtures in memory.
 */

const HOUR = 3_600_000;
const at = (hours: number | null) => (hours === null ? null : new Date(Date.now() + hours * HOUR).toISOString());

const MARAT: Me = { userId: CAST.marat.id, companyId: "company", role: "manager", isActive: true, fullName: CAST.marat.full_name };
const MADI: Me = { userId: CAST.madi.id, companyId: "company", role: "employee", isActive: true, fullName: CAST.madi.full_name };
const BOSS: Me = { userId: DIRECTOR.id, companyId: "company", role: "director", isActive: true, fullName: DIRECTOR.name };
const REACH: Reach = { people: new Set([CAST.madi.id, CAST.aigul.id, CAST.erlan.id]), departments: new Set(["dept-sales", "dept-opt"]) };
/** «Продажи» (Марат) › «Опт» (Ерлан): the group's work calls its own head (D-224). */
const TREE: HeadTree = {
  departments: [
    { id: "dept-sales", head_id: CAST.marat.id, parent_id: null },
    { id: "dept-opt", head_id: CAST.erlan.id, parent_id: "dept-sales" },
  ],
};
/** Open questions of «Дела → Отдел»: one in Марат's department, one in the group. */
const QUESTION: Record<string, string> = { "d-question": "В каком формате свести — по дилерам или по городам?", "g-question": "Скидку считать от прайса или от прошлой цены?" };

type Who = "marat" | "madi" | "aigul" | "erlan" | "director";
const NAME: Record<Who, string> = { marat: CAST.marat.full_name, madi: CAST.madi.full_name, aigul: CAST.aigul.full_name, erlan: CAST.erlan.full_name, director: DIRECTOR.name };
const ID: Record<Who, string> = { marat: CAST.marat.id, madi: CAST.madi.id, aigul: CAST.aigul.id, erlan: CAST.erlan.id, director: DIRECTOR.id };

function task(id: string, f: { title: string; by: Who; to: Who; status: TaskStatus; dept?: string | null; from?: string | null; deadline?: number | null; created?: number; accepted?: number; completed?: number; closed?: number; audio?: boolean }): TaskWithPeople {
  const created = at(f.created ?? -4) as string;
  return {
    id,
    company_id: "company",
    author_id: ID[f.by],
    assignee_id: ID[f.to],
    department_id: f.dept ?? null,
    delegated_from: f.from ?? null,
    parent_task_id: null,
    passed_to: null,
    passed: null,
    group_id: null,
    title: f.title,
    body: null,
    status: f.status,
    priority: "normal",
    deadline: at(f.deadline === undefined ? 30 : f.deadline),
    created_at: created,
    updated_at: created,
    accepted_at: f.accepted === undefined ? null : at(f.accepted),
    completed_at: f.completed === undefined ? null : at(f.completed),
    closed_at: f.closed === undefined ? null : at(f.closed),
    scheduled_send_at: null,
    source: f.audio ? "voice" : "typed",
    source_audio_path: f.audio ? "u-director/2026/11/kp.m4a" : null,
    source_transcript: f.audio ? "Марат, подготовь КП для Казцинка с доставкой до Риддера до пятницы" : null,
    recurrence_rule_id: null,
    assignee: { full_name: NAME[f.to] },
    author: { full_name: NAME[f.by] },
  } as unknown as TaskWithPeople;
}

const KP = "КП для «Казцинка» с доставкой до Риддера";

/** Each state of the task's screen the wave asks for, by name. */
function caseOf(name: string): { me: Me; task: TaskWithPeople; subtasks: TaskWithPeople[]; extra?: (task: TaskWithPeople) => TaskMessage[]; caption: string; onPhone?: TaskWithPeople } {
  const parent = (status: TaskStatus, accepted?: number) => task("h-parent", { title: KP, by: "director", to: "marat", status, accepted, audio: true });
  const child = (status: TaskStatus, change: { completed?: number; closed?: number } = {}) =>
    task("h-child", { title: KP, by: "marat", to: "madi", status, dept: "dept-sales", from: "h-parent", created: -2, accepted: status === "sent" ? undefined : -1.5, audio: true, ...change });
  // the doer's subtask their head accepted (D-269): where the order above stands, as SQL keeps it on the row
  const accepted = (above: TaskStatus | null) => ({ ...child("done", { completed: -0.6, closed: -0.4 }), above_status: above, above_lane: above ? "director" : null }) as TaskWithPeople;
  switch (name) {
    // «Делегирована» (D-269): the five steps of the subtask, read by the holder and by the director
    case "head-untaken":
      return { me: MARAT, task: parent("accepted", -3), subtasks: [child("sent")], caption: "Делегирована — Мади ещё не принял (держатель)" };
    case "head-rework":
      return { me: MARAT, task: parent("accepted", -3), subtasks: [child("rework")], caption: "Делегирована — Мади на доработке (держатель)" };
    case "director-untaken":
      return { me: BOSS, task: parent("accepted", -3), subtasks: [child("sent")], caption: "Директор: делегирована — ждёт принятия" };
    case "director-rework":
      return { me: BOSS, task: parent("accepted", -3), subtasks: [child("rework")], caption: "Директор: делегирована — на доработке" };
    case "director-handed":
      return { me: BOSS, task: parent("accepted", -3), subtasks: [child("pending_review", { completed: -0.3 })], caption: "Директор: делегирована — сдано, проверяет Марат" };
    case "director-refused":
      return { me: BOSS, task: parent("accepted", -3), subtasks: [child("declined", { closed: -0.5 })], caption: "Директор: делегирована — отказ, решает Марат" };
    case "director-late":
      return { me: BOSS, task: { ...parent("accepted", -3), deadline: at(-2) }, subtasks: [child("accepted")], caption: "Директор: делегирована и просрочена — красным" };
    // the doer looking up (D-269, table 1.2): handed in, accepted by the head, the order sent back, the chain settled
    case "child-handed":
      return { me: MADI, task: child("pending_review", { completed: -0.3 }), subtasks: [], caption: "Исполнитель: сдал — ждёт проверки руководителя" };
    case "child-above":
      return { me: MADI, task: accepted("pending_review"), subtasks: [], caption: "Исполнитель: руководитель принял — ждёт проверки директора" };
    case "child-returned":
      return { me: MADI, task: accepted("rework"), subtasks: [], caption: "Исполнитель: директор вернул поручение — возвращена на доработку" };
    case "child-settled":
      return { me: MADI, task: accepted(null), subtasks: [], caption: "Исполнитель: директор принял — готово" };
    case "head-passed":
      return { me: MARAT, task: parent("accepted", -3), subtasks: [child("accepted")], caption: "Поручение директора у руководителя — делегировано Мади" };
    case "head-delegated-in":
      // delegated, taken and handed in: the three times on the path (D-226)
      return { me: MARAT, task: parent("accepted", -3), subtasks: [child("pending_review", { completed: -0.3 })], caption: "Делегировано — Мади принял и сдал: три времени в пути" };
    case "head-gave-away":
      // «Передать»: the task left Марат for Айгуль (D-226)
      return {
        me: MARAT,
        task: { ...parent("accepted", -3), status: "revoked", passed_to: CAST.aigul.id, passed: { full_name: CAST.aigul.full_name }, closed_at: at(-1) } as TaskWithPeople,
        subtasks: [],
        extra: (t) => [system(t.id, "Передана: " + CAST.aigul.full_name, { reassigned_to: "h-copy", assignee_id: CAST.aigul.id }, CAST.marat, -1)],
        caption: "Передано Айгуль — задача ушла от руководителя",
      };
    case "pass-copy":
      return {
        me: { userId: CAST.aigul.id, companyId: "company", role: "employee", isActive: true, fullName: CAST.aigul.full_name },
        task: task("h-copy", { title: KP, by: "director", to: "aigul", status: "sent", created: -1, audio: true }),
        subtasks: [],
        extra: (t) => [system(t.id, "Передал " + CAST.marat.full_name.split(" ")[0], { passed_from: "h-parent", from_assignee_id: CAST.marat.id }, CAST.marat, -1)],
        caption: "Переданная задача у нового исполнителя — «передано от Марата»",
      };
    case "head-refused":
      return { me: MARAT, task: parent("accepted", -3), subtasks: [child("declined", { closed: -0.5 })], caption: "Подзадача отклонена — решение руководителя" };
    case "child-holder":
      return { me: MADI, task: child("sent"), subtasks: [], caption: "Подзадача у исполнителя — «от Марата», голос директора" };
    case "child-review":
      // the task it came from is on the phone, held by Марат and in work: the accept sends it up
      return { me: MARAT, task: child("pending_review", { completed: -0.3 }), subtasks: [], caption: "Сданная подзадача у руководителя — «Принять» отправит директору", onPhone: parent("accepted", -3) };
    case "child-work":
      // D-242: Марат moves the subtask's date — the choices stop at the director's date (30 h ahead)
      return { me: MARAT, task: child("accepted"), subtasks: [], caption: "Подзадача в работе у руководителя — срок не позже срока директора", onPhone: parent("accepted", -3) };
    case "dept-director":
      return { me: BOSS, task: task("h-dept", { title: "Обзвонить дилеров по новому прайсу", by: "marat", to: "madi", status: "accepted", dept: "dept-sales", accepted: -3 }), subtasks: [], caption: "Задача отдела глазами директора" };
    case "director-passed":
      return { me: BOSS, task: parent("accepted", -3), subtasks: [child("accepted")], caption: "Директор: задача передана вниз" };
    case "director-up":
      return {
        me: BOSS,
        task: { ...parent("pending_review", -3), completed_at: at(-0.2) },
        subtasks: [child("done", { completed: -0.4, closed: -0.2 })],
        extra: (t) => [
          {
            id: "h-up",
            task_id: t.id,
            company_id: "company",
            sender_id: CAST.madi.id,
            type: "text",
            content: "КП готово: доставка до Риддера фурой, 3 дня, цены согласовал с Айгуль",
            file_path: null,
            meta: { report: true, from_task: "h-child" },
            seq: 90,
            created_at: at(-0.2) as string,
            sender: { full_name: CAST.madi.full_name },
          } as unknown as TaskMessage,
        ],
        caption: "Директор: задача с отчётом исполнителя над «Принять»",
      };
    case "head-reads":
      return { me: MARAT, task: task("h-read", { title: "Акт сверки с «Актобе-Энерго»", by: "director", to: "madi", status: "pending_review", accepted: -5, completed: -1 }), subtasks: [], caption: "Задача директора человеку отдела — руководитель только читает" };
    case "head-new":
    default:
      return { me: MARAT, task: parent("sent"), subtasks: [], caption: "Поручение директора у руководителя — три кнопки" };
  }
}

/** A system line of the thread, as the server writes it. */
function system(taskId: string, content: string, meta: Record<string, unknown>, by: { id: string; full_name: string }, hours: number): TaskMessage {
  return { id: `${taskId}-s${content.length}`, task_id: taskId, company_id: "company", sender_id: by.id, type: "system", content, file_path: null, meta, seq: 80, created_at: at(hours) as string, sender: { full_name: by.full_name } } as unknown as TaskMessage;
}

export const CASES = [
  "head-new",
  "head-untaken",
  "head-passed",
  "head-rework",
  "head-delegated-in",
  "head-refused",
  "head-gave-away",
  "pass-copy",
  "child-holder",
  "child-review",
  "child-work",
  "child-handed",
  "child-above",
  "child-returned",
  "child-settled",
  "dept-director",
  "director-untaken",
  "director-passed",
  "director-rework",
  "director-handed",
  "director-refused",
  "director-late",
  "director-up",
  "head-reads",
] as const;

function useClient() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

export function HeadSandbox({ screen, name, staleRoster = false, away = null }: { screen: "task" | "tasks"; name: string; staleRoster?: boolean; away?: "group" | "me" | null }) {
  const client = useClient();
  const queryClient = useQueryClient();
  // the people pickers read the roster: the cast, not a query. `staleRoster` — the cached roster of a
  // phone that has not heard of the head's people yet: the picker asks the network for them
  useState(() => queryClient.setQueryData(rosterKey, staleRoster ? ROSTER.filter((person) => !REACH.people.has(person.id)) : ROSTER));
  if (!client) return null;
  return screen === "tasks" ? <TasksSandbox view={name === "department" ? "department" : "mine"} away={away} /> : <TaskSandbox key={name} name={name} />;
}

function memoryActions(patch: (taskId: string, change: Partial<TaskWithPeople>) => void, onDelegate?: (taskId: string, name: string, id: string) => void): TaskActions {
  const stamp = () => new Date().toISOString();
  return {
    transition: ({ taskId, toStatus, alsoMove, undo }) => {
      patch(taskId, { status: toStatus, ...(toStatus === "done" ? { closed_at: stamp() } : toStatus === "accepted" ? { accepted_at: stamp() } : {}) });
      if (alsoMove) patch(alsoMove.taskId, { status: alsoMove.status, completed_at: stamp() });
      if (undo) toast(undo, { action: { label: "Отменить", onClick: () => {} }, lifetimeMs: 5_400, windowMs: 5_000 });
    },
    complete: ({ taskId }) => patch(taskId, { status: "pending_review", completed_at: stamp() }),
    revoke: (taskId) => patch(taskId, { status: "revoked", closed_at: stamp() }),
    sendNow: () => {},
    extend: ({ taskId, deadlineIso }) => patch(taskId, { deadline: deadlineIso }),
    reassign: () => {},
    edit: () => {},
    sendMessage: () => {},
    remove: () => {},
    reissue: () => {},
    markRead: () => {},
    requestTime: () => {},
    answerTime: () => {},
    nudge: () => toast("Напомнил"),
    delegate: ({ taskId, assigneeId, assigneeName }) => {
      // the real one waits out «Отменить» (D-139): here the toast says the same, the subtask comes at once
      patch(taskId, { status: "accepted", accepted_at: stamp() });
      toast(`Делегировал · ${assigneeName.split(" ")[0]}`, { action: { label: "Отменить", onClick: () => {} }, lifetimeMs: 5_400, windowMs: 5_000 });
      onDelegate?.(taskId, assigneeName, assigneeId);
    },
    // «Передать» (D-226): the task leaves the head — the real one waits out «Отменить» too
    pass: ({ taskId, assigneeId, assigneeName }) => {
      patch(taskId, { status: "revoked", passed_to: assigneeId, passed: { full_name: assigneeName }, closed_at: stamp() });
      toast(`Передал · ${assigneeName.split(" ")[0]}`, { action: { label: "Отменить", onClick: () => {} }, lifetimeMs: 5_400, windowMs: 5_000 });
    },
    busy: false,
  };
}

function TaskSandbox({ name }: { name: string }) {
  const start = useMemo(() => caseOf(name), [name]);
  const queryClient = useQueryClient();
  useState(() => (start.onPhone ? queryClient.setQueryData(taskKeys.detail(start.onPhone.id), start.onPhone) : null));
  const [rows, setRows] = useState<TaskWithPeople[]>(() => [start.task, ...start.subtasks]);
  const current = rows.find((row) => row.id === start.task.id) ?? start.task;
  const subtasks = rows.filter((row) => row.delegated_from === current.id);
  const messages = useMemo(() => [...messagesFor(current, undefined), ...(start.extra?.(current) ?? [])], [current, start]);
  const now = useMemo(() => new Date(), []);
  const patch = (taskId: string, change: Partial<TaskWithPeople>) => setRows((list) => list.map((row) => (row.id === taskId ? { ...row, ...change } : row)));
  const actions = memoryActions(patch, (taskId, assigneeName, assigneeId) =>
    setRows((list) => [
      ...list,
      { ...current, id: `h-child-${list.length}`, author_id: CAST.marat.id, author: { full_name: CAST.marat.full_name }, assignee_id: assigneeId, assignee: { full_name: assigneeName }, status: "sent", department_id: "dept-sales", delegated_from: taskId, created_at: new Date().toISOString() },
    ]),
  );
  const head = start.me.role === "manager";

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-border/80 bg-bg px-4 py-2">
        <div className="no-bar mx-auto flex max-w-lg items-center gap-2 overflow-x-auto whitespace-nowrap text-[13px]">
          <span className="font-display font-bold text-accent">/dev/head</span>
          <Link className="text-muted" href="/dev/head?screen=tasks">
            Дела
          </Link>
          {CASES.map((c) => (
            <Link key={c} className={c === name ? "text-accent" : "text-muted"} href={`/dev/head?case=${c}`}>
              {c}
            </Link>
          ))}
        </div>
        <p className="mx-auto max-w-lg pt-1 text-[12px] leading-4 text-muted" data-testid="case-caption">
          {start.caption}
        </p>
      </header>
      <TaskDetail
        task={current}
        messages={messages}
        messagesLoading={false}
        me={start.me}
        base={actions}
        now={now}
        onBack={() => history.back()}
        branch={head ? REACH.people : undefined}
        reach={head ? REACH : undefined}
        subtasks={subtasks}
      />
    </div>
  );
}

/** «Дела» of Марат: his own orders and «Отдел» — the department's work, the director's orders to his people quiet. */
/** `away` (D-236): «group» — Ерлан, the head of «Опт», on vacation; «me» — Марат himself on sick leave. */
function TasksSandbox({ view: first, away = null }: { view: HeadView; away?: "group" | "me" | null }) {
  const now = useMemo(() => new Date(), []);
  const [view, setView] = useState<HeadView>(first);
  const [giving, setGiving] = useState<{ preset: string | null } | null>(null);
  const [rows, setRows] = useState<TaskWithPeople[]>(() => [
    // his own: the director's order, new; another passed down to Мади
    task("m-new", { title: "Сверить остатки по складу с 1С", by: "director", to: "marat", status: "sent", deadline: 6, created: -1 }),
    task("m-passed", { title: KP, by: "director", to: "marat", status: "accepted", accepted: -3, audio: true }),
    task("m-passed-child", { title: KP, by: "marat", to: "madi", status: "accepted", dept: "dept-sales", from: "m-passed", created: -2, accepted: -1.5 }),
    // back from the director for rework: «Делегировать» carries his words down (D-223)
    task("m-rework", { title: "Отчёт по дебиторке за квартал", by: "director", to: "marat", status: "rework", accepted: -30, deadline: 20 }),
    // the department's work
    task("d-review", { title: "Обзвонить дилеров по новому прайсу", by: "marat", to: "madi", status: "pending_review", dept: "dept-sales", accepted: -20, completed: -1 }),
    task("d-refused", { title: "Собрать заявки дилеров на декабрь", by: "marat", to: "aigul", status: "declined", dept: "dept-sales", closed: -2 }),
    task("d-work", { title: "Обновить карточки товаров на сайте", by: "marat", to: "aigul", status: "accepted", dept: "dept-sales", accepted: -5, deadline: -3 }),
    task("d-sent", { title: "Разослать акт сверки дилерам", by: "marat", to: "madi", status: "sent", dept: "dept-sales", created: -0.2 }),
    task("d-done", { title: "Подготовить прайс на ноябрь", by: "marat", to: "madi", status: "done", dept: "dept-sales", accepted: -60, completed: -30, closed: -28 }),
    // the director's order to Мади: seen, not run
    task("q-director", { title: "Акт сверки с «Актобе-Энерго»", by: "director", to: "madi", status: "accepted", accepted: -5 }),
    // a question of the department: it waits for Марат as a hand-in does (C-5)
    task("d-question", { title: "Свести продажи по дилерам за ноябрь", by: "marat", to: "madi", status: "accepted", dept: "dept-sales", accepted: -4 }),
    // the group «Опт» (Ерлан) inside «Продажи»: its hand-in calls Ерлан, Марат sees it «У отдела» (D-224)
    task("g-review", { title: "Отгрузить заказ «Опт-Строй»", by: "erlan", to: "aigul", status: "pending_review", dept: "dept-opt", accepted: -6, completed: -0.5 }),
    task("g-question", { title: "Пересчитать скидки оптовикам", by: "erlan", to: "madi", status: "accepted", dept: "dept-opt", accepted: -2 }),
    // Марат's order to Ерлан, passed down by Ерлан to Айгуль and handed in to him: one work, one card (D-234)
    task("g-passed", { title: "Провести инвентаризацию инструмента", by: "marat", to: "erlan", status: "accepted", dept: "dept-sales", accepted: -8 }),
    task("g-passed-child", { title: "Провести инвентаризацию инструмента", by: "erlan", to: "aigul", status: "pending_review", dept: "dept-opt", from: "g-passed", created: -7, accepted: -6, completed: -0.4 }),
  ]);
  const patch = (taskId: string, change: Partial<TaskWithPeople>) => setRows((list) => list.map((row) => (row.id === taskId ? { ...row, ...change } : row)));
  const actions = memoryActions(patch);
  const asBoard = (list: TaskWithPeople[]): BoardTask[] =>
    list.map((row) => ({
      ...row,
      question: QUESTION[row.id] ?? null,
      question_id: QUESTION[row.id] ? `${row.id}-q` : null,
      question_at: QUESTION[row.id] ? row.updated_at : null,
      decline_reason: row.status === "declined" ? "Нет доступа к CRM" : null,
      time_request: null,
      // «Это к Дане»: Дана is not of Марат's branch — «Передать · Дана» opens his own people (B-17)
      suggestion: row.status === "declined" ? { id: CAST.dana.id, name: CAST.dana.full_name } : null,
      nudged_at: null,
      partial: false,
      rework_comment: row.status === "rework" ? "Нет октября — добавьте и сверьте с бухгалтерией" : null,
      last_message: null,
      seen_seq: 0,
    }));
  const who = { userId: MARAT.userId, role: MARAT.role };
  const mine = rows.filter((row) => row.assignee_id === MARAT.userId);
  const tree: HeadTree = {
    ...TREE,
    people: [
      { id: CAST.marat.id, is_active: true, availability: away === "me" ? "sick" : "active", full_name: CAST.marat.full_name },
      { id: CAST.erlan.id, is_active: true, availability: away === "group" ? "vacation" : "active", full_name: CAST.erlan.full_name },
    ],
  };
  const lane = departmentLane(asBoard(rows), who, REACH, tree);
  const standIns = standInsOf(lane.all, who, tree);
  const notice = awayNotice(who, tree);
  const delegates = delegatesByParent(rows);
  const switcher = (
    <HeadSwitch
      value={view}
      mine={mine.filter((row) => row.status === "sent" || row.status === "rework").length}
      department={decisionsOf(lane.all, who, REACH, tree).length}
      onChange={setView}
    />
  );

  return (
    <div className="app-shell flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-border/80 bg-bg px-4 py-2">
        <div className="mx-auto flex max-w-lg items-center gap-2 text-[13px]">
          <span className="font-display font-bold text-accent">/dev/head</span>
          <Link className="text-muted" href="/dev/head?case=head-new">
            Экран задачи
          </Link>
        </div>
      </header>
      {view === "department" ? (
        <DirectorTasksView
          meId={MARAT.userId}
          companyId="company"
          tasks={lane.all}
          board={lane.all}
          actions={actions}
          now={now}
          viewer={who}
          quiet={lane.quiet}
          far={lane.far}
          vacant={standIns}
          notice={notice}
          title="Продажи"
          switcher={switcher}
          onlyIds={REACH.people}
          onGive={(personId) => setGiving({ preset: personId })}
        />
      ) : (
        <EmployeeTasksView
          meId={MARAT.userId}
          companyId="company"
          tasks={mine}
          board={asBoard(mine)}
          actions={actions}
          now={now}
          switcher={switcher}
          head={{ branch: REACH.people, delegates }}
          passer
        />
      )}
      <GiveSheet
        open={giving !== null}
        onClose={() => setGiving(null)}
        branch={REACH.people}
        head={{ id: MARAT.userId, full_name: MARAT.fullName }}
        departmentId="dept-sales"
        companyId="company"
        preset={giving?.preset ?? null}
      />
    </div>
  );
}
