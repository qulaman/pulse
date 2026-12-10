import type { Department } from "@/lib/people/org";
import type { Person } from "@/lib/people/queries";
import type {
  DailyReport,
  DailyReportReminder,
  DailyReportTask,
  DailyReportWorkTask,
  DayLoad,
  FeedDay,
  FeedReport,
  PersonDailyReport,
  ReportsFeedPage,
  TeamDay,
  TeamDayRow,
  TeamPeriod,
  TeamPeriodRow,
} from "@/lib/daily-report/types";
import type { TabelMark } from "@/lib/daily-report/tabel";
import { addDays, weekdayOf, type Ymd } from "@/lib/datetime/calendar";
import type { Me } from "@/lib/tasks/queries";

/**
 * The team's daily reports on fixtures (Q6b): a director and Марат, the head of «Продажи» (with
 * «Опт» under it), and somebody of «Склад» outside his branch. What the database answers each of
 * them — the director the company, the head his branch only — is made here, in the answers' own
 * shapes, so the sandbox seeds the very caches the screens read. Nothing is read or written.
 */

const id = (n: number) => `00000000-0000-4000-9100-${String(n).padStart(12, "0")}`;

export const COMPANY = id(1);
export const DEPT = { sales: id(11), whole: id(12), store: id(13) };
export const DIRECTOR_ID = id(21);
export const MARAT_ID = id(22);

const SHORT = ["Стас Ковалев", "Айгуль Сейтказиева", "Мади Каримов", "Дана Жумабаева", "Ерлан Бекмуханов", "Гульнара Оспанова", "Нурлан Ахметов", "Сауле Тлеубаева", "Асель Мукашева", "Тимур Ибраев"];
const LONG = ["Александра-Виктория Константинопольская-Набережная", "Нурсултан-Батырхан Жанабергенов-Кулмухамбетов", "Гульжанат Сагынбековна Тлеубердиева-Оразбаева"];
const OTHERS = ["Бауыржан Склад", "Жанна Кладовщица", "Олжас Водитель", "Камила Логист"];

const AT = "2026-10-01T04:00:00.000Z";

function person(n: number, name: string, role: Person["role"], department: string | null): Person {
  return {
    id: id(n),
    company_id: COMPANY,
    first_seen_at: null,
    full_name: name,
    role,
    position: role === "manager" ? "Руководитель продаж" : role === "director" ? "Директор" : "Менеджер",
    is_active: true,
    availability: "active",
    away_until: null,
    avatar_url: null,
    aliases: [],
    department_id: department,
    manager_id: null,
    settings: {},
    streak_count: 0,
    streak_updated_at: null,
    telegram_chat_id: null,
    client_request_id: null,
    created_at: AT,
  } as Person;
}

export type Case = { as: "director" | "head"; n: number; long: boolean };

export const DEPARTMENTS: Department[] = [
  { id: DEPT.sales, company_id: COMPANY, name: "Продажи", head_id: MARAT_ID, parent_id: null, created_at: AT, updated_at: AT },
  { id: DEPT.whole, company_id: COMPANY, name: "Опт", head_id: null, parent_id: DEPT.sales, created_at: AT, updated_at: AT },
  { id: DEPT.store, company_id: COMPANY, name: "Склад", head_id: null, parent_id: null, created_at: AT, updated_at: AT },
];

export const ME: Record<Case["as"], Me> = {
  director: { userId: DIRECTOR_ID, companyId: COMPANY, role: "director", isActive: true, fullName: "Аян Сапаров" },
  head: { userId: MARAT_ID, companyId: COMPANY, role: "manager", isActive: true, fullName: "Марат Оспанов" },
};

