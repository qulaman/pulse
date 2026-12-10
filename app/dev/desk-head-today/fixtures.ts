import type { CalendarEvent } from "@/lib/calendar/queries";
import type { TeamDay } from "@/lib/daily-report/types";
import type { Announcement } from "@/lib/ether/queries";
import type { WorkRow } from "@/lib/people/loads";
import type { Department } from "@/lib/people/org";
import type { RatingRow } from "@/lib/points/queries";
import type { Person } from "@/lib/people/queries";
import type { BoardTask } from "@/lib/pulse/board";
import type { Reach } from "@/lib/tasks/department";
import type { Me, TaskWithPeople } from "@/lib/tasks/queries";
import type { TaskStatus } from "@/lib/tasks/status-text";
import type { TvEvent } from "@/lib/tv/feed";

/**
 * A head of a department at a computer, his «Сегодня» (D-245), on made-up companies (dev only):
 * Марат heads «Продажи» — with a group «Опт» under it (its own head) and, in the big case, a third
 * level; a neighbour «Склад» stands outside his branch. Nothing here reaches the database; the ids
 * have the right shape, so a read the sandbox did not answer fails quietly.
 */
export type HeadCase = "group" | "one" | "eight" | "big" | "nobody" | "none";
export const CASES: { key: HeadCase; label: string }[] = [
  { key: "group", label: "Отдел с группой" },
  { key: "one", label: "1 человек" },
  { key: "eight", label: "8 человек" },
  { key: "big", label: "25 человек, длинные имена" },
  { key: "nobody", label: "Без людей" },
  { key: "none", label: "Без отдела" },
];

const id = (n: number) => `00000000-0000-4000-9100-${String(n).padStart(12, "0")}`;
export const COMPANY = id(1);
const DEPT = { sales: id(11), whole: id(12), store: id(13), retail: id(14), almaty: id(15) };
const DIRECTOR = id(20);
export const MARAT = id(21);
const AT = "2026-11-01T04:00:00.000Z";

const NAMES = [
  "Стас Ковалев", "Айгуль Сейтказиева", "Мади Каримов", "Дана Жумабаева", "Тимур Ахметов", "Алия Мусина", "Бауыржан Сагинтаев",
  "Гульнара Омарова", "Руслан Ким", "Сауле Байжанова", "Мадина Ерланова", "Данияр Кенжебеков", "Асель Нургалиева", "Ержан Смагулов",
  "Камила Рахимова", "Арман Жолдасов", "Лаура Сарсенова", "Санжар Альжанов", "Айжан Токтарова", "Азамат Кожахметов", "Инна Петренко",
  "Олжас Бейсенов", "Карина Ли", "Бекзат Муратов", "Меруерт Аманова",
];
const LONG = ["Томирис Абдрахманова-Сейдахметова", "Константин Александрович Преображенский", "Айгуль Сейтказиева-Нурмухамбетова"];

function person(pid: string, full_name: string, more: Partial<Person> = {}): Person {
  return {
    id: pid,
    company_id: COMPANY,
    first_seen_at: null,
    full_name,
    role: "employee",
    position: "Менеджер",
    is_active: true,
    availability: "active",
    away_until: null,
    avatar_url: null,
    aliases: [],
    department_id: null,
    manager_id: null,
    settings: {},
    streak_count: 0,
    streak_updated_at: null,
    telegram_chat_id: null,
    client_request_id: null,
    created_at: AT,
    ...more,
  };
}

function department(did: string, name: string, head_id: string | null, parent_id: string | null): Department {
  return { id: did, company_id: COMPANY, name, head_id, parent_id, created_at: AT, updated_at: AT };
}

export type HeadCompany = {
  people: Person[];
  departments: Department[];
  /** the department Марат heads, null — none */
  department: Department | null;
  branch: ReadonlySet<string>;
  reach: Reach;
  me: Me;
};

