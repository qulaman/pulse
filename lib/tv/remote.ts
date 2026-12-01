import { stepLabel } from "@/lib/mindboard/tree";

import { mapFits } from "./board";
import { tvTime } from "./clock";
import type { TvState } from "./queries";
import {
  awakeUntil,
  boardLive,
  boardPointOf,
  boardViewOf,
  calendarViewOf,
  carouselNext,
  carouselScenes,
  effectiveMode,
  focusRemainingMs,
  guestEndsAt,
  guestOf,
  isNight,
  ratingViewOf,
  roundOn,
  sceneOf,
  wallAsleep,
  type CalendarView,
  type ClockStyle,
  type RatingView,
  type TvScene,
} from "./state";

/**
 * Что пульт говорит директору о стене. Чистые функции: формулировки — часть продукта,
 * и проверяются тестом, а не глазами на телефоне.
 *
 * Квитанция экрана — принцип 8 CLAUDE.md в приложении к ТВ (D-76 §9). Разница между
 * «отправлено» и «на стене» здесь настоящая: директор в кабинете не видит телевизор
 * в коридоре и обязан узнать от пульта, дошла команда или экран висит со вчера.
 * Формулировка та же, что у доставки людям: не «экран не получил», а «не отвечает
 * с 9:14» — пульт сообщает факт, а не ставит диагноз.
 */

export type ReceiptTone = "ok" | "warn" | "muted";
export type WallReceipt = { tone: ReceiptTone; text: string };

/** Киоск отмечается раз в минуту; три пропуска подряд — экран уже не отвечает. */
const STALE_MS = 3 * 60_000;

export const SCENE_LABEL: Record<TvScene, string> = {
  face: "Сегодня",
  clock: "Часы",
  team: "Команда",
  calendar: "Календарь",
  board: "Доска",
  rating: "Рейтинг",
  photos: "Фото",
};

/** Переключатель часов на пульте (D-96): как на стене, так и на клавише. */
export const CLOCK_LABEL: Record<ClockStyle, string> = {
  digital: "Цифры",
  analog: "Стрелки",
};

/** Переключатель вида календаря на пульте (D-98). */
export const CALENDAR_LABEL: Record<CalendarView, string> = {
  week: "Неделя",
  month: "Месяц",
};

/** Период рейтинга на стене (D-123) — те же слова, что у экрана «Рейтинг». */
export const RATING_LABEL: Record<RatingView, string> = {
  week: "Неделя",
  month: "Месяц",
};

/** The scene as the display names it. «Эфир» is the product's announcements, never the wall's screensavers. */
const SCENE_NOW: Record<TvScene, string> = {
  face: "Сегодня",
  clock: "Часы",
  team: "Команда",
  calendar: "Календарь",
  board: "Доска",
  rating: "Рейтинг недели",
  photos: "Фото",
};

export function wallReceipt(state: TvState | null, now: Date): WallReceipt {
  if (!state) return { tone: "muted", text: "Экран ещё не подключался" };

  if (!state.seen_at || now.getTime() - new Date(state.seen_at).getTime() > STALE_MS) {
    return state.seen_at
      ? { tone: "warn", text: `Экран не отвечает с ${sinceWords(new Date(state.seen_at), now)}` }
      : { tone: "muted", text: "Экран ещё не подключался" };
  }

  if ((state.applied_version ?? -1) < state.version) {
    return { tone: "muted", text: "Отправлено, экран ещё не показал" };
  }

  return { tone: "ok", text: "На стене" };
}

const AQTOBE_OFFSET_MS = 5 * 3_600_000;
const DAY_MS = 86_400_000;
const dayIndex = (date: Date) => Math.floor((date.getTime() + AQTOBE_OFFSET_MS) / DAY_MS);
const dayMonthFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Aqtobe", day: "numeric", month: "long" });

