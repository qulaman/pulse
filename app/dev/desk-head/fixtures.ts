import type { Department } from "@/lib/people/org";
import type { Person } from "@/lib/people/queries";
import type { BoardTask } from "@/lib/pulse/board";
import type { Reach } from "@/lib/tasks/department";
import type { Me, TaskMessage, TaskWithPeople } from "@/lib/tasks/queries";
import type { TaskStatus } from "@/lib/tasks/status-text";

/**
 * A head of a department at a computer (D-229), on fixtures: Марат heads «Продажи» (Стас, Айгуль) with
 * «Опт» (Мади, its head, and Дана) under it; «Склад» is a neighbour without a head. Not real rows —
 * the ids are of the right shape so that a read the sandbox did not answer fails quietly.
 */

const id = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;

export const COMPANY = id(1);
export const DEPT = { sales: id(11), whole: id(12), store: id(13) };
export const P = {
  director: id(21),
  marat: id(22),
  stas: id(23),
  aigul: id(24),
  madi: id(25),
  dana: id(26),
  erlan: id(27),
  saule: id(28),
};

const NAME: Record<keyof typeof P, string> = {
  director: "Аян Сапаров",
  marat: "Марат Оспанов",
  stas: "Стас Ковалев",
  aigul: "Айгуль Сейтказиева",
  madi: "Мади Каримов",
  dana: "Дана Жумабаева",
  erlan: "Ерлан Бекмуханов",
  saule: "Сауле Ахметова",
};

const ROLE: Record<keyof typeof P, Person["role"]> = {
  director: "director",
  marat: "manager",
  stas: "employee",
  aigul: "employee",
  madi: "manager",
  dana: "employee",
  erlan: "employee",
  saule: "secretary",
};

const POSITION: Record<keyof typeof P, string> = {
  director: "Директор",
  marat: "Руководитель продаж",
  stas: "Менеджер",
  aigul: "Менеджер по ключевым клиентам",
  madi: "Руководитель опта",
  dana: "Менеджер опта",
  erlan: "Кладовщик",
  saule: "Секретарь",
};

const DEPARTMENT_OF: Partial<Record<keyof typeof P, string>> = {
  marat: DEPT.sales,
  stas: DEPT.sales,
  aigul: DEPT.sales,
  madi: DEPT.whole,
  dana: DEPT.whole,
  erlan: DEPT.store,
};

const AT = "2026-11-01T04:00:00.000Z";

