/**
 * Russian plural forms: the one rule every count on the screen declines by, and the word forms
 * more than one screen says. Pure — no app imports, so any module may take it.
 */

/** The three forms of a word after a number: [one, few, many] — «1 задача / 2 задачи / 5 задач». */
export type PluralForms = readonly [one: string, few: string, many: string];

/** «1 просрочка / 2 просрочки / 5 просрочек» — the form of the word for `count`; a negative count declines as its absolute value. */
export function pluralRu(count: number, forms: PluralForms): string {
  const abs = Math.abs(count);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

/** «5 задач» — a count with its word. */
export function counted(n: number, forms: PluralForms): string {
  return `${n} ${pluralRu(n, forms)}`;
}

/** Points of the game: «1 очко / 2 очка / 5 очков». */
export const POINTS_FORMS: PluralForms = ["очко", "очка", "очков"];

/** People: «1 человек / 2 человека / 5 человек». */
export const PEOPLE_FORMS: PluralForms = ["человек", "человека", "человек"];

/** Tasks: «1 задача / 2 задачи / 5 задач». */
export const TASKS_FORMS: PluralForms = ["задача", "задачи", "задач"];

/** Days: «1 день / 2 дня / 5 дней». */
export const DAYS_FORMS: PluralForms = ["день", "дня", "дней"];

/** Minutes in the accusative, as in «через 21 минуту», «ждёт 3 минуты». */
export const MINUTES_FORMS: PluralForms = ["минуту", "минуты", "минут"];

/** How many times: «1 раз / 2 раза / 5 раз». */
export const TIMES_FORMS: PluralForms = ["раз", "раза", "раз"];

/** What a parse made of the words: «1 сущность / 2 сущности / 5 сущностей». */
export const ENTITIES_FORMS: PluralForms = ["сущность", "сущности", "сущностей"];

/** Points of a board (not of the game): «1 пункт / 2 пункта / 5 пунктов». */
export const ITEMS_FORMS: PluralForms = ["пункт", "пункта", "пунктов"];

/** Sub-points of a board: «1 подпункт / 2 подпункта / 5 подпунктов». */
export const SUBITEMS_FORMS: PluralForms = ["подпункт", "подпункта", "подпунктов"];