/** «09:14» today, «18:40 вчера», «22 ноября» — a bare time of another day reads as today's. */
function sinceWords(at: Date, now: Date): string {
  const days = dayIndex(now) - dayIndex(at);
  if (days <= 0) return tvTime(at);
  if (days === 1) return `${tvTime(at)} вчера`;
  return dayMonthFmt.format(at);
}

/** Название доски на дисплее: длинное режется, чтобы «пункт 3 из 7 · до 21:00» не ушло за край. */
const TITLE_MAX = 24;

function clip(title: string): string {
  const flat = title.replace(/\s+/g, " ").trim();
  return flat.length > TITLE_MAX ? `${flat.slice(0, TITLE_MAX - 1).trimEnd()}…` : flat;
}

/**
 * What is on the wall right now: «Часы», «Марат Ахметов · ещё 7 мин», «Задача «Замер окон» · ещё 7 мин» (D-123),
 * «Доска «Планёрка» · пункт 3 из 7 · до 21:00» (D-102, D-121) — the remote supplies the boards' names and the
 * points of the board on the wall itself — or «Ночь · тусклые часы» while the wall sleeps (D-105): otherwise the
 * remote would promise a face at night. The round is « · по кругу» after the scene (D-123).
 *
 * With a guest in the office the display says so: the wall shows the welcome in place of «Сегодня» and masks
 * the names on every other scene (D-33, D-185) — a guest switched on by hand never switches off by itself, and
 * a display that said «Сегодня» would hide why the wall shows a logo all day.
 *
 * About a board the display says what is seen on the wall, not what was asked for: the map only when it fits
 * (`mapFits`), otherwise the wall draws the list; with a guest and no «Показать гостю» the wall shows the clock
 * and «Доска скрыта» (D-102 §7).
 */
export function wallNow(
  state: TvState | null,
  people: { id: string; full_name: string }[],
  now: Date,
  boards: { id: string; title: string }[] = [],
  extra: {
    points?: boolean;
    guest?: boolean;
    taskTitle?: string | null;
    /** Пункты доски на стене (верхнего уровня, со словами) по порядку — для «пункт 3 из 7» (D-121). */
    boardPoints?: readonly string[];
  } = {},
): string {
  const mode = effectiveMode(state, now);
  const minutes = Math.ceil(focusRemainingMs(state, now) / 60_000);
  if (mode === "employee" && state?.employee_id) {
    const person = people.find((p) => p.id === state.employee_id);
    return `${person?.full_name ?? "Сотрудник"} · ещё ${minutes} мин`;
  }
  if (mode === "task") {
    const title = extra.taskTitle?.trim();
    return `${title ? `Задача «${title}»` : "Одна задача"} · ещё ${minutes} мин`;
  }
  if (wallAsleep(state, now)) return "Ночь · тусклые часы";
  const guest = extra.guest ?? false;
  const scene = sceneOf(state, now, extra.points ?? true, guest);
  // a guest's round is the welcome alone: nothing turns
  const round = roundOn(state, now) && !guest ? " · по кругу" : "";
  if (guest && scene === "face") return "Гость в кабинете · приветствие";
  // on any other scene a guest is said after it: the scene is what the wall shows, the mask is how
  const masked = guest ? " · гость: имена скрыты" : "";
  if (scene === "calendar" && calendarViewOf(state) === "month") return `Календарь · месяц${round}${masked}`;
  // a rating put up by hand says «скрыт» to a guest on the wall (D-33): the display says the same
  if (scene === "rating" && guest) return "Рейтинг · скрыт от гостя";
  if (scene === "rating") return `${ratingViewOf(state) === "month" ? "Рейтинг месяца" : SCENE_NOW.rating}${round}`;
  // the week board's turn in the round, or the wall after the meeting's board ran out (D-144)
  if (scene === "board" && !boardLive(state, now) && state?.week_board_id) {
    const title = boards.find((board) => board.id === state.week_board_id)?.title;
    return `${title ? `Доска недели «${clip(title)}»` : "Доска недели"}${round}`;
  }
  if (scene === "board" && state?.board_until) {
    const title = boards.find((board) => board.id === state.board_id)?.title;
    const boardPoints = extra.boardPoints ?? [];
    const name = title ? `Доска «${clip(title)}»` : "Доска";
    if (guestOf(state, false, now) && !state.board_guest) return `${name} · скрыта от гостя`;
    const parts = [name];
    if (boardViewOf(state) === "map" && mapFits(boardPoints.length)) parts.push("карта");
    const step = stepLabel(boardPoints, boardPointOf(state, now));
    if (step) parts.push(`пункт ${step}`);
    parts.push(`до ${tvTime(new Date(state.board_until))}`);
    return parts.join(" · ");
  }
  return `${SCENE_NOW[scene]}${round}${masked}`;
}

