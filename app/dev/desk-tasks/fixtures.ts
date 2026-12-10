import type { Department } from "@/lib/people/org";
import type { Person } from "@/lib/people/queries";
import type { BoardTask } from "@/lib/pulse/board";
import type { Reach } from "@/lib/tasks/department";
import type { DepartmentOverview } from "@/lib/tasks/department-queries";
import type { Me, TaskMessage, TaskWithPeople } from "@/lib/tasks/queries";
import type { TaskStatus } from "@/lib/tasks/status-text";

/**
 * «Задачи» of the director's desk and of a head's, on one company (D-241, D-242): Ербол heads «Филиал на
 * Казангапа» (Бекзат works there), Марат heads «Продажи» (Стас) with «Опт» under it (Мади, its head, and
 * Дана); Ерлан and the secretary are of no department. The director gave Бекзат two tasks himself —
 * the owner's case: «Отделы» must not say «нет открытых задач» while Бекзат has work. `?only=director` —
 * no department's own tasks at all, only the director's to people of departments. Not real rows: the ids
 * are of the right shape so that a read the sandbox did not answer fails quietly.
 */

const id = (n: number) => `00000000-0000-4000-9100-${String(n).padStart(12, "0")}`;

export const COMPANY = id(1);
export const DEPT = { kaz: id(11), sales: id(12), whole: id(13) };
export const P = {
  director: id(21),
  erbol: id(22),
  bekzat: id(23),
  marat: id(24),
  stas: id(25),
  madi: id(26),
  dana: id(27),
  erlan: id(28),
  saule: id(29),
  aizhan: id(30),
};
type Who = keyof typeof P;

const NAME: Record<Who, string> = {
  director: "Аян Сапаров",
  erbol: "Ербол Нурланов",
  bekzat: "Бекзат Алиев",
  marat: "Марат Оспанов",
  stas: "Стас Ковалев",
  madi: "Мади Каримов",
  dana: "Дана Жумабаева",
  erlan: "Ерлан Бекмуханов",
  saule: "Сауле Ахметова",
  aizhan: "Айжан Серикова",
};
const ROLE: Record<Who, Person["role"]> = {
  director: "director",
  erbol: "manager",
  bekzat: "employee",
  marat: "manager",
  stas: "employee",
  madi: "manager",
  dana: "employee",
  erlan: "employee",
  saule: "secretary",
  aizhan: "employee",
};
const POSITION: Record<Who, string> = {
  director: "Директор",
  erbol: "Управляющий филиалом",
  bekzat: "Продавец-консультант",
  marat: "Руководитель продаж",
  stas: "Менеджер",
  madi: "Руководитель опта",
  dana: "Менеджер опта",
  erlan: "Водитель",
  saule: "Секретарь",
  aizhan: "Кассир",
};
const DEPARTMENT_OF: Partial<Record<Who, string>> = { erbol: DEPT.kaz, bekzat: DEPT.kaz, aizhan: DEPT.kaz, marat: DEPT.sales, stas: DEPT.sales, madi: DEPT.whole, dana: DEPT.whole };

const AT = "2026-11-01T04:00:00.000Z";

export const PEOPLE: Person[] = (Object.keys(P) as Who[]).map((key) => ({
  id: P[key],
  company_id: COMPANY,
  first_seen_at: null,
  full_name: NAME[key],
  role: ROLE[key],
  position: POSITION[key],
  is_active: true,
  availability: "active",
  away_until: null,
  avatar_url: null,
  aliases: [],
  department_id: DEPARTMENT_OF[key] ?? null,
  manager_id: null,
  settings: {},
  streak_count: 0,
  streak_updated_at: null,
  telegram_chat_id: null,
  client_request_id: null,
  created_at: AT,
}));

export const DEPARTMENTS: Department[] = [
  { id: DEPT.kaz, company_id: COMPANY, name: "Филиал на Казангапа", head_id: P.erbol, parent_id: null, created_at: AT, updated_at: AT },
  { id: DEPT.sales, company_id: COMPANY, name: "Продажи", head_id: P.marat, parent_id: null, created_at: AT, updated_at: AT },
  { id: DEPT.whole, company_id: COMPANY, name: "Опт", head_id: P.madi, parent_id: DEPT.sales, created_at: AT, updated_at: AT },
];