export const PEOPLE: Person[] = (Object.keys(P) as (keyof typeof P)[]).map((key) => ({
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
  { id: DEPT.sales, company_id: COMPANY, name: "Продажи", head_id: P.marat, parent_id: null, created_at: AT, updated_at: AT },
  { id: DEPT.whole, company_id: COMPANY, name: "Опт", head_id: P.madi, parent_id: DEPT.sales, created_at: AT, updated_at: AT },
  { id: DEPT.store, company_id: COMPANY, name: "Склад", head_id: null, parent_id: null, created_at: AT, updated_at: AT },
];

export const MARAT: Me = { userId: P.marat, companyId: COMPANY, role: "manager", isActive: true, fullName: NAME.marat };
export const SAULE: Me = { userId: P.saule, companyId: COMPANY, role: "secretary", isActive: true, fullName: NAME.saule };

export const REACH: Reach = { people: new Set([P.stas, P.aigul, P.madi, P.dana]), departments: new Set([DEPT.sales, DEPT.whole]) };
export const BRANCH: ReadonlySet<string> = REACH.people;
export const DEPARTMENT = DEPARTMENTS[0];

type Who = keyof typeof P;

/** Everything is said relative to the moment the sandbox opened. */
export function fixtures(now: number = Date.now()) {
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
    passedTo?: Who;
    body?: string;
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
      passed_to: f.passedTo ? P[f.passedTo] : null,
      passed: f.passedTo ? { full_name: NAME[f.passedTo] } : null,
      group_id: null,
      title: f.title,
      body: f.body ?? null,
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
      source_transcript: null,
      recurrence_rule_id: null,
      recurrence_on: null,
      above_status: null,
      above_lane: null,
      assignee: { full_name: NAME[f.to] },
      author: { full_name: NAME[f.by] },
    } as unknown as TaskWithPeople;
  };

  // the head's own orders: one delegated to Стас, one new, one returned, one handed in, one passed on, one done
  const kp = task({ title: "КП для «Казцинка» с доставкой до Риддера", by: "director", to: "marat", status: "accepted", accepted: -200, created: -260, body: "Цена с доставкой, отсрочка 30 дней, срок поставки — до 20 декабря" });
  const kpChild = task({ title: kp.title, by: "marat", to: "stas", status: "pending_review", dept: DEPT.sales, from: kp.id, created: -191, accepted: -188, completed: -55 });
  // the other steps of an order he passed down (D-269), as its holder reads them: «Айгуль · ждёт
  // принятия», «Стас · в работе», late on «доработке» (red to all), «Стас · отказ · решение за вами»
  const tiles = task({ title: "Подобрать плитку для шоурума", by: "director", to: "marat", status: "accepted", accepted: -100, created: -120, deadline: 30 * 60 });
  const tilesChild = task({ title: tiles.title, by: "marat", to: "aigul", status: "sent", dept: DEPT.sales, from: tiles.id, created: -90, deadline: 30 * 60 });
  const fair = task({ title: "Стенд к строительной выставке", by: "director", to: "marat", status: "accepted", accepted: -600, created: -650, deadline: 3 * 24 * 60 });
  const fairChild = task({ title: fair.title, by: "marat", to: "stas", status: "accepted", dept: DEPT.sales, from: fair.id, created: -580, accepted: -560, deadline: 3 * 24 * 60 });
  const banner = task({ title: "Баннер на фасад к акции", by: "director", to: "marat", status: "accepted", accepted: -1500, created: -1600, deadline: -120 });
  const bannerChild = task({ title: banner.title, by: "marat", to: "aigul", status: "rework", dept: DEPT.sales, from: banner.id, created: -1450, accepted: -1400, deadline: -120 });
  const samples = task({ title: "Отвезти образцы в «Достык»", by: "director", to: "marat", status: "accepted", accepted: -400, created: -420, deadline: 26 * 60 });
  const samplesChild = task({ title: samples.title, by: "marat", to: "stas", status: "declined", dept: DEPT.sales, from: samples.id, created: -380, closed: -45, deadline: 26 * 60 });
  const relays = [tiles, fair, banner, samples];
  const relayChildren = [tilesChild, fairChild, bannerChild, samplesChild];
  const passed = task({ title: "Прайс для «Достык» на январь", by: "director", to: "marat", status: "revoked", passedTo: "aigul", created: -900, closed: -300 });
  const own = [
    kp,
    task({ title: "Сверить договор с «Арман-Металл»", by: "director", to: "marat", status: "sent", created: -40, deadline: 24 * 60 }),
    task({ title: "Отчёт по продажам за ноябрь", by: "director", to: "marat", status: "rework", accepted: -2000, created: -2900, deadline: 5 * 60 }),
    task({ title: "Встреча с банком по гарантии", by: "director", to: "marat", status: "pending_review", accepted: -900, completed: -120, created: -1500 }),
    passed,
    task({ title: "Поздравить «Казахмыс» с юбилеем", by: "director", to: "marat", status: "done", accepted: -5000, completed: -4000, closed: -3900, created: -6000 }),
    ...relays,
  ];

  // the department's work: his and Мади's orders, the subtask, and the director's order to Айгуль (quiet)
  const work = [
    kpChild,
    ...relayChildren,
    task({ title: "Обзвонить клиентов по акции", by: "marat", to: "aigul", status: "pending_review", dept: DEPT.sales, accepted: -600, completed: -30, created: -900 }),
    task({ title: "Отгрузить заказ 1184 до обеда", by: "marat", to: "stas", status: "accepted", dept: DEPT.sales, accepted: -300, created: -400, deadline: -90 }),
    task({ title: "Собрать отчёт по продажам за неделю", by: "marat", to: "aigul", status: "sent", dept: DEPT.sales, created: -50, deadline: 26 * 60 }),
    task({ title: "Договориться о скидке с поставщиком цемента", by: "madi", to: "dana", status: "declined", dept: DEPT.whole, created: -700, closed: -100 }),
    task({ title: "Обновить прайс опта", by: "madi", to: "dana", status: "accepted", dept: DEPT.whole, accepted: -800, created: -900, deadline: 3 * 24 * 60 }),
    task({ title: "Подготовить счёт для «Казмунай»", by: "marat", to: "madi", status: "accepted", dept: DEPT.sales, accepted: -100, created: -140 }),
    task({ title: "Согласовать с юристом новый договор поставки на первый квартал, включая отсрочку платежа", by: "marat", to: "stas", status: "rework", dept: DEPT.sales, accepted: -3000, created: -3100, deadline: 4 * 24 * 60 }),
    task({ title: "Встретить машину с плиткой", by: "director", to: "aigul", status: "accepted", accepted: -200, created: -260, deadline: 6 * 60 }),
    task({ title: "Разобрать возвраты", by: "marat", to: "stas", status: "done", dept: DEPT.sales, accepted: -5000, completed: -4300, closed: -4200, created: -6000 }),
    task({ title: passed.title, by: "director", to: "aigul", status: "accepted", accepted: -280, created: -300 }),
    // a refusal suggesting Ерлан of «Склад» — outside Марат's branch: «Передать…» asks whom (B-17)
    task({ title: "Привезти образцы плитки со склада", by: "marat", to: "aigul", status: "declined", dept: DEPT.sales, created: -500, closed: -20 }),
  ];
  const copy = work[work.length - 2];
  const outside = work[work.length - 1];

  const message = (taskId: string, sender: Who, minutes: number, content: string, meta: Record<string, unknown>, type: TaskMessage["type"] = "system", seq = 1): TaskMessage =>
    ({ id: id(++n), company_id: COMPANY, task_id: taskId, sender_id: P[sender], sender: { full_name: NAME[sender] }, type, content, meta, file_path: null, seq, created_at: at(minutes) as string }) as TaskMessage;

  const messages: Record<string, TaskMessage[]> = {
    [kp.id]: [
      message(kp.id, "marat", -200, "Принята", { status_change: { to: "accepted" } }, "status_change", 1),
      message(kp.id, "marat", -191, `Делегировал: ${NAME.stas}`, { delegated_to: kpChild.id, assignee_id: P.stas }, "system", 2),
      message(kp.id, "marat", -190, "Стас, сделай по шаблону прошлого раза, цены уточни у Айгуль", {}, "text", 3),
    ],
    [kpChild.id]: [message(kpChild.id, "marat", -191, "Делегирована от Марат", { delegated_from: kp.id }, "system", 1), message(kpChild.id, "stas", -55, "Готово, КП во вложении к письму", { report: true }, "text", 2)],
    [passed.id]: [message(passed.id, "marat", -300, `Передана: ${NAME.aigul}`, { reassigned_to: P.aigul }, "system", 1)],
    [copy.id]: [message(copy.id, "marat", -300, `Передал ${NAME.marat}`, { passed_from: passed.id, from_assignee_id: P.marat }, "system", 1)],
    ...Object.fromEntries(
      relays.map((parent, index) => {
        const child = relayChildren[index];
        const to = child.assignee_id === P.stas ? NAME.stas : NAME.aigul;
        return [parent.id, [message(parent.id, "marat", -90, `Делегировал: ${to}`, { delegated_to: child.id, assignee_id: child.assignee_id }, "system", 1)]];
      }),
    ),
  };
  // each order's live subtask as the panel reads it (`useSubtasks`)
  const subtasks: Record<string, TaskWithPeople[]> = Object.fromEntries([kp, ...relays].map((parent, index) => [parent.id, [[kpChild, ...relayChildren][index]]]));

  const board = (row: TaskWithPeople): BoardTask =>
    ({
      ...row,
      question: null,
      question_id: null,
      question_at: null,
      decline_reason: row.id === outside.id ? "Это к складу" : row.status === "declined" ? "Поставщик не даёт скидку больше 3%" : null,
      time_request: null,
      suggestion: row.id === outside.id ? { id: P.erlan, name: NAME.erlan } : null,
      nudged_at: null,
      partial: false,
      rework_comment: null,
      last_message: null,
      seen_seq: 0,
    }) as BoardTask;

  return { own, rows: work.map(board), messages, all: [...own, ...work], kp, kpChild, passed, copy, subtasks };
}