/** «рейтинг, календарь, команда и фото». */
function listWords(words: readonly string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} и ${words[words.length - 1]}`;
}

/**
 * What the wall does next, one line under «Сейчас на стене» — the same on the phone and on the computer:
 *  - a person or an order lies over the screensavers: when it goes and what comes back — at night, the dim clock;
 *  - night: till when;
 *  - a guest: till when the names are hidden;
 *  - a board: nothing — the display already says till when it stands;
 *  - the round: what comes next and when, then what the round is made of (`brief` — without the make-up: a phone's
 *    line is short, and the scenes are drawn right under it);
 *  - a scene put up by hand: it stands, and what brings the change back.
 * The order matters: what covers the wall is said before what turns under it.
 */
export function wallNext(state: TvState | null, now: Date, extra: { points?: boolean; guest?: boolean; week?: boolean; brief?: boolean } = {}): string {
  const guest = extra.guest ?? false;
  const points = (extra.points ?? true) && !guest;
  const round = roundOn(state, now);
  if (effectiveMode(state, now) !== "ether" && state?.expires_at) {
    const ends = new Date(state.expires_at);
    // at night nothing comes back but the dim clock: a person on the wall only keeps it awake (D-96, D-105)
    if (isNight(ends) && !awakeUntil(state, ends)) return `В ${tvTime(ends)} стена снова уснёт — тусклые часы до 08:00`;
    const scene = sceneOf(state, now, extra.points ?? true, guest);
    const back = round && !guest ? "к заставкам по кругу" : `к заставке «${SCENE_LABEL[scene]}»`;
    return `В ${tvTime(ends)} стена сама вернётся ${back}`;
  }
  if (wallAsleep(state, now)) return "До 08:00 — тусклые часы";
  if (guest) {
    const ends = guestEndsAt(state, now);
    return ends ? `Имена скрыты до ${tvTime(ends)}` : "Имена скрыты, пока гость не выключен";
  }
  if (boardLive(state, now)) return "";
  if (round) {
    const between = carouselScenes(points, extra.week ?? false).filter((scene) => scene !== "face");
    const next = carouselNext(now, points, extra.week ?? false);
    const then = `Дальше — ${SCENE_LABEL[next.scene].toLowerCase()} в ${tvTime(next.at)}`;
    return extra.brief ? then : `${then} · между «Сегодня»: ${listWords(between.map((scene) => SCENE_LABEL[scene].toLowerCase()))}`;
  }
  return "Заставка стоит · «По кругу» вернёт смену";
}

/**
 * A person or an order lies over the screensaver for its ten minutes (D-76). A scene, a calendar
 * or rating view and a board are put up from a remote to be seen now, so the same command takes
 * the focus down — without it a press changed only what lay underneath, and the wall did not
 * move. Spread into the command: `{ ...uncover(row, now), scene }`; in the ether — nothing.
 */
export function uncover(state: TvState | null, now: Date): { mode?: "ether" } {
  return effectiveMode(state, now) === "ether" ? {} : { mode: "ether" };
}

export { keyLabels } from "@/lib/people/labels";