/** The people and the structure of a case: the director, Марат, his branch, a neighbour outside it. */
export function companyOf(which: HeadCase): HeadCompany {
  const director = person(DIRECTOR, "Аян Сапаров", { role: "director", position: "Директор" });
  const marat = person(MARAT, "Марат Оспанов", { role: "manager", position: "Руководитель продаж", department_id: which === "none" ? null : DEPT.sales });
  const outsider = person(id(99), "Ерлан Бекмуханов", { position: "Кладовщик", department_id: DEPT.store });
  const store = department(DEPT.store, "Склад", null, null);
  const me: Me = { userId: MARAT, companyId: COMPANY, role: "manager", isActive: true, fullName: marat.full_name };
  const crew = (count: number, names = NAMES) => names.slice(0, count).map((name, i) => person(id(100 + i), name));

  if (which === "none") {
    return { people: [director, marat, outsider, ...crew(4).map((p) => ({ ...p, department_id: DEPT.store }))], departments: [store], department: null, branch: new Set(), reach: { people: new Set(), departments: new Set() }, me };
  }

  let people: Person[] = [];
  let departments: Department[] = [];
  const sales = department(DEPT.sales, "Продажи", MARAT, null);
  if (which === "nobody") departments = [sales];
  if (which === "one") {
    people = crew(1).map((p) => ({ ...p, department_id: DEPT.sales }));
    departments = [sales];
  }
  if (which === "eight") {
    people = crew(8).map((p) => ({ ...p, department_id: DEPT.sales }));
    people[5].availability = "vacation";
    departments = [sales];
  }
  if (which === "group") {
    // Продажи: Стас, Айгуль, Тимур; «Опт» (Мади heads it): Дана, Бауыржан; «Розница» with nobody at its head: Алия
    const named = crew(7);
    const place = (i: number, d: string) => (named[i] = { ...named[i], department_id: d });
    [0, 1, 4].forEach((i) => place(i, DEPT.sales));
    [2, 3, 6].forEach((i) => place(i, DEPT.whole));
    place(5, DEPT.retail);
    named[2] = { ...named[2], role: "manager", position: "Руководитель опта" };
    named[5] = { ...named[5], availability: "sick" };
    people = named;
    departments = [sales, department(DEPT.whole, "Опт", named[2].id, DEPT.sales), department(DEPT.retail, "Розница", null, DEPT.sales)];
  }
  if (which === "big") {
    // 25 people, long names, three levels: Продажи › Опт › Филиал Алматы, and an empty group
    const named = [...LONG.map((name, i) => person(id(300 + i), name, { position: "Ведущий менеджер по работе с ключевыми клиентами" })), ...crew(22)];
    named.forEach((p, i) => (named[i] = { ...p, department_id: i < 11 ? DEPT.sales : i < 19 ? DEPT.whole : DEPT.almaty }));
    named[11] = { ...named[11], role: "manager" };
    named[19] = { ...named[19], role: "manager" };
    named[4] = { ...named[4], availability: "vacation" };
    named[7] = { ...named[7], away_until: new Date(Date.now() + 2 * 3_600_000).toISOString() };
    people = named;
    departments = [
      sales,
      department(DEPT.whole, "Оптовые продажи и работа с ключевыми клиентами", named[11].id, DEPT.sales),
      department(DEPT.almaty, "Филиал Алматы", named[19].id, DEPT.whole),
      department(DEPT.retail, "Розница", null, DEPT.sales),
    ];
  }
  const branch = new Set(people.map((p) => p.id));
  const reachDepts = new Set(departments.map((d) => d.id));
  return {
    people: [director, marat, outsider, ...people],
    departments: [...departments, store],
    department: sales,
    branch,
    reach: { people: branch, departments: reachDepts },
    me,
  };
}

const TITLES = [
  "Сверить остатки по складу",
  "Подготовить КП для «Казцинка» с доставкой до Риддера и отсрочкой платежа на 30 дней",
  "Обзвонить клиентов по акции",
  "Отчёт по продажам за неделю",
  "Отгрузить заказ 1184 до обеда",
  "Обновить прайс опта",
  "Договориться о скидке с поставщиком цемента",
];

type Kind = "review" | "question" | "declined" | "time" | "late" | "work" | "sent" | "free" | "director";
const KINDS: readonly Kind[] = ["review", "work", "late", "free", "question", "sent", "director", "work", "declined", "free", "time", "work"];