/** The company: the director, Марат, his branch of `n` (the long names first under `long`), and «Склад». */
export function companyPeople(c: Case): { people: Person[]; branch: Person[] } {
  const names = c.long ? [...LONG, ...SHORT, ...SHORT.map((name) => `${name} 2`), ...SHORT.map((name) => `${name} 3`)] : [...SHORT, ...SHORT.map((name) => `${name} 2`), ...SHORT.map((name) => `${name} 3`)];
  const branch = names.slice(0, c.n).map((name, index) => person(100 + index, name, "employee", index % 3 === 2 ? DEPT.whole : DEPT.sales));
  const others = OTHERS.map((name, index) => person(200 + index, name, "employee", DEPT.store));
  const people = [person(21, "Аян Сапаров", "director", null), person(22, "Марат Оспанов", "manager", DEPT.sales), ...branch, ...others];
  return { people, branch };
}

const WORDS = [
  "Обзвонил клиентов по акции, двое готовы подписать на следующей неделе. Подготовил КП для «Казцинка».",
  "Сверка с поставщиком цемента — расхождение 2 мешка, разбираемся.",
  "Встреча на объекте, приняли первый этап. Фото в задаче.",
  "",
  "Отгрузили заказ 1184, водитель вернулся в 16:40. Документы сданы в бухгалтерию.",
];

const task = (key: string, title: string, done: boolean): DailyReportTask => ({ id: `t-${key}`, title, status: done ? "done" : "pending_review", completed_at: null, closed_at: null, on_time: done });

/** Seeded by the day and the person: the same picture on every run. */
function roll(day: Ymd, index: number): number {
  let h = index * 31 + 7;
  for (const ch of day) h = (h * 33 + ch.charCodeAt(0)) % 9973;
  return h % 10;
}

/** Monday to Friday (`weekdayOf`: Monday 0). */
function isWorkday(day: Ymd): boolean {
  return weekdayOf(day) <= 4;
}

function at(day: Ymd, hm: string): string {
  return new Date(`${day}T${hm}:00+05:00`).toISOString();
}

/**
 * D-270: the person's word for the day by the roll — every one of the four, none said, and
 * `undefined` for a report from before the migration (neither field at all).
 */
const LOADS: (DayLoad | null | undefined)[] = [null, "normal", "hard", null, "rush", "light", undefined, "normal", "hard", null];

const WORK_TITLES = ["Смета по Северному", "КП для «Казцинка»", "Акт сверки с «Арман-Металл»", "Договор поставки цемента на 2027 год — согласовать с юристом", "Пропуска на объект", "Заявка на технику"];

/**
 * D-270: the tasks in hand by the roll — none, one due that evening, or six (a return among them, one
 * without a deadline). Roll 3 — no words and no day's tasks — holds one: the card's «только задачи в
 * работе» (the server takes no such report — D-155 §7 — the line is a guard, drawn here to be seen).
 */
function inWork(day: Ymd, r: number): DailyReportWorkTask[] {
  if (r % 3 === 1 || r === 3) return [{ id: `w-${day}-0`, title: WORK_TITLES[0], status: "accepted", deadline: at(day, "18:00") }];
  if (r % 3 === 0) return [];
  return WORK_TITLES.map((title, i) => ({
    id: `w-${day}-${i}`,
    title,
    status: i === 2 ? "rework" : i === 1 ? "in_progress" : "accepted",
    deadline: i === 3 ? null : at(addDays(day, i), "18:00"),
  }));
}

function report(p: Person, day: Ymd, index: number, today: Ymd): DailyReport {
  const r = roll(day, index);
  const words = WORDS[r % WORDS.length];
  const checked = day < today && r % 3 === 0;
  const seen = checked || (day < today && r % 2 === 0) || (day === today && r === 4);
  const load = LOADS[r];
  return {
    ...(load === undefined ? {} : { day_load: load, in_work: inWork(day, r) }),
    id: `r-${p.id.slice(-4)}-${day}`,
    user_id: p.id,
    report_date: day,
    status: "submitted",
    arrived_at: null,
    left_at: null,
    summary: words || null,
    tasks: r % 2 === 0 ? [task(`${day}-${index}`, "Сверить договор с «Арман-Металл»", r % 4 === 0)] : [],
    submitted_at: at(day, `1${7 + (r % 2)}:${String(10 + r * 4).padStart(2, "0")}`),
    updated_at: at(day, `1${7 + (r % 2)}:${String(10 + r * 4).padStart(2, "0")}`),
    points: 1,
    excused_at: null,
    excused_reason: null,
    seen_at: seen ? at(day, "18:40") : null,
    checked_at: checked ? at(day, "19:05") : null,
    checked_by: checked ? DIRECTOR_ID : null,
    changed_after_check_at: !checked && r === 7 && day < today ? at(day, "19:12") : null,
  };
}

