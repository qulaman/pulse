/**
 * The made-up days of the employee's home sandbox (D-264, CONTRACT «Песочница») — in the shapes the
 * screen's own reads get from the network (the rows of PostgREST, the answer of `my_daily_report`),
 * so the real hooks of `lib/` read them through the sandbox's fetch (`shim.ts`). Nothing here is a
 * real person or a real company.
 */
export const HOME_CASES = ["empty", "new", "work", "soon", "overdue", "rework", "review", "last", "mix", "busy", "checking", "above", "returned", "kept", "loading", "offline", "failed"] as const;
export type HomeCase = (typeof HOME_CASES)[number];

export const CASE_CAPTION: Record<HomeCase, string> = {
  empty: "дел нет",
  new: "новая ждёт",
  work: "в работе",
  soon: "срок близко",
  overdue: "просрочено",
  rework: "доработка",
  review: "всё сдано",
  last: "осталось одно на сегодня: сдать — и день закрыт",
  mix: "всего понемногу",
  busy: "тяжёлый день: новая, пять в работе, две сданы",
  checking: "последнее сдано руководителю и ждёт его проверки (D-269)",
  above: "руководитель принял — ждёт проверки директора (D-269)",
  returned: "директор вернул работу руководителю (D-269)",
  kept: "на телефоне пустая копия, сервер ещё не ответил (М-4)",
  loading: "загрузка",
  offline: "нет связи",
  failed: "дела не прочитались",
};

export type Row = Record<string, unknown>;

export const ME_ID = "5e000000-0000-0000-0000-0000000000e1";
export const COMPANY_ID = "5e000000-0000-0000-0000-0000000000c0";
export const BOSS_ID = "5e000000-0000-0000-0000-00000000b055";
const MATE_ID = "5e000000-0000-0000-0000-0000000000a2";
const DEPARTMENT_ID = "5e000000-0000-0000-0000-0000000000d1";

const BOSS = { full_name: "Тимур Сапаров" };
/** the person's head, who gives the department's orders and checks them first (D-222, D-269) */
const HEAD = { full_name: "Марат Ахметов" };
const HEAD_ID = "5e000000-0000-0000-0000-0000000000a9";
const ME_NAME = { full_name: "Ерлан Бекетов" };
const MATE = { full_name: "Айгуль Нурланова" };

/** Aqtobe is UTC+5 all year: «today» is read on that wall clock. */
const AQTOBE_MS = 5 * 3_600_000;

export type HomeDay = {
  at: number;
  me: { userId: string; companyId: string; role: "employee" | "manager"; isActive: boolean; fullName: string };
  /** every order of the person, the closed ones too — the board read filters them by status */
  tasks: Row[];
  /** the subtasks a head passed down (role=manager) */
  subtasks: Row[];
  threads: Row[];
  announcements: Row[];
  events: Row[];
  report: Row & { report: Row | null; tasks: Row[]; date: string };
  settings: Row;
  balance: number;
  people: Row[];
  departments: Row[];
};

/**
 * `&due=90s` / `&due=50m` / `&due=2h` of the sandboxes — how far from now the leading order's deadline
 * is put, so the last hour of a deadline and its turn to «просрочено» are seen without waiting for them.
 * null — the address does not ask.
 */
export function dueParam(value: string | undefined): number | null {
  const said = /^(\d+(?:\.\d+)?)(s|m|h)$/.exec(value ?? "");
  return said ? Number(said[1]) * { s: 1_000, m: 60_000, h: 3_600_000 }[said[2] as "s" | "m" | "h"] : null;
}

/**
 * `dueInMs` — the deadline of the case's leading order (the first one in hand that has a deadline
 * ahead) is put that far from now (`dueParam`).
 */
