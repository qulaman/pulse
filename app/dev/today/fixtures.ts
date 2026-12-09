import type { PersonRow } from "@/components/desk/today/PeopleNow";
import { lookOf } from "@/lib/idle/look";
import { tasksOf, type BoardRow } from "@/lib/idle/people";
import type { Department } from "@/lib/people/org";
import type { Person } from "@/lib/people/queries";

/**
 * Made-up companies for /dev/today (D-239), dev only: «Люди» of «Сегодня» by department. Nothing
 * here reaches the database; the same company every time, so two screenshots can be compared.
 */
export type TodayCase = "flat" | "three" | "eight" | "fifty" | "long";
export const CASES: { key: TodayCase; label: string }[] = [
  { key: "flat", label: "Без отделов" },
  { key: "three", label: "3 отдела" },
  { key: "eight", label: "8 отделов с группами" },
  { key: "fifty", label: "50 человек" },
  { key: "long", label: "Длинные названия и имена" },
];

const COMPANY = "dev-company";
const AT = "2026-11-29T04:00:00Z";
/** The sandbox's moment: the circles' deadlines are said against it. */
export const NOW = new Date("2026-11-30T07:30:00Z");

function profile(id: string, full_name: string, more: Partial<Person> = {}): Person {
  return {
    id,
    first_seen_at: null,
    full_name,
    company_id: COMPANY,
    role: "employee",
    position: null,
    aliases: [],
    availability: "active",
    avatar_url: null,
    away_until: null,
    client_request_id: null,
    created_at: AT,
    is_active: true,
    department_id: null,
    manager_id: null,
    settings: {},
    streak_count: 0,
    streak_updated_at: null,
    telegram_chat_id: null,
    ...more,
  };
}

function department(id: string, name: string, head_id: string | null = null, parent_id: string | null = null): Department {
  return { id, name, head_id, parent_id, company_id: COMPANY, created_at: AT, updated_at: AT };
}

const NAMES = [
  "Асхат Нурланов", "Динара Касымова", "Марат Оспанов", "Айгуль Сейтказиева", "Ерлан Бекмуханов", "Дана Жумабаева",
  "Нурлан Абенов", "Жанар Искакова", "Серик Тулегенов", "Алия Мусина", "Бауыржан Сагинтаев", "Гульнара Омарова",
  "Руслан Ким", "Сауле Байжанова", "Тимур Ахметов", "Мадина Ерланова", "Данияр Кенжебеков", "Асель Нургалиева",
  "Ержан Смагулов", "Камила Рахимова", "Арман Жолдасов", "Лаура Сарсенова", "Санжар Альжанов", "Айжан Токтарова",
  "Азамат Кожахметов", "Инна Петренко", "Олжас Бейсенов", "Карина Ли", "Бекзат Муратов", "Меруерт Аманова",
  "Дмитрий Орлов", "Анна Соколова", "Игорь Ткаченко", "Елена Ким", "Кайрат Садыков", "Салтанат Есенова",
  "Жандос Калиев", "Томирис Абдрахманова-Сейдахметова", "Максат Уразов", "Ботагоз Жакупова", "Нуржан Тасмагамбетов", "Акмарал Серикова",
  "Галым Исабеков", "Жулдыз Ахметжанова", "Талгат Бейсембаев", "Динмухамед Ержанов", "Айдана Сулейменова", "Ринат Галиев",
  "Зарина Абишева", "Бахыт Нуржанов", "Марат Ахметов",
];

const director = profile("p-boss", "Ерлан Сапаров", { role: "director", position: "Директор" });
const wall = profile("p-tv", "Экран в холле", { role: "tv" });

/** 60 letters exactly: the longest name a department may have. */
const LONG_NAME = "Отдел снабжения строительных объектов и складского хозяйства";

type Company = { people: Person[]; departments: Department[] };

const crew = (count: number, from = 0) => NAMES.slice(from, from + count).map((name, i) => profile(`p-${String(from + i + 1).padStart(2, "0")}`, name));
const placeIn = (people: Person[], ids: number[], d: Department) => ids.forEach((i) => (people[i].department_id = d.id));
const heads = (people: Person[], departments: Department[]) => {
  for (const d of departments) {
    const head = people.find((p) => p.id === d.head_id);
    if (head) head.role = "manager";
  }
};

