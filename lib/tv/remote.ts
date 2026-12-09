import { aqtobeDay } from "@/lib/ai/time";
import { hmAt } from "@/lib/datetime/calendar";
import { stepLabel } from "@/lib/mindboard/tree";
import { clip } from "@/lib/text/normalize";

import { mapFits } from "./board";
import type { TvState } from "./queries";
import {
  awakeUntil,
  boardLive,
  boardPointOf,
  boardViewOf,
  calendarViewOf,
  carouselNext,
  carouselScenes,
  clockStyleOf,
  effectiveMode,
  focusRemainingMs,
  guestEndsAt,
  guestOf,
  isNight,
  ratingViewOf,
  roundOn,
  sceneOf,
  TV_SCENES,
  wallAsleep,
  weekInRound,
  type CalendarView,
  type ClockStyle,
  type RatingView,
  type TvMode,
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

/**
 * «Отключить экран» (D-265): the wall has no key to sign out with, so the sign-in of the kiosk user is
 * closed from the remote — on every device at once, the television included. Both remotes say it in
 * these words before the press and after it.
 */
export const DISCONNECT_NOTE =
  "Вход этого экрана закроется на всех устройствах сразу: и на телевизоре, и там, где стену открыли по ошибке. В течение минуты на них появится экран входа. Вернуть стену на телевизор — «Подключить экран» и новый код.";
export const DISCONNECT_OFFLINE = "Нет связи с сервером — экран не отключён";

/** `sessions` — how many sign-ins the base has just closed. */
export function disconnectedWords(sessions: number): string {
  return sessions > 0 ? `Экран отключён · закрыто входов: ${sessions}` : "Этот экран нигде не был подключён";
}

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

const dayMonthFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Aqtobe", day: "numeric", month: "long" });

/** «09:14» today, «18:40 вчера», «22 ноября» — a bare time of another day reads as today's. */
function sinceWords(at: Date, now: Date): string {
  const days = aqtobeDay(now) - aqtobeDay(at);
  if (days <= 0) return hmAt(at);
  if (days === 1) return `${hmAt(at)} вчера`;
  return dayMonthFmt.format(at);
}

/** Название доски на дисплее: длинное режется, чтобы «пункт 3 из 7 · до 21:00» не ушло за край. */
const TITLE_MAX = 24;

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
    return `${title ? `Доска недели «${clip(title, TITLE_MAX, { flat: true })}»` : "Доска недели"}${round}`;
  }
  if (scene === "board" && state?.board_until) {
    const title = boards.find((board) => board.id === state.board_id)?.title;
    const boardPoints = extra.boardPoints ?? [];
    const name = title ? `Доска «${clip(title, TITLE_MAX, { flat: true })}»` : "Доска";
    if (guestOf(state, false, now) && !state.board_guest) return `${name} · скрыта от гостя`;
    const parts = [name];
    if (boardViewOf(state) === "map" && mapFits(boardPoints.length)) parts.push("карта");
    const step = stepLabel(boardPoints, boardPointOf(state, now));
    if (step) parts.push(`пункт ${step}`);
    parts.push(`до ${hmAt(new Date(state.board_until))}`);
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
    if (isNight(ends) && !awakeUntil(state, ends)) return `В ${hmAt(ends)} стена снова уснёт — тусклые часы до 08:00`;
    const scene = sceneOf(state, now, extra.points ?? true, guest);
    const back = round && !guest ? "к заставкам по кругу" : `к заставке «${SCENE_LABEL[scene]}»`;
    return `В ${hmAt(ends)} стена сама вернётся ${back}`;
  }
  if (wallAsleep(state, now)) return "До 08:00 — тусклые часы";
  if (guest) {
    const ends = guestEndsAt(state, now);
    return ends ? `Имена скрыты до ${hmAt(ends)}` : "Имена скрыты, пока гость не выключен";
  }
  if (boardLive(state, now)) return "";
  if (round) {
    const between = carouselScenes(points, extra.week ?? false).filter((scene) => scene !== "face");
    const next = carouselNext(now, points, extra.week ?? false);
    const then = `Дальше — ${SCENE_LABEL[next.scene].toLowerCase()} в ${hmAt(next.at)}`;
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

/** The wall as both remotes read it — the phone's `/screen` and the desk's «Экран» (`wallView`). */
export type WallView = {
  /** What lies over the screensavers: nothing (`ether`), a person or an order. */
  mode: TvMode;
  guest: boolean;
  /** Points as the scene reads them: until the company's switch is known, on — as the wall itself (D-123). */
  points: boolean;
  scene: TvScene;
  round: boolean;
  /** The week board takes its turn in the round (D-144). */
  week: boolean;
  /** The scene keys of the remote: «Рейтинг» only once points are known to be on (D-48). */
  sceneKeys: TvScene[];
  clock: ClockStyle;
  calendarView: CalendarView;
  ratingView: RatingView;
  guestEnds: Date | null;
  night: boolean;
  /** Woken from a remote until then (D-105). */
  awake: Date | null;
  receipt: WallReceipt;
  /** How long the person or the order still stays; outside a focus — zero. */
  remainingMs: number;
  /** The person on the wall, the order on the wall. */
  personId: string | null;
  taskId: string | null;
  /** A person or an order lies over the screensaver: no scene key is lit as «on the wall». */
  covered: boolean;
  /** Spread into a scene's or a board's command: it takes the person or the order down (`uncover`). */
  takeDown: { mode?: "ether" };
};

/**
 * One reading of the wall's row for both remotes, so a new rule of the wall is written once and the
 * two never disagree. `points` — the company's points switch, `undefined` while it loads: the
 * «Рейтинг» key waits for a known «on» (a key that appears and then goes is worse than one that comes
 * a moment late), the scene reads «on» meanwhile, as the wall does.
 */
export function wallView(row: TvState | null, now: Date, { points }: { points: boolean | undefined }): WallView {
  const mode = effectiveMode(row, now);
  const known = points ?? true;
  const guest = guestOf(row, false, now);
  return {
    mode,
    guest,
    points: known,
    scene: sceneOf(row, now, known, guest),
    round: roundOn(row, now),
    week: weekInRound(row, now, guest),
    sceneKeys: TV_SCENES.filter((value) => value !== "rating" || points === true),
    clock: clockStyleOf(row),
    calendarView: calendarViewOf(row),
    ratingView: ratingViewOf(row),
    guestEnds: guestEndsAt(row, now),
    night: isNight(now),
    awake: awakeUntil(row, now),
    receipt: wallReceipt(row, now),
    remainingMs: focusRemainingMs(row, now),
    personId: mode === "employee" ? (row?.employee_id ?? null) : null,
    taskId: mode === "task" ? (row?.task_id ?? null) : null,
    covered: mode !== "ether",
    takeDown: uncover(row, now),
  };
}

export { keyLabels } from "@/lib/people/labels";