export function homeDay(which: HomeCase, role: "employee" | "manager", at: number = Date.now(), dueInMs: number | null = null): HomeDay {
  const iso = (minutesFromNow: number) => new Date(at + minutesFromNow * 60_000).toISOString();
  const ymd = new Date(at + AQTOBE_MS).toISOString().slice(0, 10);
  const task = (n: number, title: string, status: string, extra: Row = {}): Row => ({
    id: `5e000000-0000-0000-0000-00000000000${n}`,
    company_id: COMPANY_ID,
    author_id: BOSS_ID,
    assignee_id: ME_ID,
    parent_task_id: null,
    group_id: null,
    department_id: null,
    delegated_from: null,
    title,
    body: null,
    deadline: null,
    priority: "normal",
    status,
    source: "voice",
    source_audio_path: null,
    source_transcript: null,
    scheduled_send_at: null,
    recurrence_rule_id: null,
    accepted_at: null,
    completed_at: null,
    closed_at: null,
    created_at: iso(-180),
    updated_at: iso(-30),
    passed_to: null,
    recurrence_on: null,
    // where the order above stands, on work the person's head has accepted (D-269, written by SQL alone)
    above_status: null,
    above_lane: null,
    notes: [],
    last: [],
    reads: [],
    assignee: ME_NAME,
    author: BOSS,
    passed: null,
    ...extra,
  });

  // the orders the cases are made of
  const fresh = task(1, "Проверить счета от «Казхрома» и отдать в бухгалтерию", "sent", {
    body: "Три счёта за ноябрь. Сверь суммы с договором.",
    deadline: iso(240),
    created_at: iso(-12),
    updated_at: iso(-12),
    priority: "high",
  });
  const returned = task(2, "Смета по складу №2 — добавить доставку", "rework", {
    deadline: iso(60 * 26),
    created_at: iso(-60 * 30),
    accepted_at: iso(-60 * 26),
    notes: [{ id: "5e0000n2", content: "Нет доставки и разгрузки. Добавь и пришли до обеда.", meta: { rework_comment: true }, created_at: iso(-40), sender_id: BOSS_ID }],
  });
  const late = task(3, "Акт сверки с «Актобе-Энерго»", "accepted", { deadline: iso(-95), created_at: iso(-60 * 32), accepted_at: iso(-60 * 30) });
  const worded = task(4, "Пропуска для проверяющих на пятницу", "accepted", {
    deadline: iso(60 * 50),
    created_at: iso(-60 * 8),
    accepted_at: iso(-300),
    last: [{ id: "5e0000m3", content: "Сколько человек будет? Нужны паспорта всех", type: "text", sender_id: BOSS_ID, seq: 3, created_at: iso(-25), sender: BOSS }],
    reads: [{ last_seq: 2 }],
  });
  const calm = task(5, "Заказать каски и жилеты на объект", "accepted", { deadline: iso(60 * 72), created_at: iso(-60 * 22), accepted_at: iso(-60 * 20) });
  const undated = task(7, "Обновить список подрядчиков", "accepted", { created_at: iso(-60 * 50), accepted_at: iso(-60 * 48) });
  const close = task(8, "Отправить заявку на кран в «СпецТех»", "accepted", { deadline: iso(134), created_at: iso(-60 * 5), accepted_at: iso(-60 * 4) });
  const handed = task(6, "Фото фасада после покраски", "pending_review", { deadline: iso(180), created_at: iso(-60 * 9), accepted_at: iso(-480), completed_at: iso(-50) });
  const handedToo = task(9, "Табель за ноябрь", "pending_review", { deadline: iso(60 * 20), created_at: iso(-60 * 28), accepted_at: iso(-60 * 26), completed_at: iso(-130) });
  // the one order today still asks for: handed in, it closes the day's ring
  const lastOne = { ...task(0, "Отправить заявку на кран в «СпецТех»", "accepted", { deadline: iso(45), created_at: iso(-60 * 5), accepted_at: iso(-60 * 4) }), id: `5e000000-0000-0000-0000-0000000000c9` };
  // a heavy day as it is on most desks: much in hand and going in time, little that calls
  const ids = (n: string) => `5e000000-0000-0000-0000-0000000000${n}`;
  const vacations = { ...task(0, "Согласовать график отпусков склада", "accepted", { deadline: iso(60 * 120), created_at: iso(-60 * 30), accepted_at: iso(-60 * 28) }), id: ids("1a") };
  const extinguishers = { ...task(0, "Проверить огнетушители на складе №1", "accepted", { deadline: iso(60 * 28), created_at: iso(-60 * 12), accepted_at: iso(-60 * 11) }), id: ids("1b") };
  // the department's orders, given by the person's head (D-222): handed in to the head; accepted by the
  // head while the order above waits for the director; that order sent back to the head (D-269)
  const fromHead = { department_id: DEPARTMENT_ID, author_id: HEAD_ID, author: HEAD };
  const toHead = { ...task(0, "Инвентаризация инструмента на складе №2", "pending_review", { ...fromHead, deadline: iso(240), created_at: iso(-60 * 6), accepted_at: iso(-300), completed_at: iso(-40) }), id: ids("2a") };
  const accepted = { ...task(0, "Перечень техники для объекта «Береке»", "done", { ...fromHead, deadline: iso(60 * 5), created_at: iso(-60 * 9), accepted_at: iso(-60 * 8), completed_at: iso(-90), closed_at: iso(-30), above_status: "pending_review", above_lane: "director" }), id: ids("2b") };
  const sentBack = { ...task(0, "Сводка остатков цемента", "done", { ...fromHead, deadline: iso(60 * 7), created_at: iso(-60 * 10), accepted_at: iso(-60 * 9), completed_at: iso(-150), closed_at: iso(-100), above_status: "rework", above_lane: "director" }), id: ids("2c") };
  // closed orders: the ring of the day and the run of «в срок» read them from «Мои дела»
  const closed = [
    task(0, "Заявка на пропуск для подрядчика", "done", { deadline: iso(-60 * 2), created_at: iso(-60 * 9), accepted_at: iso(-60 * 8), completed_at: iso(-60 * 3), closed_at: iso(-60 * 2) }),
    { ...task(0, "Сверка остатков по складу", "done", { deadline: iso(-60 * 20), created_at: iso(-60 * 50), accepted_at: iso(-60 * 48), completed_at: iso(-60 * 26), closed_at: iso(-60 * 25) }), id: "5e000000-0000-0000-0000-0000000000f1" },
    { ...task(0, "Отчёт по ГСМ за неделю", "done", { deadline: iso(-60 * 44), created_at: iso(-60 * 80), accepted_at: iso(-60 * 78), completed_at: iso(-60 * 50), closed_at: iso(-60 * 49) }), id: "5e000000-0000-0000-0000-0000000000f2" },
  ];

  const byCase: Record<HomeCase, Row[]> = {
    empty: [],
    new: [fresh],
    work: [calm, undated],
    soon: [close, calm],
    overdue: [late, calm],
    rework: [returned, calm],
    review: [handed, handedToo],
    last: [lastOne, handed, handedToo],
    mix: [fresh, returned, late, worded, calm, handed],
    busy: [fresh, close, extinguishers, calm, vacations, undated, handed, handedToo],
    checking: [toHead],
    above: [accepted],
    returned: [sentBack],
    // the phone's copy says «nothing», the server has work handed in to the head (`kept`, М-4)
    kept: [toHead],
    loading: [calm],
    offline: [fresh, late, calm, handed],
    failed: [fresh, calm],
  };
  if (dueInMs !== null) {
    const leading = byCase[which].find((row) => ["sent", "accepted", "rework"].includes(String(row.status)) && typeof row.deadline === "string" && new Date(row.deadline).getTime() > at);
    if (leading) leading.deadline = new Date(at + dueInMs).toISOString();
  }
  const tasks = [...byCase[which], ...(which === "empty" ? [] : closed)];

  const message = (seq: number, from: string, content: string, minutes: number): Row => ({
    id: `5e0000m${seq}`,
    task_id: worded.id,
    company_id: COMPANY_ID,
    sender_id: from,
    type: "text",
    content,
    meta: {},
    seq,
    file_path: null,
    created_at: iso(minutes),
    sender: from === BOSS_ID ? BOSS : ME_NAME,
  });
  const threads = [
    message(1, BOSS_ID, "Сделай пропуска для проверяющих к пятнице", -300),
    message(2, ME_ID, "Принял, сегодня закажу", -240),
    message(3, BOSS_ID, "Сколько человек будет? Нужны паспорта всех", -25),
  ];

  const rich = which === "mix" || which === "offline";
  const announcements: Row[] = rich
    ? [{ id: "5e0000a1", company_id: COMPANY_ID, author_id: BOSS_ID, audio_path: null, created_at: iso(-70), transcript: "Всем: завтра в 9:00 планёрка в большом зале, без опозданий.", author: BOSS, acks: [] }]
    : [];
  const event = (id: string, title: string, startsIn: number, status: string, location: string | null): Row => ({
    id,
    company_id: COMPANY_ID,
    author_id: BOSS_ID,
    title,
    body: null,
    location,
    starts_at: iso(startsIn),
    ends_at: iso(startsIn + 60),
    remind_before_min: 30,
    everyone: false,
    private: false,
    reminded_at: null,
    cancelled_at: null,
    audio_path: null,
    source_transcript: null,
    inbox_item_id: null,
    created_at: iso(-600),
    updated_at: iso(-600),
    recurrence_rule_id: null,
    recurrence_on: null,
    participants: [
      { person: BOSS, reason: null, status: "going", user_id: BOSS_ID, event_id: id, created_at: iso(-600), responded_at: iso(-600) },
      { person: ME_NAME, reason: null, status, user_id: ME_ID, event_id: id, created_at: iso(-600), responded_at: status === "invited" ? null : iso(-500) },
    ],
  });
  const events: Row[] = rich
    ? [event("5e0000c1", "Планёрка по объекту «Береке»", 40, "invited", "Кабинет директора")]
    : which === "work" || which === "soon" || which === "busy"
      ? [event("5e0000c2", "Приёмка бетона на объекте", 150, "going", "Склад №2")]
      : [];

  // today's report as `my_daily_report` hands it; `mix` is the evening with the report not in
  const handedToday = tasks.filter((row) => (row.status === "pending_review" || row.status === "done") && String(row.completed_at ?? "") > iso(-60 * 12));
  const report = {
    date: ymd,
    today: true,
    workday: true,
    holiday: false,
    enabled: true,
    report: null as Row | null,
    tasks: handedToday.map((row) => ({ id: row.id, title: row.title, status: row.status, completed_at: row.completed_at, closed_at: row.closed_at, on_time: true })) as Row[],
    suggest: { arrived_at: `${ymd}T09:00:00+05:00`, left_at: new Date(at).toISOString() },
    points: { enabled: true, reward: 1, penalty: 0 },
  };

  const settings: Row = {
    points_enabled: true,
    // `mix` is «вечер с несданным отчётом» whatever the clock says: the company asks from midnight
    daily_report: { enabled: true, ask_from: which === "mix" ? "00:00" : "23:59" },
  };

  const people: Row[] = [
    { id: ME_ID, full_name: ME_NAME.full_name, position: role === "manager" ? "Начальник склада" : "Снабженец", avatar_url: null, role, aliases: [], is_active: true, department_id: DEPARTMENT_ID, availability: "present", company_id: COMPANY_ID },
    { id: MATE_ID, full_name: MATE.full_name, position: "Кладовщик", avatar_url: null, role: "employee", aliases: [], is_active: true, department_id: DEPARTMENT_ID, availability: "present", company_id: COMPANY_ID },
    { id: BOSS_ID, full_name: BOSS.full_name, position: "Директор", avatar_url: null, role: "director", aliases: [], is_active: true, department_id: null, availability: "present", company_id: COMPANY_ID },
  ];
  const departments: Row[] = role === "manager" ? [{ id: DEPARTMENT_ID, company_id: COMPANY_ID, name: "Склад", head_id: ME_ID, parent_id: null, created_at: iso(-60 * 24 * 30) }] : [];
  // a head: the calm order is passed down — «делает Айгуль · в работе»
  const subtasks: Row[] =
    role === "manager" && tasks.includes(calm)
      ? [{ ...task(0, String(calm.title), "accepted", { deadline: calm.deadline, accepted_at: iso(-60 * 3) }), id: "5e000000-0000-0000-0000-0000000000b1", author_id: ME_ID, assignee_id: MATE_ID, assignee: MATE, author: ME_NAME, delegated_from: calm.id, department_id: DEPARTMENT_ID }]
      : [];

  return {
    at,
    me: { userId: ME_ID, companyId: COMPANY_ID, role, isActive: true, fullName: ME_NAME.full_name },
    tasks,
    subtasks,
    threads,
    announcements,
    events,
    report,
    settings,
    balance: which === "empty" ? 0 : 42,
    people,
    departments,
  };
}

/** What the sandbox's «события директора» send in: a new order, as it would come from the director's phone. */
export function incomingTask(day: HomeDay, n: number): Row {
  const now = Date.now();
  const base = day.tasks[0] ?? {};
  return {
    ...base,
    id: `5e000000-0000-0000-0000-0000000001${String(n).padStart(2, "0")}`,
    company_id: COMPANY_ID,
    author_id: BOSS_ID,
    assignee_id: ME_ID,
    parent_task_id: null,
    group_id: null,
    department_id: null,
    delegated_from: null,
    title: n % 2 ? "Встретить машину с цементом у ворот" : "Сфотографировать пломбы на складе №2",
    body: null,
    deadline: new Date(now + 90 * 60_000).toISOString(),
    priority: "normal",
    status: "sent",
    source: "voice",
    source_audio_path: null,
    source_transcript: null,
    scheduled_send_at: null,
    recurrence_rule_id: null,
    accepted_at: null,
    completed_at: null,
    closed_at: null,
    created_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
    passed_to: null,
    recurrence_on: null,
    above_status: null,
    above_lane: null,
    notes: [],
    last: [],
    reads: [],
    assignee: ME_NAME,
    author: BOSS,
    passed: null,
  };
}