/** The company of a case: the director and the wall first (they are no rows), then the people. */
export function companyOf(which: TodayCase): Company {
  if (which === "flat") {
    const people = crew(12);
    people[11].role = "secretary";
    people[4].availability = "vacation";
    return { people: [director, wall, ...people], departments: [] };
  }

  if (which === "three") {
    const people = crew(14);
    const sales = department("d-sales", "Продажи", people[2].id);
    const store = department("d-store", "Склад");
    const books = department("d-books", "Бухгалтерия", people[3].id);
    placeIn(people, [2, 0, 4, 5, 6, 7], sales);
    placeIn(people, [8, 9, 10], store);
    placeIn(people, [3, 1], books);
    heads(people, [sales, store, books]);
    people[12].role = "secretary";
    people[12].position = "Секретарь";
    people[13].role = "shopkeeper";
    people[9].availability = "sick";
    return { people: [director, wall, ...people], departments: [sales, store, books] };
  }

  if (which === "eight") {
    // eight at the top; «Продажи» three levels down; a vacancy; one with nobody; one with people only
    // in its group; a head whose own card says another department
    const people = crew(36);
    const names = ["Продажи", "Бухгалтерия", "Склад", "Юридический отдел", "Логистика и доставка", "Производство", "Кадры", "Снабжение"];
    const tops = names.map((name, i) => department(`d-${i + 1}`, name, i === 2 || i === 7 ? null : people[i * 4].id));
    const opt = department("d-opt", "Опт", people[28].id, tops[0].id);
    const almaty = department("d-almaty", "Филиал Алматы", people[31].id, opt.id);
    const site = department("d-site", "Стройплощадка", people[33].id, tops[7].id);
    tops.slice(0, 7).forEach((d, i) => placeIn(people, [i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 3], d));
    placeIn(people, [28, 29, 30], opt);
    placeIn(people, [31, 32], almaty);
    placeIn(people, [33, 34], site);
    // «Кадры» (6) has nobody: its four sit loose
    for (const i of [24, 25, 26, 27]) people[i].department_id = null;
    tops[6].head_id = null;
    // the head of «Производство» sits, by his card, in «Логистика»
    people[20].department_id = tops[4].id;
    heads(people, [...tops, opt, almaty, site]);
    people[35].role = "secretary";
    people[35].position = "Секретарь";
    people[5].availability = "vacation";
    return { people: [director, wall, ...people], departments: [...tops, opt, almaty, site] };
  }

  if (which === "fifty") {
    const people = crew(50);
    const sales = department("d-sales", "Продажи", people[2].id);
    const opt = department("d-opt", "Опт", people[1].id, sales.id);
    const almaty = department("d-almaty", "Филиал Алматы", people[37].id, opt.id);
    const supply = department("d-supply", "Снабжение", null);
    const site = department("d-site", "Стройплощадка «Северный квартал»", people[8].id, supply.id);
    const books = department("d-books", "Бухгалтерия", people[3].id);
    placeIn(people, [2, 0, 4, 5, 6, 10, 11, 12, 13, 14, 15, 16, 17], sales);
    placeIn(people, [1, 18, 19, 20, 21, 22, 23], opt);
    placeIn(people, [37, 38, 39, 40, 41], almaty);
    placeIn(people, [24, 25, 26, 27, 28, 29], supply);
    placeIn(people, [8, 30, 31, 32, 33, 34, 35, 36], site);
    placeIn(people, [3, 42, 43], books);
    heads(people, [sales, opt, almaty, supply, site, books]);
    people[44].role = "secretary";
    people[44].position = "Секретарь";
    people[45].role = "shopkeeper";
    people[9].availability = "vacation";
    people[27].availability = "sick";
    return { people: [director, wall, ...people], departments: [sales, opt, almaty, supply, site, books] };
  }

  // long: the longest name a department may have, a long way of groups, the longest people's names
  const people = [
    profile("p-01", "Томирис Абдрахманова-Сейдахметова"),
    profile("p-02", "Константин Александрович Преображенский"),
    profile("p-03", "Нуржан Тасмагамбетов"),
    profile("p-04", "Динмухамед Ержанов"),
    profile("p-05", "Айгуль Сейтказиева-Нурмухамбетова"),
    profile("p-06", "Бауыржан Сагинтаев"),
    profile("p-07", "Ли"),
    profile("p-08", "Акмарал Серикова"),
    profile("p-09", "Жулдыз Ахметжанова"),
    profile("p-10", "Валентина Христофоровна Великопольская", { role: "secretary", position: "Секретарь" }),
  ];
  const supply = department("d-supply", LONG_NAME, people[1].id);
  const object = department("d-object", "Стройплощадка жилого комплекса «Северный квартал» очередь 2", people[0].id, supply.id);
  const night = department("d-night", "Ночная смена охраны и приёмки материалов на объекте", null, object.id);
  const books = department("d-books", "Бухгалтерия и финансовый контроль филиалов", people[4].id);
  placeIn(people, [1, 2, 3], supply);
  placeIn(people, [0, 5], object);
  placeIn(people, [6, 7], night);
  placeIn(people, [4, 8], books);
  heads(people, [supply, object, night, books]);
  return { people: [director, wall, ...people], departments: [supply, object, night, books] };
}