/** Whose day it is on a day: handed in, missed, or (today) still to come. */
function stateOf(day: Ymd, index: number, today: Ymd): "submitted" | "missed" | "pending" | "off" {
  if (!isWorkday(day)) return "off";
  const r = roll(day, index);
  if (day === today) return r < 5 ? "submitted" : "pending";
  return r === 9 ? "missed" : "submitted";
}

const feedReport = (p: Person, r: DailyReport): FeedReport => ({ ...r, full_name: p.full_name, position: p.position, avatar_url: null });

/** «Подряд»: the last week, today on top. */
export function feedPage(readers: readonly Person[], today: Ymd): ReportsFeedPage {
  const days: FeedDay[] = [];
  for (let back = 0; back < 7; back += 1) {
    const day = addDays(today, -back);
    const reports: FeedReport[] = [];
    const missed: FeedDay["missed_people"] = [];
    let pending = 0;
    readers.forEach((p, index) => {
      const state = stateOf(day, index, today);
      if (state === "submitted") reports.push(feedReport(p, report(p, day, index, today)));
      if (state === "missed") missed.push({ user_id: p.id, full_name: p.full_name, avatar_url: null, excused: index % 4 === 1, report_id: `m-${p.id}-${day}` });
      if (state === "pending") pending += 1;
    });
    const workday = isWorkday(day);
    const excused = missed.filter((m) => m.excused).length;
    days.push({
      date: day,
      today: day === today,
      workday,
      due: workday ? readers.length : 0,
      submitted: reports.length,
      missed: missed.length - excused,
      excused,
      pending,
      reports,
      missed_people: missed,
    });
  }
  return { days, from: addDays(today, -6), next_before: null };
}

const REMINDED: DailyReportReminder[] = [
  { at: "", by: "director", by_id: DIRECTOR_ID, sent_at: "x", seen_at: "x" },
  { at: "", by: "manager", by_id: MARAT_ID, sent_at: "x", seen_at: null },
  { at: "", by: "auto", by_id: null, sent_at: null, seen_at: null },
];

/** Today's roll call. */
export function teamDay(readers: readonly Person[], today: Ymd): TeamDay {
  const rows: TeamDayRow[] = readers.map((p, index) => {
    const state = stateOf(today, index, today);
    const reminded = state === "pending" && index % 2 === 1 ? { ...REMINDED[index % 3], at: at(today, "18:00") } : null;
    return {
      user_id: p.id,
      full_name: p.full_name,
      position: p.position,
      avatar_url: null,
      availability: "active",
      state: state === "off" ? "off" : state,
      report: state === "submitted" ? report(p, today, index, today) : null,
      tasks: [],
      activity: { accepted: 1, handed_over: 1, closed: 0, messages: 2 },
      hours: null,
      reminded,
    };
  });
  const count = (s: TeamDayRow["state"]) => rows.filter((row) => row.state === s).length;
  return {
    date: today,
    today: true,
    workday: isWorkday(today),
    rows,
    totals: { team: rows.length, submitted: count("submitted"), missed: count("missed"), pending: count("pending"), away: count("away"), excused: 0, handed_over: rows.length, closed: 0 },
  };
}