export const DIRECTOR: Me = { userId: P.director, companyId: COMPANY, role: "director", isActive: true, fullName: NAME.director };
export const ERBOL: Me = { userId: P.erbol, companyId: COMPANY, role: "manager", isActive: true, fullName: NAME.erbol };

/** Ербол's branch: Бекзат of «Филиал на Казангапа». */
export const REACH: Reach = { people: new Set([P.bekzat, P.aizhan]), departments: new Set([DEPT.kaz]) };
export const KAZ = DEPARTMENTS[0];

/** Everything is said relative to the moment the sandbox opened. */
export function fixtures({ onlyDirector = false }: { onlyDirector?: boolean } = {}, now: number = Date.now()) {
  const at = (minutes: number | null | undefined) => (minutes === null || minutes === undefined ? null : new Date(now + minutes * 60_000).toISOString());
  let n = 100;
  const task = (f: {
    title: string;
    by: Who;
    to: Who;
    status: TaskStatus;
    dept?: string | null;
    from?: string | null;
    deadline?: number | null;
    created?: number;
    accepted?: number;
    completed?: number;
    closed?: number;
    /** the words the director said it with (D-245: «Что сказал директор» to anybody but him) */
    heard?: string;
  }): TaskWithPeople => {
    const created = at(f.created ?? -24 * 60) as string;
    return {
      id: id(++n),
      company_id: COMPANY,
      author_id: P[f.by],
      assignee_id: P[f.to],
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
      deadline: at(f.deadline === undefined ? 2 * 24 * 60 : f.deadline),
      created_at: created,
      updated_at: created,
      accepted_at: at(f.accepted),
      completed_at: at(f.completed),
      closed_at: at(f.closed),
      scheduled_send_at: null,
      source: "typed",
      source_audio_path: null,
      source_transcript: f.heard ?? null,
      recurrence_rule_id: null,
      recurrence_on: null,
      above_status: null,
      above_lane: null,
      assignee: { full_name: NAME[f.to] },
      author: { full_name: NAME[f.by] },
    } as unknown as TaskWithPeople;
  };

  // the director's own orders — to people of departments, to a head, to people of none
  const kassa = task({ title: "Проверить кассу филиала", by: "director", to: "bekzat", status: "accepted", accepted: -200, created: -260, deadline: 5 * 60, heard: "Бекзат, проверь кассу филиала сегодня до обеда и напиши, что нашёл" });
  const stock = task({ title: "Сверить остатки по плитке", by: "director", to: "bekzat", status: "sent", created: -40, deadline: 24 * 60 });
  const showcase = task({ title: "Инвентаризация витрины", by: "director", to: "erbol", status: "accepted", accepted: -300, created: -320, deadline: 24 * 60 });
  // not passed down yet: Ербол's «Делегировать…» offers a date no later than this one (D-242)
  const report = task({ title: "Отчёт филиала за ноябрь", by: "director", to: "erbol", status: "accepted", accepted: -60, created: -80, deadline: 2 * 24 * 60 });
  // an order due already, passed down: «Передать…» of its subtask asks no date — the copy keeps its own (D-242)
  const cashbook = task({ title: "Сдать кассовую книгу", by: "director", to: "erbol", status: "accepted", accepted: -400, created: -420, deadline: -60 });
  const cashbookSub = task({ title: cashbook.title, by: "erbol", to: "bekzat", status: "sent", dept: DEPT.kaz, from: cashbook.id, created: -390, deadline: -60 });
  // Бекзат has not taken it yet: on the director's desk the order stands «не принята», not «в работе» (D-194, D-245)
  // the other steps of an order passed down (D-269): «Делегирована · Айжан · ждёт принятия / на доработке /
  // отказ», «Бекзат · сдано» — to the director «проверяет Ербол», to Ербол «ждёт вашей проверки»
  const posters = task({ title: "Развесить плакаты акции", by: "director", to: "erbol", status: "accepted", accepted: -150, created: -170, deadline: 30 * 60 });
  const postersSub = task({ title: posters.title, by: "erbol", to: "aizhan", status: "sent", dept: DEPT.kaz, from: posters.id, created: -120, deadline: 30 * 60 });
  const prices = task({ title: "Переклеить ценники на новую коллекцию", by: "director", to: "erbol", status: "accepted", accepted: -700, created: -720, deadline: 28 * 60 });
  const pricesSub = task({ title: prices.title, by: "erbol", to: "aizhan", status: "rework", dept: DEPT.kaz, from: prices.id, accepted: -650, created: -690, deadline: 28 * 60 });
  const windows = task({ title: "Помыть витрины к открытию", by: "director", to: "erbol", status: "accepted", accepted: -500, created: -520, deadline: 20 * 60 });
  const windowsSub = task({ title: windows.title, by: "erbol", to: "bekzat", status: "pending_review", dept: DEPT.kaz, from: windows.id, accepted: -480, completed: -25, created: -490, deadline: 20 * 60 });
  const signboard = task({ title: "Заменить вывеску над входом", by: "director", to: "erbol", status: "accepted", accepted: -800, created: -820, deadline: 3 * 24 * 60 });
  const signboardSub = task({ title: signboard.title, by: "erbol", to: "aizhan", status: "declined", dept: DEPT.kaz, from: signboard.id, created: -780, deadline: 3 * 24 * 60 });
  const relays = [posters, prices, windows, signboard];
  const relaySubs = [postersSub, pricesSub, windowsSub, signboardSub];
  const mine = [
    kassa,
    stock,
    showcase,
    report,
    cashbook,
    ...relays,
    task({ title: "Договор с «Арман-Металл»", by: "director", to: "marat", status: "pending_review", accepted: -900, completed: -60, created: -1500 }),
    task({ title: "Отчёт по продажам за ноябрь", by: "director", to: "stas", status: "accepted", accepted: -2000, created: -2900, deadline: -90 }),
    task({ title: "Заказать воду в офис", by: "director", to: "erlan", status: "accepted", accepted: -100, created: -140, deadline: 3 * 60 }),
    task({ title: "Подготовить зал к собранию", by: "director", to: "saule", status: "sent", created: -20, deadline: 26 * 60 }),
    task({ title: "Поздравить клиентов с юбилеем", by: "director", to: "stas", status: "done", accepted: -5000, completed: -4000, closed: -3900, created: -6000 }),
  ];

  // the departments' own work: Ербол's subtask of the director's order (the departments' list leaves
  // it out for the director — `withoutDirectorWork`), and Мади's subtask of Марат's task
  const showcaseSub = task({ title: showcase.title, by: "erbol", to: "bekzat", status: "accepted", dept: DEPT.kaz, from: showcase.id, accepted: -280, created: -290, deadline: 24 * 60 });
  const invoice = task({ title: "Счёт для «Казмунай»", by: "marat", to: "madi", status: "accepted", dept: DEPT.sales, accepted: -100, created: -140, deadline: 2 * 24 * 60 });
  const invoiceSub = task({ title: invoice.title, by: "madi", to: "dana", status: "accepted", dept: DEPT.whole, from: invoice.id, accepted: -90, created: -95, deadline: 2 * 24 * 60 });
  const work = onlyDirector
    ? []
    : [
        task({ title: "Выложить новую коллекцию", by: "erbol", to: "bekzat", status: "accepted", dept: DEPT.kaz, accepted: -500, created: -600, deadline: 2 * 24 * 60 }),
        // recalled by Ербол after a refusal (D-245: «Отозвано руководителем», not «директором»)
        task({ title: "Собрать акты сверки", by: "erbol", to: "aizhan", status: "revoked", dept: DEPT.kaz, created: -300, closed: -20 }),
        task({ title: "Отгрузить заказ 1184", by: "marat", to: "stas", status: "accepted", dept: DEPT.sales, accepted: -5000, created: -5200, deadline: -3 * 24 * 60 }),
        invoice,
        invoiceSub,
        task({ title: "Обновить прайс опта", by: "madi", to: "dana", status: "sent", dept: DEPT.whole, created: -50, deadline: 3 * 24 * 60 }),
      ];

  // Бекзат asks Ербол for a later date than the director's order allows (D-242)
  const asked = at(3 * 24 * 60) as string;
  const message = (taskId: string, sender: Who, minutes: number, content: string, meta: Record<string, unknown>, type: TaskMessage["type"] = "system", seq = 1): TaskMessage =>
    ({ id: id(++n), company_id: COMPANY, task_id: taskId, sender_id: P[sender], sender: { full_name: NAME[sender] }, type, content, meta, file_path: null, seq, created_at: at(minutes) as string }) as TaskMessage;
  const passedDown = (parent: TaskWithPeople, sub: TaskWithPeople, to: Who, minutes: number) => ({
    [parent.id]: [message(parent.id, "erbol", minutes, `Делегировал: ${NAME[to]}`, { delegated_to: sub.id, assignee_id: P[to] }, "system", 1)],
  });
  const messages: Record<string, TaskMessage[]> = {
    ...passedDown(posters, postersSub, "aizhan", -120),
    ...passedDown(prices, pricesSub, "aizhan", -690),
    ...passedDown(windows, windowsSub, "bekzat", -490),
    ...passedDown(signboard, signboardSub, "aizhan", -780),
    ...passedDown(cashbook, cashbookSub, "bekzat", -390),
    [showcase.id]: [message(showcase.id, "erbol", -290, `Делегировал: ${NAME.bekzat}`, { delegated_to: showcaseSub.id, assignee_id: P.bekzat }, "system", 1)],
    [showcaseSub.id]: [
      message(showcaseSub.id, "erbol", -290, "Делегирована от Ербол", { delegated_from: showcase.id }, "system", 1),
      message(showcaseSub.id, "bekzat", -30, "Прошу перенести срок", { time_request: true, proposed_deadline: asked, words: "Витрина большая, за день не успеть" }, "text", 2),
    ],
  };

  const board = (row: TaskWithPeople): BoardTask =>
    ({
      ...row,
      question: null,
      question_id: null,
      question_at: null,
      decline_reason: row.id === signboardSub.id ? "Нет лестницы нужной высоты" : null,
      time_request: row.id === showcaseSub.id ? { id: id(990), proposed: asked, words: "Витрина большая, за день не успеть", at: at(-30), senderId: P.bekzat } : null,
      suggestion: null,
      nudged_at: null,
      partial: false,
      rework_comment: null,
      last_message: null,
      seen_seq: 0,
    }) as BoardTask;

  // the departments' figures as `departments_overview` says them: the department's own work only (D-224)
  const overview: DepartmentOverview[] = onlyDirector
    ? DEPARTMENTS.map((department) => ({ department_id: department.id, open: 0, in_work: 0, waiting: 0, overdue: 0, stale: 0, direct_open: 0, direct_in_work: 0, direct_waiting: 0 }))
    : [
        { department_id: DEPT.kaz, open: 1, in_work: 1, waiting: 0, overdue: 0, stale: 0, direct_open: 0, direct_in_work: 0, direct_waiting: 0 },
        { department_id: DEPT.sales, open: 2, in_work: 2, waiting: 0, overdue: 1, stale: 1, direct_open: 0, direct_in_work: 0, direct_waiting: 0 },
        { department_id: DEPT.whole, open: 2, in_work: 1, waiting: 0, overdue: 0, stale: 0, direct_open: 0, direct_in_work: 0, direct_waiting: 0 },
      ];

  // the director's desk: his list, the departments' list (his order's subtask left out), the company's board
  const theirs = work.filter((row) => row.id !== showcaseSub.id);
  // Ербол's desk: his own order, and the work of his branch — his subtask, the director's tasks to Бекзат
  const head = { own: [showcase, report, cashbook, ...relays], rows: [showcaseSub, cashbookSub, ...relaySubs, ...work.filter((row) => row.department_id === DEPT.kaz), kassa, stock].map(board) };
  const all = [...mine, ...work, showcaseSub, cashbookSub, ...relaySubs];
  // the director's reactions as Ербол reads them (D-237): gold on his own order, Бекзат's on the one he passed down
  const reactions = { byTask: { [report.id]: "fire" as const }, passed: { [showcase.id]: { code: "heart" as const, doer: NAME.bekzat } } };
  // each order's live subtask as the panel reads it (`useSubtasks`)
  const subtasks: Record<string, TaskWithPeople[]> = Object.fromEntries(
    [
      [showcase, showcaseSub],
      [cashbook, cashbookSub],
      ...relays.map((parent, index) => [parent, relaySubs[index]]),
    ].map(([parent, sub]) => [parent.id, [sub]]),
  );
  return { mine, theirs, board: all.map(board), overview, head, all, messages, showcase, showcaseSub, reactions, subtasks };
}