/** What a person is at, the same every time: the colours and lines the block draws. */
type State = "late" | "work" | "review" | "waiting" | "free" | "dept" | "ask";
const STATES: readonly State[] = ["work", "free", "late", "work", "review", "free", "waiting", "dept", "work", "free", "work"];

const TITLES = ["Сверить остатки по складу", "Подготовить КП для «Казцинка» с доставкой до Риддера", "Обзвонить клиентов по акции", "Отчёт по продажам за неделю", "Отгрузить заказ 1184 до обеда"];

/** Every 22nd from the 4th has a question on a task in work: a circle that waits for the director (D-251). */
function stateOf(index: number): State {
  return index % 22 === 3 ? "ask" : STATES[index % STATES.length];
}

/** The day's report and the channel, the same every time: a few of each word the hint says (D-251). */
function reportOf(index: number, state: State): string | null {
  if (index % 5 === 1) return "нет отчёта";
  if (index % 3 === 0 && state !== "free") return "отчёт 17:40";
  return null;
}
function pushOf(index: number): string | null {
  if (index % 7 === 2) return "уведомления не включены";
  if (index % 13 === 9) return "пуш не прошёл";
  return null;
}

/** The board's rows the circles read (`tasksOf` → `lookOf`): the phone's own look, made from the state. */
function boardOf(person: Person, state: State, n: number): BoardRow[] {
  const title = TITLES[n % TITLES.length];
  const late = "2026-11-28T12:00:00Z";
  const soon = "2026-12-03T13:00:00Z";
  const row = (id: string, more: Partial<BoardRow>): BoardRow => ({ id: `${person.id}-${id}`, assignee_id: person.id, status: "accepted", deadline: soon, title, ...more });
  if (state === "late") return [row("1", { deadline: late }), row("2", { deadline: late, title: TITLES[(n + 1) % TITLES.length] }), row("3", {})];
  if (state === "work") return [row("1", {}), row("2", { title: TITLES[(n + 2) % TITLES.length] })];
  if (state === "review") return [row("1", { status: "pending_review" })];
  if (state === "waiting") return [row("1", { status: "sent" })];
  if (state === "dept") return [row("1", { department: true, from: "Руководитель" })];
  if (state === "ask") return [row("1", { question: "Везти на склад или сразу на объект?" }), row("2", { title: TITLES[(n + 2) % TITLES.length] })];
  return [];
}

const LINE: Record<State, (title: string) => string> = {
  late: (title) => `2 просрочки · «${title}»`,
  work: () => "2 в работе · срок 3 дек. 18:00",
  review: (title) => `сдал на проверку · «${title}»`,
  waiting: (title) => `1 не принята · «${title}»`,
  free: () => "дел нет",
  dept: () => "1 в работе",
  ask: (title) => `вопрос · «${title}»`,
};

/** The block's rows as «Сегодня» makes them (`teamRows`): the team only — never the director or the wall. */
export function rowsOf(people: readonly Person[]): PersonRow[] {
  const team = people.filter((p) => p.is_active && p.role !== "director" && p.role !== "tv");
  return team.map((person, index) => {
    const state = stateOf(index);
    const tasks = boardOf(person, state, index);
    const crew = tasksOf(tasks, NOW.getTime())[person.id] ?? [];
    // the 20th has stepped out for an hour: away, and their line is still their work
    const out = index === 19 && person.availability === "active";
    const off = person.availability !== "active";
    const away = off || out;
    return {
      id: person.id,
      name: person.full_name,
      ring: off ? null : state === "late" ? "danger" : state === "review" || state === "ask" ? "warn" : null,
      line: off ? (person.availability === "vacation" ? "в отпуске" : "на больничном") : LINE[state](tasks[0]?.title ?? ""),
      active: tasks.length,
      report: off ? null : reportOf(index, state),
      push: pushOf(index),
      away,
      until: person.availability === "vacation" ? "до 14 декабря" : out ? "до 15:00" : null,
      look: lookOf(crew),
    };
  });
}
