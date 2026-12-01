import { startsSoon } from "@/lib/calendar/agenda";
import { pluralRu } from "@/lib/tasks/status-text";

import type { TvLine } from "./feed";

/**
 * What the mascot says and feels on the wall. A pure function: the phrase and the face's state
 * come from the feed and the summary, not assembled in the component.
 *
 * The face is the director's own (owner, 2026-12-01): the wall shows the state the director's Пульс
 * would show awake, by the same table (`lib/pulse/scene-face.ts`, `app/(director)/pulse/page.tsx`) —
 * read from what the wall is given: the feed and `tv_summary`. Reading the news, saying it, glad of
 * a finished task, the megaphone of an announcement, a star for praise; with no news — watchful
 * when something cannot wait (a deadline gone, a question unanswered, a meeting about to start),
 * calm while work waits for the director's word, gold when nothing waits at all; asleep in a quiet
 * night. What the director does with the phone in hand (dictating, sending) is not on the wall: it
 * is not in the wall's data.
 *
 * Two rules of the TV stay:
 *  - **no negative words** (D-45): the face may watch, it never names who or what — declines and
 *    overdue never reach the wall as an event (see lib/tv/feed.ts), only as a number the face reads;
 *  - **the name first, then a colon** (D-185): «Марат: в работе» — no verb has to agree with a
 *    name (a name gives no gender) and no case has to bend it.
 */

/** The states of the director's face the wall can tell from its own data. */
export type TvMood = "calm" | "speaking" | "happy" | "sleeping" | "alert" | "processing" | "announcing" | "celebrating";

/** `news` — the words are a fresh event, not the greeting. */
export type TvSpeech = { text: string | null; mood: TvMood; news: boolean };

/** What the face reads besides the feed: the summary's counts and the meetings ahead. */
export type TvWatch = {
  counts: { overdue: number; declined: number; review: number; questions: number };
  events: readonly { starts_at: string }[];
};

/** Сколько событие остаётся «новостью», о которой лицо говорит. */
export const FRESH_MS = 90_000;
/** A piece of news is read first — the comet round the ring (D-65) — and said after that. */
export const READ_MS = 3_000;
/** Тишина дольше этого ночью — экран засыпает. */
export const SLEEP_AFTER_MS = 30 * 60_000;

/** The face of a piece of news once it is read: the megaphone of «Эфир», a star for praise and an award, gold for accepted work. */
const NEWS_MOOD: Partial<Record<TvLine["kind"], TvMood>> = {
  announcement: "announcing",
  points: "celebrating",
  merch: "celebrating",
  task_done: "happy",
  // a meeting about to start is the watchful face on the phone too
  event: "alert",
};

const AQTOBE_OFFSET_MS = 5 * 3_600_000;

/** Час по стенным часам Актобе. */
function hourOf(date: Date): number {
  return Math.floor(((date.getTime() + AQTOBE_OFFSET_MS) % 86_400_000) / 3_600_000);
}

/** Ночь — с 22:00 до 06:00: в кабинете никого, экран может спать. */
function isNight(now: Date): boolean {
  const hour = hourOf(now);
  return hour >= 22 || hour < 6;
}

/** A phrase of the band is read in passing: past this many letters the words are left out, not cut. */
export const PHRASE_MAX = 48;

/** The words fit the band whole, or the line goes without them — never «…» on the wall (D-185). */
function fits(text: string | null, room: number): text is string {
  return text !== null && text.length <= room;
}

/**
 * One short phrase per event — for the face and for the band, so they never disagree (D-185).
 * The name stands first with a colon: no verb has to agree with it (a name gives no gender) and no
 * case has to bend it. An order's title stays off the wall until the director has accepted the
 * work: a title is dictated for one person, not for the room (D-45).
 */
export function phraseOf(line: TvLine): string {
  const name = line.name;
  const title = line.detail;
  switch (line.kind) {
    case "task_sent":
      return `${name}: новая задача`;
    case "task_accepted":
      return `${name}: в работе`;
    case "task_review":
      return `${name}: на проверке`;
    case "task_done":
      return fits(title, PHRASE_MAX - name.length - 2) ? `${name}: ${title}` : `${name}: готово`;
    case "points":
      return line.amount ? `${name}: +${line.amount} ${pluralRu(line.amount, ["очко", "очка", "очков"])}` : `${name}: похвала`;
    case "announcement":
      return fits(title, PHRASE_MAX - 12) ? `Объявление: ${title}` : "Новое объявление";
    case "merch":
      return fits(title, PHRASE_MAX - name.length - 12) ? `${name}: награда «${title}»` : `${name}: новая награда`;
    case "event":
      // a guest gets no title from the base (D-33): the face names the meeting plainly
      return fits(title, PHRASE_MAX - 7) ? `Скоро: ${title}` : "Скоро встреча";
  }
}

/**
 * With no news the face greets the room by the Aqtobe clock (D-185). «Сегодня» shows the day's numbers
 * itself, large — the face does not repeat them. The same greeting is the home's headline
 * while the day has no number at all.
 */
export function greetingOf(now: Date, today: { done: number } = { done: 0 }): string {
  const hour = hourOf(now);
  if (hour >= 5 && hour < 12) return "Доброе утро";
  if (hour >= 12 && hour < 18) return "Добрый день";
  if (hour >= 18 && hour < 22) return today.done > 0 ? "Спасибо за день" : "Добрый вечер";
  return "Доброй ночи";
}

/**
 * The face with no news, as the director's Пульс has it awake: watchful when something cannot wait,
 * calm while something waits for the director's word, glad when nothing does. Without the summary
 * (not read yet) — calm.
 */
export function restMoodOf(watch: TvWatch | null | undefined, now: Date): TvMood {
  if (!watch) return "calm";
  const { counts } = watch;
  if (counts.overdue > 0 || counts.questions > 0 || startsSoon(watch.events[0] ?? null, now)) return "alert";
  return counts.review > 0 || counts.declined > 0 ? "calm" : "happy";
}

/**
 * The phrase and the face right now. `lines` — the feed, newest first; `watch` — what the summary
 * says is waiting (absent until it is read).
 */
export function speechOf(
  lines: readonly TvLine[],
  today: { sent: number; done: number; in_work: number },
  now: Date = new Date(),
  watch?: TvWatch | null,
): TvSpeech {
  const newest = lines[0];
  const since = newest ? now.getTime() - newest.at.getTime() : Infinity;

  if (since > SLEEP_AFTER_MS && isNight(now)) return { text: null, mood: "sleeping", news: false };
  if (!newest || since > FRESH_MS) return { text: greetingOf(now, today), mood: restMoodOf(watch, now), news: false };

  // the news is read, then said — with the face of what it is about
  const mood = since < READ_MS ? "processing" : (NEWS_MOOD[newest.kind] ?? "speaking");
  return { text: phraseOf(newest), mood, news: true };
}
