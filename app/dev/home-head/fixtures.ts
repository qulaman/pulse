import { companyOf, type HeadCompany } from "@/app/dev/desk-head-today/fixtures";
import type { TeamDay } from "@/lib/daily-report/types";
import type { Announcement } from "@/lib/ether/queries";
import type { RatingRow } from "@/lib/points/queries";
import type { Person } from "@/lib/people/queries";
import type { BoardTask } from "@/lib/pulse/board";
import type { HeadTree } from "@/lib/tasks/department";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import type { TaskStatus } from "@/lib/tasks/status-text";

/**
 * The home of a head of a department (D-264) on made-up days (dev only). Марат heads «Продажи»; the
 * people and the structure are the computer's sandbox's (`companyOf`): eight people of one
 * department, a department with a group «Опт» under its own head, a branch of 25 in three levels.
 * Nothing here reaches the database; every time is said from the moment the sandbox opened.
 */
export const HEAD_HOME_CASES = ["quiet", "decisions", "overdue", "own", "big", "away", "standin", "nobody", "loading", "relay", "delegate", "handed"] as const;
export type HeadHomeCase = (typeof HEAD_HOME_CASES)[number];

export const CASE_CAPTION: Record<HeadHomeCase, string> = {
  quiet: "Тихий день: всё по плану, решений не ждут",
  decisions: "Решения ждут: сдано, вопрос, отказ, просьба о сроке",
  overdue: "Просрочки, задачу не принимают, завтра сгорает",
  own: "Свои поручения от директора ждут хода, отдел спокоен",
  big: "Большая ветка: 25 человек, три уровня",
  away: "Сам на больничном: решения принимает директор (D-236)",
  standin: "Руководитель группы в отпуске: решает за него (D-236)",
  nobody: "Отдел без людей",
  loading: "Загрузка",
  relay: "Делегировано: пять шагов работы внизу, просроченное — наверху (D-269)",
  delegate: "Отдел пуст, поручение директора ждёт: «Делегировать» и окно «Отменить» (D-269)",
  handed: "Сотрудник сдал делегированное: «Принять» — поручение уходит директору (D-269)",
};

export type HeadDay = {
  company: HeadCompany;
  tree: HeadTree;
  rows: BoardTask[];
  own: TaskWithPeople[];
  teamDay: TeamDay;
  rating: RatingRow[];
  unreached: ReadonlySet<string>;
  /** «Эфир»: one announcement he has not acknowledged — in the cases that show its card */
  announcements: Announcement[];
};

const TITLES = {
  price: "Обновить прайс опта на декабрь",
  call: "Обзвонить дилеров по новому прайсу",
  kp: "Подготовить КП для «Казцинка» с доставкой до Риддера",
  stock: "Сверить остатки по складу с 1С",
  ship: "Отгрузить заказ 1184 до обеда",
  act: "Разослать акты сверки дилерам",
  report: "Отчёт по продажам за неделю",
  cement: "Договориться о скидке с поставщиком цемента",
  site: "Обновить карточки товаров на сайте",
  truck: "Встретить машину с плиткой",
  claims: "Собрать заявки дилеров на декабрь",
  debt: "Отчёт по дебиторке за квартал",
  bank: "Встреча с банком по гарантии",
  contract: "Сверить договор с «Арман-Металл»",
};

type Made = {
  to: string;
  by?: string;
  status: TaskStatus;
  title: string;
  /** hours from now; null — no deadline */
  deadline?: number | null;
  /** hours ago it was given */
  created?: number;
  dept?: string | null;
  from?: string | null;
  board?: Partial<BoardTask>;
};

