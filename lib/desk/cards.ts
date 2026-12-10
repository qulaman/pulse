/**
 * The grid of cards of «Задачи» (D-233): where every group's head and every card stands. Pure — the
 * screen counts its columns and draws (`components/desk/tasks/TaskCards.tsx`).
 */

/** The least a card may be, and the gap between two — the same numbers as in app/desk/tasks.css (`.tasks-cards`). */
export const CARD_MIN = 208;
export const CARD_GAP = 12;

/** How many cards stand in a line of `width` px; a narrow screen still has one. */
export function cardColumns(width: number): number {
  if (!Number.isFinite(width)) return 1;
  return Math.max(1, Math.floor((width + CARD_GAP) / (CARD_MIN + CARD_GAP)));
}

export type PlacedGroup = {
  key: string;
  /** the cards' keys, in order */
  ids: readonly string[];
  /** folded: its head stands, its cards are not drawn */
  collapsed?: boolean;
  /** no head — the cards alone */
  headless?: boolean;
  /** a line of its own whatever its size: a department, whose head is a sentence (D-224) */
  wide?: boolean;
};

/** A cell's place: its line, its `grid-column`, and whether it stands on the grid's first line. */
export type Place = { row: number; column: string; first: boolean };

/**
 * Small groups share a line — «На проверке · 3» and «Отказы · 2» side by side, each head over its
 * own cards — so three tasks never take a screen of height. A group too big for one line, a folded
 * one, a `wide` one and a headless one take lines of their own. Keys: `group:<key>` for a head, the
 * card's own key for a card. Empty groups are skipped.
 */
export function placeCards(groups: readonly PlacedGroup[], cols: number): Map<string, Place> {
  const places = new Map<string, Place>();
  if (cols < 1) return places;
  let row = 1;
  let used = 0;
  // the head's line and the cards' line of the groups that shared them are closed
  const nextBand = () => {
    if (used === 0) return;
    row += 2;
    used = 0;
  };
  for (const group of groups) {
    if (group.ids.length === 0) continue;
    const ids = group.collapsed ? [] : group.ids;
    const head = !group.headless;
    if (group.wide || group.collapsed || !head || ids.length > cols) {
      nextBand();
      if (head) places.set(`group:${group.key}`, { row, column: "1 / -1", first: row === 1 });
      const top = row + (head ? 1 : 0);
      ids.forEach((id, index) => places.set(id, { row: top + Math.floor(index / cols), column: String((index % cols) + 1), first: top === 1 && index < cols }));
      row = top + Math.ceil(ids.length / cols);
      continue;
    }
    if (used + ids.length > cols) nextBand();
    places.set(`group:${group.key}`, { row, column: `${used + 1} / span ${ids.length}`, first: row === 1 });
    ids.forEach((id, index) => places.set(id, { row: row + 1, column: String(used + index + 1), first: false }));
    used += ids.length;
    if (used >= cols) nextBand();
  }
  return places;
}

/** The card's deadline as a figure (D-240): what is read from across the room, and the small word over it. */
export type DueFigure = { figure: string; word: string };

/**
 * «сегодня 18:00» → the hour large, the day over it; a date further than a week («12.12 18:00») —
 * the date large, the hour over it. `label` is `humanAqtobe`'s wording; anything else (no deadline,
 * «срочно») has no figure — null, and the card says it in a word.
 */
export function dueFigure(label: string | null | undefined): DueFigure | null {
  if (!label) return null;
  const match = /^(.+) (\d{1,2}:\d{2})$/.exec(label.trim());
  if (!match) return null;
  const [, day, time] = match;
  return /^\d{2}\.\d{2}/.test(day) ? { figure: day, word: time } : { figure: time, word: day };
}

export type CardWords = {
  /** the line under the title, beside the stage's ring: the newest fact about the task */
  fact: string;
  /** the quiet line under it: somebody's words, when there are any */
  said: string | null;
};

/**
 * What a card says under its title (D-240). Not the stage's word once more — the group's head and
 * the ring already say it — but what is new: how late («на 3 ч 27 мин»), how it was handed in
 * («сдано · позже на 17 ч»), why it was refused, what the push receipt knows («не открывал с 9:14»).
 * `byReason` — the cards stand under their reason's head («Просрочено», «Отказы»): the head's own
 * word is left out. Words in quotes (a question, the hand-in's note) go to the quiet line.
 */
export function cardWords(input: {
  /** the stage in a word — «в работе», «просрочена» */
  stage: string;
  /** why the task waits for the director, if it does */
  reason: string | null;
  /** `latestLine`: the question, the request for time, the refusal, the hand-in */
  waits: string | null;
  /** how long past the deadline («3 ч 27 мин»), when it is */
  late: string | null;
  /** `deliveryLine`, until the task is taken */
  delivery: string | null;
  /** the thread's newest word (`underTitle`) */
  thread: string | null;
  byReason: boolean;
}): CardWords {
  const { stage, reason, waits, late, delivery, thread, byReason } = input;
  const lateWords = late ? (byReason && reason === "overdue" ? `на ${late}` : `просрочена на ${late}`) : null;
  if (reason === "overdue" && lateWords) return { fact: lateWords, said: waits?.startsWith("«") ? waits : thread };
  if (waits) {
    // a question: its words are the quiet line; the fact is that there is one
    if (waits.startsWith("«")) return { fact: byReason ? stage : "вопрос", said: waits };
    if (waits.startsWith("отказ")) {
      const why = waits.startsWith("отказ: ") ? waits.slice("отказ: ".length) : null;
      if (byReason) return { fact: why ? "с причиной" : "без причины", said: why ? `«${why}»` : thread };
      return { fact: why ? "отказ" : waits, said: why ? `«${why}»` : thread };
    }
    // «сдано с фото · позже на 17 ч · «Сделал, всё в файле»»: the note goes to the quiet line
    const quote = waits.indexOf(" · «");
    return quote > 0 ? { fact: waits.slice(0, quote), said: waits.slice(quote + 3) } : { fact: waits, said: thread };
  }
  if (lateWords) return { fact: lateWords, said: thread };
  if (delivery) return { fact: delivery, said: thread };
  return { fact: stage, said: thread };
}

/**
 * A card of an order passed down (D-269): the stage «Делегирована · Ерлан · в работе» is the card's fact
 * whatever else is new — that is what the reader came to see — and what the card would have said in its
 * place (how late, a question, a request for time) leads the quiet line. `words` — `cardWords` said with
 * `stage` for the stage (and no receipt: the holder's push says nothing of the doer).
 */
export function relayCardWords(words: CardWords, stage: string): CardWords {
  if (words.fact === stage) return words;
  return { fact: stage, said: [words.fact, words.said].filter(Boolean).join(" · ") || null };
}