/** Everything said relative to the moment the sandbox opened: the day's own tasks, meetings, reports. */
export function dayOf(company: HeadCompany, { points }: { points: boolean }, now: number = Date.now()) {
  const at = (minutes: number | null) => (minutes === null ? null : new Date(now + minutes * 60_000).toISOString());
  const name = (pid: string) => company.people.find((p) => p.id === pid)?.full_name ?? "";
  let n = 1000;
  const task = (f: { to: string; by: string; status: TaskStatus; dept: string | null; deadline?: number | null; created?: number; title?: string; closed?: number; from?: string }): TaskWithPeople => {
    const created = at(f.created ?? -24 * 60) as string;
    return {
      id: id(++n),
      company_id: COMPANY,
      author_id: f.by,
      assignee_id: f.to,
      department_id: f.dept,
      delegated_from: f.from ?? null,
      parent_task_id: null,
      passed_to: null,
      passed: null,
      group_id: null,
      title: f.title ?? TITLES[n % TITLES.length],
      body: null,
      status: f.status,
      priority: "normal",
      deadline: f.deadline === null ? null : at(f.deadline ?? 2 * 24 * 60),
      created_at: created,
      updated_at: created,
      accepted_at: null,
      completed_at: null,
      closed_at: f.closed === undefined ? null : at(f.closed),
      scheduled_send_at: null,
      source: "typed",
      source_audio_path: null,
      source_transcript: null,
      recurrence_rule_id: null,
      recurrence_on: null,
      above_status: null,
      above_lane: null,
      assignee: { full_name: name(f.to) },
      author: { full_name: name(f.by) },
    } as unknown as TaskWithPeople;
  };
  const board = (row: TaskWithPeople, more: Partial<BoardTask> = {}): BoardTask =>
    ({ ...row, question: null, question_id: null, question_at: null, decline_reason: null, time_request: null, suggestion: null, nudged_at: null, partial: false, rework_comment: null, last_message: null, seen_seq: 0, ...more }) as BoardTask;

  const inBranch = company.people.filter((p) => company.branch.has(p.id));
  // a group with a head of its own gives its people their work (D-224: that head decides it, not Марат)
  const groupOf = (p: Person) => {
    const d = company.departments.find((one) => one.id === p.department_id);
    return d && d.id !== company.department?.id && d.head_id && d.head_id !== p.id ? d : null;
  };
  const rows: BoardTask[] = [];
  inBranch.forEach((p, i) => {
    const kind = KINDS[i % KINDS.length];
    const group = groupOf(p);
    const by = group?.head_id ?? MARAT;
    const dept = group?.id ?? company.department?.id ?? null;
    if (kind === "review") rows.push(board(task({ to: p.id, by, status: "pending_review", dept, deadline: 6 * 60 })));
    if (kind === "question") rows.push(board(task({ to: p.id, by, status: "accepted", dept, deadline: 30 * 60 }), { question: "Цены брать прошлого месяца или новые?", question_at: at(-20) }));
    if (kind === "declined") rows.push(board(task({ to: p.id, by, status: "declined", dept, created: -300 }), { decline_reason: "Поставщик не даёт скидку больше 3%" }));
    if (kind === "time") rows.push(board(task({ to: p.id, by, status: "accepted", dept, deadline: 4 * 60 }), { time_request: { proposed: at(3 * 24 * 60), senderId: p.id } as BoardTask["time_request"] }));
    if (kind === "late") rows.push(board(task({ to: p.id, by, status: "accepted", dept, deadline: -26 * 60 })), board(task({ to: p.id, by, status: "accepted", dept, deadline: 3 * 60 })));
    if (kind === "work") rows.push(board(task({ to: p.id, by, status: "accepted", dept, deadline: i % 2 ? 5 * 60 : 3 * 24 * 60 })), board(task({ to: p.id, by, status: "accepted", dept, deadline: null })));
    if (kind === "sent") rows.push(board(task({ to: p.id, by, status: "sent", dept, created: -50 })));
    if (kind === "director") rows.push(board(task({ to: p.id, by: DIRECTOR, status: "accepted", dept: null, deadline: 2 * 60, title: "Встретить машину с плиткой" })));
    // a closed one of today: «закрыто сегодня»
    if (i === 1) rows.push(board(task({ to: p.id, by, status: "done", dept, closed: -90 })));
  });
  // his own orders: a new one, one returned, one in work due today
  const own: TaskWithPeople[] = [
    task({ to: MARAT, by: DIRECTOR, status: "sent", dept: null, created: -40, deadline: 24 * 60, title: "Сверить договор с «Арман-Металл»" }),
    task({ to: MARAT, by: DIRECTOR, status: "rework", dept: null, created: -2900, deadline: 5 * 60, title: "Отчёт по продажам за ноябрь" }),
    task({ to: MARAT, by: DIRECTOR, status: "accepted", dept: null, created: -1500, deadline: 4 * 60, title: "Встреча с банком по гарантии" }),
  ];
  // two of his own orders passed down to his people (D-269): a late one — red to him as to everybody —
  // and a returned one whose doer has handed in — «сдано · ждёт вашей проверки» in amber
  const doers = inBranch.filter((p) => !groupOf(p) && p.availability === "active");
  if (company.department && doers.length > 0) {
    const dept = company.department.id;
    const late = task({ to: MARAT, by: DIRECTOR, status: "accepted", dept: null, created: -1800, deadline: -60, title: "Каталог для «Достык»" });
    const back = task({ to: MARAT, by: DIRECTOR, status: "rework", dept: null, created: -3000, deadline: 6 * 60, title: "Смета на шоурум" });
    const second = doers[1] ?? doers[0];
    own.push(late, back);
    rows.push(
      board(task({ to: doers[0].id, by: MARAT, status: "accepted", dept, from: late.id, created: -1700, deadline: -60, title: late.title })),
      board(task({ to: second.id, by: MARAT, status: "pending_review", dept, from: back.id, created: -2500, deadline: 6 * 60, title: back.title })),
    );
  }

  const work: WorkRow[] = [...rows, ...own]
    .filter((t) => t.status !== "done" && t.status !== "revoked" && t.status !== "declined")
    .map((t) => ({ id: t.id, title: t.title, assignee_id: t.assignee_id, author_id: t.author_id, department_id: t.department_id, delegated_from: null, deadline: t.deadline, status: t.status, created_at: t.created_at }));

  const states = ["submitted", "submitted", "pending", "submitted", "missed", "pending"] as const;
  const teamDay = {
    date: new Date(now).toISOString().slice(0, 10),
    today: true,
    workday: true,
    rows: inBranch.map((p, i) => ({
      user_id: p.id,
      full_name: p.full_name,
      position: p.position,
      avatar_url: null,
      availability: p.availability,
      state: p.availability !== "active" ? "off" : states[i % states.length],
      report: states[i % states.length] === "submitted" ? { submitted_at: at(-60 - i * 7) } : null,
      tasks: [],
      activity: {},
      hours: null,
    })),
    totals: { team: inBranch.length, submitted: 0, missed: 0, pending: 0, away: 0, excused: 0, handed_over: 0, closed: 0 },
  } as unknown as TeamDay;

  const event = (eid: number, title: string, startMin: number, lengthMin: number, people: string[]): CalendarEvent =>
    ({
      id: id(eid),
      company_id: COMPANY,
      author_id: DIRECTOR,
      title,
      body: null,
      location: "Переговорная",
      starts_at: at(startMin),
      ends_at: at(startMin + lengthMin),
      everyone: false,
      audio_path: null,
      cancelled_at: null,
      created_at: AT,
      updated_at: AT,
      inbox_item_id: null,
      recurrence_on: null,
      recurrence_rule_id: null,
      remind_before_min: 15,
      reminded_at: null,
      source_transcript: null,
      participants: people.map((pid) => ({ event_id: id(eid), user_id: pid, status: "accepted", reason: null, responded_at: null, created_at: AT, person: { full_name: name(pid) } })),
    }) as unknown as CalendarEvent;
  const events: CalendarEvent[] = [event(2001, "Планёрка отдела продаж", -120, 30, [DIRECTOR, MARAT]), event(2002, "Звонок с «Казцинком» по поставке", 150, 45, [MARAT])];

  const announcements = [
    {
      id: id(3001),
      company_id: COMPANY,
      author_id: DIRECTOR,
      created_at: at(-200),
      transcript: "Завтра в 9:00 планёрка в переговорной. Всем быть, с собой — статус по своим объектам.",
      audio_path: null,
      author: { full_name: name(DIRECTOR) },
      acks: inBranch.slice(0, Math.ceil(inBranch.length / 2)).map((p) => ({ user_id: p.id, created_at: at(-100), user: { full_name: p.full_name } })),
    },
  ] as unknown as Announcement[];

  const rating: RatingRow[] = points
    ? [company.people.find((p) => p.id === MARAT) as Person, ...inBranch]
        .filter(Boolean)
        .map((p, i) => ({ user_id: p.id, display_name: p.full_name, points: Math.max(0, 180 - i * 25), rank: i + 1, delta_vs_prev: i === 1 ? 20 : 0, on_time_pct: null, is_me: p.id === MARAT }))
        .sort((a, b) => b.points - a.points)
    : [];
  const unreachable = new Set(inBranch.filter((_, i) => i % 5 === 3).map((p) => p.id));

  const feedKinds = ["task_sent", "task_accepted", "task_review", "task_done"] as const;
  const day: TvEvent[] = rows.slice(0, 10).map((t, i) => ({
    id: id(4000 + i),
    kind: feedKinds[i % feedKinds.length],
    created_at: at(-15 - i * 23) as string,
    payload: { name: t.assignee?.full_name ?? null, title: t.title, amount: null },
    payload_guest: { name: null, title: null, amount: null },
    task_id: t.id,
  }));

  return { rows, own, work, teamDay, events, announcements, rating, unreachable, day };
}
