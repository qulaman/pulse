import type { FaceState } from "@/components/desk/ui/Face";
import type { WorkRow } from "@/lib/people/loads";
import type { Department } from "@/lib/people/org";
import type { Person } from "@/lib/people/queries";

/**
 * Made-up companies for /dev/structure (D-221): nothing here reaches the database. The same company
 * every time, so two screenshots can be compared.
 */
export type StructureCase = "empty" | "one" | "four" | "fifty" | "eight";
export const CASES: { key: StructureCase; label: string }[] = [
  { key: "empty", label: "Пусто" },
  { key: "one", label: "Один отдел" },
  { key: "four", label: "4 отдела" },
  { key: "fifty", label: "50 человек" },
  { key: "eight", label: "8 отделов" },
];

const COMPANY = "dev-company";
const AT = "2026-11-29T04:00:00Z";

export function profile(id: string, full_name: string, more: Partial<Person> = {}): Person {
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

export function department(id: string, name: string, head_id: string | null = null, parent_id: string | null = null): Department {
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
  "Зарина Абишева", "Бахыт Нуржанов",
];
const POSITIONS = ["Менеджер", "Бухгалтер", "Снабженец", "Прораб", "Инженер ПТО", "Водитель", "Кладовщик", "Юрист", "Логист"];

const director = profile("p-boss", "Ерлан Сапаров", { role: "director", position: "Директор" });

/** 60 letters exactly: the longest name a department may have. */
export const LONG_NAME = "Отдел снабжения строительных объектов и складского хозяйства";

/** The company of a case: its people (the director first) and its departments. */
export function companyOf(which: StructureCase): { people: Person[]; departments: Department[] } {
  const crew = (count: number, from = 0) =>
    NAMES.slice(from, from + count).map((name, i) => profile(`p-${String(from + i + 1).padStart(2, "0")}`, name, { position: POSITIONS[(from + i) % POSITIONS.length] }));

  if (which === "empty") return { people: [director, ...crew(5)], departments: [] };

  if (which === "one") {
    const people = crew(6);
    const sales = department("d-sales", "Продажи", people[2].id);
    for (const p of people.slice(0, 4)) p.department_id = sales.id;
    people[2].role = "manager";
    return { people: [director, ...people], departments: [sales] };
  }

  if (which === "four") {
    const people = crew(16);
    const sales = department("d-sales", "Продажи", people[2].id);
    const opt = department("d-opt", "Опт", people[1].id, sales.id);
    const store = department("d-store", "Склад");
    const books = department("d-books", "Бухгалтерия", people[3].id);
    const place = (from: number, to: number, d: Department) => people.slice(from, to).forEach((p) => (p.department_id = d.id));
    place(0, 1, sales);
    place(2, 3, sales);
    place(4, 7, sales);
    place(1, 2, opt);
    place(7, 10, opt);
    place(10, 13, store);
    place(3, 4, books);
    place(13, 14, books);
    for (const head of [people[1], people[2], people[3]]) head.role = "manager";
    people[14].role = "secretary";
    people[14].position = "Секретарь";
    return { people: [director, ...people], departments: [sales, opt, store, books] };
  }

  if (which === "eight") {
    // eight departments on the top level, fifty people, one nested, one vacancy, four loose
    const people = crew(50);
    const names = ["Продажи", "Бухгалтерия", "Склад", LONG_NAME, "Юридический отдел", "Логистика и доставка", "Производство", "Кадры"];
    const departments = names.map((name, i) => department(`d-${i + 1}`, name, i === 2 ? null : people[i * 5].id));
    const nested = department("d-9", "Филиал Алматы", people[42].id, departments[0].id);
    people.forEach((p, i) => {
      if (i >= 46) return;
      p.department_id = i >= 40 ? nested.id : departments[Math.floor(i / 5)].id;
    });
    for (const d of [...departments, nested]) {
      const head = people.find((p) => p.id === d.head_id);
      if (head) head.role = "manager";
    }
    people[9].availability = "vacation";
    return { people: [director, ...people], departments: [...departments, nested] };
  }

  // fifty: three levels, a vacancy, a 60-letter name, long names, a few away
  const people = crew(50);
  const sales = department("d-sales", "Продажи", people[2].id);
  const opt = department("d-opt", "Оптовые продажи и работа с ключевыми клиентами", people[1].id, sales.id);
  const almaty = department("d-almaty", "Филиал Алматы", people[37].id, opt.id);
  const supply = department("d-supply", LONG_NAME, null);
  const site = department("d-site", "Стройплощадка «Северный квартал»", people[8].id, supply.id);
  const books = department("d-books", "Бухгалтерия", people[3].id);
  const place = (ids: number[], d: Department) => ids.forEach((i) => (people[i].department_id = d.id));
  place([2, 0, 4, 5, 6, 10, 11, 12, 13, 14, 15, 16, 17], sales);
  place([1, 18, 19, 20, 21, 22, 23], opt);
  place([37, 38, 39, 40, 41], almaty);
  place([24, 25, 26, 27, 28, 29], supply);
  place([8, 30, 31, 32, 33, 34, 35, 36], site);
  place([3, 42, 43], books);
  for (const i of [1, 2, 3, 8, 37]) people[i].role = "manager";
  people[44].role = "secretary";
  people[44].position = "Секретарь";
  people[9].availability = "vacation";
  people[27].availability = "sick";
  return { people: [director, ...people], departments: [sales, opt, almaty, supply, site, books] };
}

/** The head the sandbox looks through (`?as=head`, D-229): Марат, «Продажи». */
export const HEAD_ID = "p-03";

/**
 * A head's company (D-229): the case's company with one more group under «Продажи» that nobody
 * heads, two of its people moved there — a head's tree with a group and a vacancy.
 */
export function headCompanyOf(which: StructureCase): { people: Person[]; departments: Department[] } {
  const base = companyOf(which === "empty" || which === "one" ? "four" : which);
  const sales = base.departments.find((d) => d.id === "d-sales");
  if (!sales) return base;
  const retail = department("d-retail", "Розница", null, sales.id);
  const moved = base.people.filter((p) => p.department_id === sales.id && p.id !== sales.head_id).slice(-2);
  for (const p of moved) p.department_id = retail.id;
  // one of his people left: history in his «Ушедшие»
  const left = base.people.find((p) => p.department_id === sales.id && p.id !== sales.head_id);
  if (left && which === "fifty") left.is_active = false;
  return { people: base.people, departments: [...base.departments, retail] };
}

const TITLES = [
  "Сверить остатки по складу",
  "Подготовить КП для «Казцинка» с доставкой до Риддера",
  "Обзвонить клиентов по акции",
  "Отчёт по продажам за неделю",
  "Отгрузить заказ 1184 до обеда",
];

/**
 * The open work behind the desk's «Команда» (R17), made from the sandbox's states, the same every
 * time: a department's tasks from its head — late, handed in, not taken — and beside them the
 * director's own orders, one of them late. The director's red reads only his; a head's only his
 * department's. A head's own work and the work of people without a head over them is the director's.
 */
export function workOf(people: readonly Person[], departments: readonly Department[]): WorkRow[] {
  const rows: WorkRow[] = [];
  const late = "2026-11-27T06:00:00Z";
  const later = "2026-12-24T06:00:00Z";
  for (const person of people) {
    const state = stateFor(person);
    const head = departments.find((d) => d.id === person.department_id)?.head_id ?? null;
    // the department's own task, from its head; a head and the people of a vacancy get the director's
    const own = head && head !== person.id ? { author_id: head, department_id: person.department_id } : { author_id: "p-boss", department_id: null };
    const add = (n: number, patch: Partial<WorkRow>) =>
      rows.push({
        id: `w-${person.id}-${n}`,
        title: TITLES[(Number(person.id.replace(/\D/g, "")) + n) % TITLES.length],
        assignee_id: person.id,
        delegated_from: null,
        deadline: later,
        status: "accepted",
        created_at: "2026-11-25T04:00:00Z",
        ...own,
        ...patch,
      });
    if (state === "work") {
      add(1, {});
      add(2, { author_id: "p-boss", department_id: null, deadline: late });
    }
    if (state === "late") {
      add(1, { deadline: late });
      add(2, { author_id: "p-boss", department_id: null });
    }
    if (state === "review") add(1, { status: "pending_review" });
    if (state === "waiting" || state === "stale") add(1, { status: "sent" });
  }
  return rows;
}

/** A ring for each circle, so the tree is seen with its colours: the same every time. */
export function stateFor(person: Person): FaceState | undefined {
  if (person.role === "director") return "quiet";
  if (person.availability !== "active") return "away";
  const n = Number(person.id.replace(/\D/g, "")) || 0;
  return (["work", "free", "work", "late", "review", "waiting", "work", "free", "stale"] as const)[n % 9];
}