export function headDay(which: HeadHomeCase, now: number = Date.now()): HeadDay {
  const company = companyOf(which === "big" ? "big" : which === "nobody" ? "nobody" : which === "away" || which === "standin" ? "group" : "eight");
  const at = (hours: number) => new Date(now + hours * 3_600_000).toISOString();
  const marat = company.me.userId;
  const director = company.people.find((person) => person.role === "director")?.id ?? "";
  const sales = company.department?.id ?? null;
  const name = (id: string) => company.people.find((person) => person.id === id)?.full_name ?? "";
  const crew = company.people.filter((person) => company.branch.has(person.id));
  const who = (index: number) => crew[index % Math.max(1, crew.length)]?.id ?? "";

  let n = 5000;
  const make = (f: Made): BoardTask => {
    n += 1;
    const created = at(-(f.created ?? 20));
    const by = f.by ?? marat;
    return {
      id: `00000000-0000-4000-9200-${String(n).padStart(12, "0")}`,
      company_id: company.me.companyId,
      author_id: by,
      assignee_id: f.to,
      department_id: f.dept === undefined ? sales : f.dept,
      delegated_from: f.from ?? null,
      parent_task_id: null,
      passed_to: null,
      passed: null,
      group_id: null,
      title: f.title,
      body: null,
      status: f.status,
      priority: "normal",
      deadline: f.deadline === null ? null : at(f.deadline ?? 50),
      created_at: created,
      updated_at: created,
      accepted_at: f.status === "sent" ? null : created,
      completed_at: null,
      closed_at: f.status === "done" ? at(-1) : null,
      scheduled_send_at: null,
      source: "typed",
      source_audio_path: null,
      source_transcript: null,
      recurrence_rule_id: null,
      recurrence_on: null,
      assignee: { full_name: name(f.to) },
      author: { full_name: name(by) },
      question: null,
      question_id: null,
      question_at: null,
      decline_reason: null,
      time_request: null,
      suggestion: null,
      nudged_at: null,
      partial: false,
      rework_comment: null,
      last_message: null,
      seen_seq: 0,
      // the chain's columns (D-269): only a subtask accepted by its head while the order above is open carries them
      above_status: null,
      above_lane: null,
      ...f.board,
    } as unknown as BoardTask;
  };
  const said = (text: string, sender: string) => ({ last_message: { id: `m-${n}`, content: text, type: "text", sender_id: sender, seq: 3, created_at: at(-0.4) } }) as Partial<BoardTask>;

  /* ---- the pieces a day is put together from ---- */
  const working = (): BoardTask[] => [
    make({ to: who(0), status: "accepted", title: TITLES.price, deadline: 26 }),
    make({ to: who(0), status: "accepted", title: TITLES.site, deadline: 70 }),
    make({ to: who(1), status: "accepted", title: TITLES.call, deadline: 28 }),
    make({ to: who(2), status: "accepted", title: TITLES.kp, deadline: 6 }),
    make({ to: who(3), status: "accepted", title: TITLES.stock, deadline: 96 }),
    make({ to: who(6), status: "accepted", title: TITLES.act, deadline: null }),
    make({ to: who(2), status: "done", title: TITLES.report, deadline: -5 }),
  ];
  const decisions = (): BoardTask[] => [
    make({ to: who(1), status: "pending_review", title: TITLES.report, deadline: 3, board: said("Готово: свёл по всем дилерам, файл в переписке", who(1)) }),
    make({ to: who(3), status: "accepted", title: TITLES.cement, deadline: 30, board: { question: "Скидку просить от объёма или от суммы договора?", question_id: "q1", question_at: at(-0.5) } }),
    make({ to: who(4), status: "declined", title: TITLES.claims, created: 6, board: { decline_reason: "На этой неделе закрываю инвентаризацию", suggestion: { id: who(6), name: name(who(6)) } as BoardTask["suggestion"] } }),
    make({ to: who(2), status: "accepted", title: TITLES.kp, deadline: 4, board: { time_request: { id: "r1", proposed: at(52), words: "жду цены от логистов", at: at(-1), senderId: who(2) } as BoardTask["time_request"] } }),
  ];
  const late = (): BoardTask[] => [
    make({ to: who(0), status: "accepted", title: TITLES.ship, deadline: -27, created: 60 }),
    make({ to: who(3), status: "accepted", title: TITLES.stock, deadline: -3, created: 40 }),
  ];
  const stale = (): BoardTask[] => [make({ to: who(6), status: "sent", title: TITLES.act, created: 2.4, deadline: 20 })];
  const fresh = (): BoardTask[] => [make({ to: who(7), status: "sent", title: TITLES.claims, created: 0.1, deadline: 44 })];
  const bossOrder = (): BoardTask[] => [make({ to: who(4), by: director, dept: null, status: "accepted", title: TITLES.truck, deadline: 2 })];
  const ownOrders = (): TaskWithPeople[] => [
    make({ to: marat, by: director, dept: null, status: "sent", title: TITLES.contract, created: 0.7, deadline: 24 }),
    make({ to: marat, by: director, dept: null, status: "rework", title: TITLES.debt, created: 48, deadline: 5 }),
    // in work with its deadline two hours away («Срок близко» calls him), and the director's word on it not read yet
    make({ to: marat, by: director, dept: null, status: "accepted", title: TITLES.bank, created: 25, deadline: 2, board: said("Банк просит выписку за квартал — возьмите с собой", director) }),
    // what does not call him — the cards under «Ваши дела»: one going in time, one handed in
    make({ to: marat, by: director, dept: null, status: "accepted", title: TITLES.kp, created: 30, deadline: 50 }),
    make({ to: marat, by: director, dept: null, status: "pending_review", title: TITLES.claims, created: 52, deadline: 20 }),
  ];

  let rows: BoardTask[] = [];
  let own: TaskWithPeople[] = [make({ to: marat, by: director, dept: null, status: "accepted", title: TITLES.bank, created: 25, deadline: 28 })];
  let reportStates: readonly ("submitted" | "pending" | "missed")[] = ["submitted", "submitted", "pending", "submitted", "submitted", "pending"];
  let unreached = new Set<string>();
  let points = [180, 140, 95, 60, 30, 0, 0, 0];

  if (which === "quiet") {
    rows = [...working(), ...fresh(), ...bossOrder()];
    reportStates = ["submitted", "submitted", "submitted", "submitted", "pending", "submitted"];
  }
  if (which === "decisions") {
    rows = [...decisions(), ...working().slice(0, 4), ...stale(), ...bossOrder()];
    unreached = new Set([who(7)]);
  }
  if (which === "overdue") {
    // Стас carries a lot; two of his people are late; one order nobody takes
    rows = [
      ...late(),
      make({ to: who(1), status: "pending_review", title: TITLES.report, deadline: 3, board: said("Отчёт собрал, посмотрите раздел по рознице", who(1)) }),
      ...working(),
      make({ to: who(0), status: "accepted", title: TITLES.claims, deadline: 12 }),
      make({ to: who(0), status: "accepted", title: TITLES.cement, deadline: 31 }),
      make({ to: who(0), status: "sent", title: TITLES.truck, created: 0.2, deadline: 29 }),
      ...stale(),
      make({ to: who(7), status: "sent", title: TITLES.debt, created: 5, deadline: 27 }),
    ];
    reportStates = ["pending", "submitted", "pending", "pending", "submitted", "pending"];
    unreached = new Set([who(7)]);
    points = [120, 110, 40, 0, 0, 0, 0, 0];
  }
  if (which === "own") {
    rows = [...working(), ...bossOrder()];
    own = ownOrders();
  }
  if (which === "big") {
    const many: BoardTask[] = [];
    crew.forEach((person, index) => {
      const group = company.departments.find((one) => one.id === person.department_id);
      // a group with a head of its own gives its people their work: that head decides it (D-224)
      const ownHead = group && group.id !== sales && group.head_id && group.head_id !== person.id ? group.head_id : null;
      const base = { to: person.id, by: ownHead ?? marat, dept: ownHead ? group!.id : sales };
      const kind = index % 6;
      if (kind === 0) many.push(make({ ...base, status: "accepted", title: TITLES.price, deadline: 26 + index }), make({ ...base, status: "accepted", title: TITLES.site, deadline: 90 }));
      if (kind === 1) many.push(make({ ...base, status: "pending_review", title: TITLES.report, deadline: 5, board: said("Готово, проверьте", person.id) }));
      if (kind === 2) many.push(make({ ...base, status: "accepted", title: TITLES.ship, deadline: -20 + index, created: 70 }));
      if (kind === 3) many.push(make({ ...base, status: "accepted", title: TITLES.call, deadline: 30 }), make({ ...base, status: "sent", title: TITLES.act, created: index % 2 ? 3 : 0.2, deadline: 22 }));
      if (kind === 4 && index % 12 === 4) many.push(make({ ...base, status: "accepted", title: TITLES.cement, deadline: 40, board: { question: "Можно сдвинуть на понедельник?", question_id: `q${index}`, question_at: at(-1) } }));
    });
    rows = many;
    reportStates = ["submitted", "pending", "submitted", "pending", "missed", "submitted"];
    unreached = new Set([who(3), who(9), who(15)]);
    points = [240, 210, 160, 120, 90, 60, 30, 10];
  }
  if (which === "relay") {
    // his orders from the director, each passed down to one of his people — the work at every step of
    // the chain (D-269): not taken yet, in work, sent back, handed in to him, refused; one of them has
    // no deadline. And one more passed down and late: it calls him, so it stands on top
    const step = (index: number, status: TaskStatus, deadline: number | null, title: string, board?: Partial<BoardTask>) => {
      const order = make({ to: marat, by: director, dept: null, status: "accepted", title, created: 30, deadline });
      const sub = make({ to: who(index), status, title, created: 6, deadline, from: order.id, board });
      return { order, sub };
    };
    const chain = [
      step(0, "sent", 20, TITLES.contract),
      step(1, "accepted", 30, TITLES.bank),
      step(2, "rework", 6, TITLES.debt, { rework_comment: "Нужна разбивка по месяцам" }),
      step(3, "pending_review", 3, TITLES.claims, said("Заявки собрал, файл в переписке", who(3))),
      step(4, "declined", null, TITLES.cement, { decline_reason: "Поставщик в отпуске до понедельника" }),
      step(5, "accepted", -2, TITLES.truck),
    ];
    rows = [...chain.map((one) => one.sub), ...working().slice(0, 2)];
    own = chain.map((one) => one.order);
  }
  if (which === "delegate") {
    // a department with nothing open, and the director's new order to him: the case of the owner's
    // complaint — «Делегировать», the window of «Отменить», the subtask the server makes after it
    rows = [];
    own = [make({ to: marat, by: director, dept: null, status: "sent", title: TITLES.contract, created: 0.3, deadline: 5 })];
    reportStates = ["submitted", "submitted", "submitted", "submitted", "submitted", "submitted"];
  }
  if (which === "handed") {
    // his order passed down, and its work handed in to him: the only thing open in the department
    const order = make({ to: marat, by: director, dept: null, status: "accepted", title: TITLES.claims, created: 26, deadline: 4 });
    rows = [make({ to: who(1), status: "pending_review", title: TITLES.claims, created: 5, deadline: 4, from: order.id, board: { ...said("Заявки собрал, файл в переписке", who(1)), completed_at: at(-0.3) } })];
    own = [order];
    reportStates = ["submitted", "submitted", "submitted", "submitted", "submitted", "submitted"];
  }
  if (which === "away" || which === "standin") {
    // «Опт» is Мади's group: its work is his to decide — until he is away
    const group = company.departments.find((one) => one.parent_id === sales && one.head_id) ?? null;
    const groupHead = group?.head_id ?? "";
    const groupPeople = crew.filter((person) => person.department_id === group?.id && person.id !== groupHead);
    const salesPeople = crew.filter((person) => person.department_id === sales);
    rows = [
      make({ to: salesPeople[0]?.id ?? who(0), status: "pending_review", title: TITLES.report, deadline: 3, board: said("Готово: свёл по всем дилерам", salesPeople[0]?.id ?? "") }),
      make({ to: salesPeople[1]?.id ?? who(1), status: "accepted", title: TITLES.price, deadline: 26 }),
      make({ to: salesPeople[2]?.id ?? who(2), status: "accepted", title: TITLES.call, deadline: 50 }),
      make({ to: groupPeople[0]?.id ?? who(3), by: groupHead, dept: group?.id ?? sales, status: "pending_review", title: TITLES.stock, deadline: 8, board: said("Остатки сверил, расхождений два", groupPeople[0]?.id ?? "") }),
      make({ to: groupPeople[1]?.id ?? who(4), by: groupHead, dept: group?.id ?? sales, status: "accepted", title: TITLES.ship, deadline: -4, created: 30 }),
      make({ to: groupHead, status: "accepted", title: TITLES.kp, deadline: 30 }),
    ];
  }

  const absent = (person: Person): Person => {
    if (which === "away" && person.id === marat) return { ...person, availability: "sick" };
    if (which === "standin") {
      const group = company.departments.find((one) => one.parent_id === sales && one.head_id);
      if (group && person.id === group.head_id) return { ...person, availability: "vacation" };
    }
    return person;
  };
  const people = company.people.map(absent);
  const tree: HeadTree = {
    departments: company.departments.map(({ id, head_id, parent_id }) => ({ id, head_id, parent_id })),
    people: people.map(({ id, is_active, availability, full_name }) => ({ id, is_active, availability, full_name })),
  };

  // the day's rows follow the people as this case made them: who is away owes no report
  const dayRows = people.filter((person) => company.branch.has(person.id)).map((person, index) => {
    const state = person.availability !== "active" ? "away" : reportStates[index % reportStates.length];
    return {
      user_id: person.id,
      full_name: person.full_name,
      position: person.position,
      avatar_url: null,
      availability: person.availability,
      state,
      report: null,
      tasks: [],
      activity: {},
      hours: null,
      reminded: which === "overdue" && index === 3 ? { at: at(-1), by: "auto", sent_at: at(-1), seen_at: null } : null,
    };
  });
  const count = (state: string) => dayRows.filter((row) => row.state === state).length;
  const teamDay = {
    date: new Date(now).toISOString().slice(0, 10),
    today: true,
    workday: true,
    rows: dayRows,
    totals: { team: dayRows.length, submitted: count("submitted"), missed: count("missed"), pending: count("pending"), away: count("away"), excused: 0, handed_over: 0, closed: 0 },
  } as unknown as TeamDay;

  const rated = [company.people.find((person) => person.id === marat), ...crew].filter((person): person is Person => Boolean(person));
  const rating: RatingRow[] = rated
    .map((person, index) => ({ user_id: person.id, display_name: person.full_name, points: points[index === 0 ? 2 : index - 1 < 2 ? index - 1 : index] ?? 0, rank: 0, delta_vs_prev: 0, on_time_pct: null, is_me: person.id === marat }))
    .sort((a, b) => b.points - a.points)
    .map((row, index) => ({ ...row, rank: index + 1 }));

  const announcements = (
    which === "own" || which === "overdue"
      ? [
          {
            id: "00000000-0000-4000-9300-000000000001",
            company_id: company.me.companyId,
            author_id: director,
            created_at: at(-1.5),
            transcript: "Завтра в 9:00 планёрка в переговорной. Всем быть, с собой — статус по своим объектам.",
            audio_path: null,
            author: { full_name: name(director) },
            acks: [],
          },
        ]
      : []
  ) as unknown as Announcement[];

  return { company: { ...company, people }, tree, rows, own, teamDay, rating, unreached, announcements };
}