/** The period's sums and its days. */
export function teamPeriod(readers: readonly Person[], from: Ymd, to: Ymd, today: Ymd): TeamPeriod {
  const dates: Ymd[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) dates.push(day);
  const past = dates.filter((day) => day <= today);
  const rows: TeamPeriodRow[] = readers.map((p, index) => {
    const states = past.map((day) => stateOf(day, index, today));
    const workdays = states.filter((s) => s !== "off").length;
    const submitted = states.filter((s) => s === "submitted").length;
    const missed = states.filter((s) => s === "missed").length;
    return {
      user_id: p.id,
      full_name: p.full_name,
      position: p.position,
      avatar_url: null,
      workdays,
      submitted,
      missed,
      excused: 0,
      submit_rate: workdays ? submitted / workdays : null,
      avg_arrived: null,
      avg_left: null,
      avg_hours: null,
      hours_total: 0,
      handed_over: submitted,
      closed: 0,
      on_time: submitted,
      late: 0,
      points: submitted - missed * 10,
      usual_submitted: "17:30",
    };
  });
  const days = dates.map((day) => {
    const states = readers.map((_, index) => (day <= today ? stateOf(day, index, today) : "off"));
    return {
      date: day,
      workday: isWorkday(day),
      submitted: states.filter((s) => s === "submitted").length,
      missed: states.filter((s) => s === "missed").length,
      excused: 0,
      handed_over: 0,
      closed: 0,
    };
  });
  const submitted = rows.reduce((sum, row) => sum + row.submitted, 0);
  const missed = rows.reduce((sum, row) => sum + row.missed, 0);
  return {
    from,
    to,
    rows,
    days,
    totals: { team: rows.length, submitted, missed, excused: 0, submit_rate: submitted + missed ? submitted / (submitted + missed) : null, handed_over: 0, closed: 0, hours_total: 0 },
  } as TeamPeriod;
}

/**
 * A person's month for «Дневник»: the reports handed in (some seen, checked, changed after the
 * check), the missed days — one disputed (open, or settled for every other person), one excused.
 * `head` — the answer a head gets: the dispute without the person's words (Q6b).
 */
export function personReports(p: Person, index: number, from: Ymd, to: Ymd, today: Ymd, head = false): PersonDailyReport[] {
  const rows: PersonDailyReport[] = [];
  let missed = 0;
  for (let day = from; day <= to && day <= today; day = addDays(day, 1)) {
    const state = stateOf(day, index, today);
    if (state === "submitted") rows.push({ ...report(p, day, index, today), dispute: null });
    if (state === "missed") {
      missed += 1;
      rows.push({
        ...report(p, day, index, today),
        id: `m-${p.id.slice(-4)}-${day}`,
        status: "missed",
        summary: null,
        tasks: [],
        // D-270: a missed day says no word and holds no snapshot
        day_load: null,
        in_work: [],
        submitted_at: null,
        points: -10,
        seen_at: null,
        checked_at: null,
        checked_by: null,
        changed_after_check_at: null,
        excused_at: missed === 2 ? at(day, "20:00") : null,
        excused_reason: missed === 2 ? "Весь день на объекте без связи" : null,
        // a head gets the dispute without the person's words (Q6b); every other person's is settled already
        dispute:
          missed === 1
            ? { id: `d-${day}`, transaction_id: `x-${day}`, text: head ? null : "Сдавал с телефона, не прошло — есть скрин", created_at: at(day, "21:00"), resolved: index % 2 === 1 }
            : null,
      });
    }
  }
  return rows.sort((a, b) => b.report_date.localeCompare(a.report_date));
}

/**
 * The reader's own «Прошлые отчёты» (`view=entry`): the ten days before today, newest first — words,
 * tasks of the day, a word for the day or none, the work in hand (D-270), a miss among them.
 */
export function myHistory(p: Person, today: Ymd): DailyReport[] {
  return personReports(p, 3, addDays(today, -10), addDays(today, -1), today);
}

/** The табель's cells: person → day → its report. */
export function periodMarks(readers: readonly Person[], from: Ymd, to: Ymd, today: Ymd): Map<string, Map<string, TabelMark>> {
  const marks = new Map<string, Map<string, TabelMark>>();
  readers.forEach((p, index) => {
    const days = new Map<string, TabelMark>();
    for (let day = from; day <= to && day <= today; day = addDays(day, 1)) {
      const state = stateOf(day, index, today);
      if (state === "submitted" || state === "missed") days.set(day, { status: state, arrived_at: null, left_at: null, excused_at: null, excused_reason: null });
    }
    marks.set(p.id, days);
  });
  return marks;
}
