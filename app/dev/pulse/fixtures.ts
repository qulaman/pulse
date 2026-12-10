import type { MascotAct } from "@/components/brand/Mascot";
import type { OrbitBall } from "@/components/pulse/OrbitBalls";
import type { DeskPhase, DeskScene, Urgency } from "@/lib/errands/scene";
import type { CrewTask } from "@/lib/idle/look";
import type { Member } from "@/lib/idle/people";
import { rng } from "@/lib/idle/random";
import type { SaidLine } from "@/lib/pulse/said";
import type { TaskStatus } from "@/lib/tasks/status-text";

const NAMES = [
  "Асхат Нурланов", "Динара Касымова", "Марат Оспанов", "Айгуль Сейтказиева", "Ерлан Бекмуханов", "Дана Жумабаева",
  "Нурлан Абенов", "Жанар Искакова", "Серик Тулегенов", "Алия Мусина", "Бауыржан Сагинтаев", "Гульнара Омарова",
  "Руслан Ким", "Сауле Байжанова", "Тимур Ахметов", "Мадина Ерланова", "Данияр Кенжебеков", "Асель Нургалиева",
  "Ержан Смагулов", "Камила Рахимова", "Арман Жолдасов", "Лаура Сарсенова", "Санжар Альжанов", "Айжан Токтарова",
  "Азамат Кожахметов", "Инна Петренко", "Олжас Бейсенов", "Карина Ли", "Бекзат Муратов", "Меруерт Аманова",
  "Дмитрий Орлов", "Анна Соколова", "Игорь Ткаченко", "Елена Ким", "Кайрат Садыков", "Салтанат Есенова",
  "Жандос Калиев", "Томирис Абдрахманова", "Максат Уразов", "Ботагоз Жакупова",
];
const TITLES = [
  "Сверить остатки на складе", "Подготовить договор с поставщиком", "Отвезти документы в банк", "Собрать отчёт за неделю",
  "Позвонить в «КазТрансСервис»", "Заказать пропуска гостям", "Проверить счёт за аренду", "Обновить прайс-лист",
  "Починить принтер в бухгалтерии", "Встретить делегацию в аэропорту", "Согласовать смету ремонта", "Отправить акты сверки",
];
const QUESTIONS = ["Какой адрес склада?", "Сколько штук брать?", "До обеда успеть?", "Кому отдать документы?"];
const REASONS = ["занят срочным", "нет машины", "не моя зона"];

export type TeamSize = 8 | 20 | 40;

let serial = 0;

export function taskOf(status: TaskStatus, patch: Partial<CrewTask> = {}): CrewTask {
  serial += 1;
  return {
    id: `t-${serial}`,
    title: TITLES[serial % TITLES.length]!,
    status,
    overdue: false,
    question: null,
    unread: false,
    reason: null,
    href: "#",
    ...patch,
  };
}

/** A made-up company, the same one every time, so the two screens stand on the same people. */
export function teamOf(count: TeamSize): Member[] {
  const random = rng(20261210);
  return NAMES.slice(0, count).map((fullName, i) => {
    const tasks: CrewTask[] = [];
    if (random() < 0.5) {
      const many = random() < 0.3 ? 2 + Math.floor(random() * 2) : 1;
      for (let k = 0; k < many; k += 1) {
        const r = random();
        const status: TaskStatus = r < 0.55 ? "accepted" : r < 0.7 ? "sent" : r < 0.83 ? "pending_review" : r < 0.92 ? "rework" : "declined";
        const extra = random();
        tasks.push(
          taskOf(status, {
            overdue: status === "accepted" && extra < 0.12,
            question: status !== "declined" && extra > 0.9 ? QUESTIONS[k % QUESTIONS.length]! : null,
            unread: status !== "declined" && extra > 0.78 && extra <= 0.9,
            reason: status === "declined" ? REASONS[k % REASONS.length]! : null,
          }),
        );
      }
    }
    return { id: `p-${String(i + 1).padStart(2, "0")}`, fullName, alias: null, tasks };
  });
}

export const BALLS: OrbitBall[] = [
  { id: "tasks", label: "Задачи", count: 7, tone: "var(--ok)" },
  { id: "messages", label: "Сообщения", count: 2, tone: "var(--warn)" },
  { id: "ether", label: "Эфир", count: 1, tone: "var(--gold)" },
  { id: "calendar", label: "Календарь", count: 3, tone: "var(--accent)" },
  { id: "rating", label: "Рейтинг", count: 0, tone: "var(--gold)" },
];

/** What the awake face says over its head: where things stand. */
export const SUMMARY: SaidLine = { id: "summary", text: "Две задачи ждут приёмки. Одна просрочена — у Марата." };

export type News = SaidLine & { act: MascotAct | null };

/** Lines of news the remote can send, each with the act the face plays for it. */
export const NEWS: { caption: string; line: Omit<News, "id"> }[] = [
  { caption: "Принял задачу", line: { text: "Асхат принял «Сверить остатки на складе».", tone: "ok", news: true, act: null } },
  { caption: "Сдал работу", line: { text: "Динара сдала «Отчёт за неделю» — ждёт приёмки.", tone: "ok", news: true, act: "catch" } },
  { caption: "Не могу", line: { text: "Марат не может: «нет машины».", tone: "warn", news: true, act: null } },
];

export type ErrandStep = { caption: string; scene: DeskScene | null; phase: DeskPhase; etaLeft: number | null; seen: boolean; urgency: Urgency };

/** One request to the secretary through its whole life, a step per press of the remote. */
export const ERRAND_STEPS: ErrandStep[] = [
  { caption: "нет поручения", scene: null, phase: "rest", etaLeft: null, seen: false, urgency: 0 },
  { caption: "попросил чай", scene: "tea", phase: "asked", etaLeft: null, seen: false, urgency: 0 },
  { caption: "увидел", scene: "tea", phase: "asked", etaLeft: null, seen: true, urgency: 0 },
  { caption: "ждёт долго", scene: "tea", phase: "asked", etaLeft: null, seen: true, urgency: 1 },
  { caption: "ждёт очень долго", scene: "tea", phase: "asked", etaLeft: null, seen: true, urgency: 2 },
  { caption: "принял, несёт", scene: "tea", phase: "doing", etaLeft: 5, seen: true, urgency: 0 },
  { caption: "готово", scene: "tea", phase: "done", etaLeft: null, seen: true, urgency: 0 },
];

/** The rows an open ball's card shows here: stand-ins for the real panels. */
export const CARD_ROWS: Record<string, string[]> = {
  tasks: ["Сверить остатки на складе", "Подготовить договор с поставщиком", "Отвезти документы в банк", "Собрать отчёт за неделю", "Обновить прайс-лист"],
  messages: ["Марат: «Какой адрес склада?»", "Айгуль: «Готово, посмотрите»"],
  ether: ["Планёрка переносится на 10:30"],
  calendar: ["10:30 · Планёрка", "13:00 · Обед с партнёрами", "16:00 · Банк"],
  rating: ["1 · Динара — 48", "2 · Асхат — 41", "3 · Айгуль — 37"],
  secretary: [],
};
