import { humanAqtobe } from "@/lib/ai/time";
import type { Database } from "@/lib/supabase/types";

import { WORKING } from "./lifecycle";

export type TaskStatus = Database["public"]["Enums"]["task_status"];

/**
 * Every user-facing string of the task card in one place — assistant voice,
 * first person, no exclamation marks in the negative (docs/DESIGN.md §4).
 */

export const STATUS_LABEL: Record<TaskStatus, string> = {
  scheduled: "Отправлю позже",
  sent: "Новая",
  accepted: "В работе",
  in_progress: "В работе", // not shown in v1 (D-04), kept so the map stays total
  pending_review: "На проверке у директора",
  done: "Готово",
  rework: "На доработке",
  declined: "Отказ",
  revoked: "Отозвано директором",
};

/** Short, lower-case status words — capsules, the card's eyebrow and the assistant share them. */
export const SHORT_STATUS: Record<TaskStatus, string> = {
  scheduled: "отложена",
  sent: "новая",
  accepted: "в работе",
  in_progress: "в работе",
  pending_review: "на проверке",
  done: "готово",
  rework: "на доработке",
  declined: "отказ",
  revoked: "отозвана",
};

export const BUTTON = {
  accept: "Принял",
  ask: "Уточнить",
  cant: "Не могу",
  /** the decline sheet's submit: an action, distinct from the card button that opened it */
  declineSend: "Сообщить директору",
  complete: "Выполнено",
  approve: "Принять",
  rework: "Доработка",
  insist: "Настоять",
  cancel: "Отменить",
  revoke: "Отозвать",
  extend: "Срок",
  reassign: "Передать",
  remove: "Удалить",
  send: "Отправить",
} as const;

export const TEXT = {
  // the one empty phrase of the product (DESIGN §5, FIX §4.5)
  emptyFeed: "Дел нет. Придёт задача — я позову",
  emptyTasks: "Дел нет. Придёт задача — я позову",
  emptyInbox: "Всё спокойно",
  reworkBanner: "Директор вернул задачу. Комментарий внутри",
  /** the task's own screen, before its thread is here: the comment is not «inside» — it is this screen (D-173) */
  reworkReturned: "Директор вернул задачу на доработку",
  underReview: "На проверке у директора",
  revoked: "Отозвано директором",
  transcriptSpoiler: "Что сказал директор",
  original: "Оригинал голосового",
  noDeadline: "без срока",
  urgent: "срочно",
  askedToast: "Спросил. Директор ответит в переписке",
  askPlaceholder: "Что уточнить?",
  reportTitle: "Что сделано?",
  reportPlaceholder: "Можно без текста — просто отметить выполненным",
  photoPick: "Добавить фото",
  photoRemove: "Убрать фото",
  photoUploading: "Отправляю фото…",
  photoFailed: "Фото не отправилось. Проверьте связь и попробуйте ещё раз",
  // «Не могу» (D-128): three ways out, each a decision for the director
  cantTitle: "Что мешает?",
  cantTime: "Нужно больше времени",
  cantOtherTime: "Другое время",
  cantPast: "Это время уже прошло",
  cantNotMine: "Это не ко мне",
  cantSuggest: "Подсказать, кому…",
  cantNobody: "Не знаю кому",
  cantRefuse: "Не смогу сделать",
  cantWords: "Пару слов директору — по желанию",
  cantPick: "Выберите, что мешает",
  // the deadline capsule asks for time alone (D-187)
  cantPickTime: "Выберите время",
  cantTimeWords: "Почему — пару слов директору, по желанию",
  cantReturn: "Вернуть директору",
  passTitle: "Кому лучше передать?",
  passHint: "Задача вернётся директору с вашей подсказкой — решит он",
  reportPartial: "Сделано не всё",
  reportPartialPlaceholder: "Что осталось и почему?",
  reportPartialSend: "Сдать как есть",
  reworkTitle: "Что доработать?",
  reworkPlaceholder: "Комментарий обязателен — сотрудник увидит его в треде",
  revokeConfirm: "Отозвать задачу? Исполнитель увидит, что она отозвана, а задача останется в истории. Стереть без следа — «Удалить»",
  removeConfirm: "Удалить насовсем? Задача исчезнет у всех вместе с перепиской, без следа. «Отозвать» мягче: исполнитель увидит, что задача отозвана, и она останется в истории",
  composerPlaceholder: "Написать…",
  /** a tap on the microphone shorter than a recording (D-173) */
  holdToRecord: "Удерживайте, чтобы записать",
  answered: "отвечено",
  question: "вопрос",
  audioFailed: "Не смог открыть аудио, попробуйте ещё раз",
} as const;

export type DeadlineLabel = { text: string; overdue: boolean; none: boolean };

/** Overdue is computed, never stored (docs/DATABASE.md comment on tasks). */
export function isOverdue(
  task: { deadline: string | null; status: TaskStatus },
  now: Date = new Date(),
): boolean {
  if (!task.deadline) return false;
  if (!WORKING.includes(task.status)) return false;
  return new Date(task.deadline).getTime() < now.getTime();
}

export function deadlineLabel(
  task: { deadline: string | null; status: TaskStatus },
  now: Date = new Date(),
): DeadlineLabel {
  if (!task.deadline) return { text: TEXT.noDeadline, overdue: false, none: true };
  const text = humanAqtobe(new Date(task.deadline), now);
  return { text, overdue: isOverdue(task, now), none: false };
}

/** «1 просрочка / 2 просрочки / 5 просрочек» — [one, few, many]. */
export function pluralRu(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

/**
 * «Очистить закрытые» in words (D-224): `count` — the director's lane closed and refused, the very
 * rows `purge_closed_tasks` takes; the departments' tasks it leaves alone, and a company with
 * departments is told so.
 */
export function purgeWords(count: number, departments: boolean): string {
  const what = `Удалить ${count} ${pluralRu(count, ["закрытую задачу", "закрытые задачи", "закрытых задач"])} насовсем, вместе с перепиской? Отказы тоже уйдут.`;
  return `${what}${departments ? " Задачи отделов останутся." : ""} Начисленные очки останутся.`;
}

/**
 * «Не могу» on a task whose work is passed down is refused (`subtask_open`, D-223): the refusal would
 * leave the person below working on a task nobody holds. Said by the name of who does it.
 */
export function subtaskOpenWords(doer: string | null | undefined): string {
  const name = doer?.trim();
  return name ? `Работу делает ${name}. Сначала отзовите её` : "Работу делает ваш человек. Сначала отзовите её";
}

/**
 * The question of «Отозвать» (D-128): «Стереть без следа — «Удалить»» is said only to whom «Удалить» is
 * given — the director, not a head of a department (D-222).
 */
export function revokeWords(canRemove: boolean): string {
  return canRemove ? TEXT.revokeConfirm : TEXT.revokeConfirm.replace(/\.\s*Стереть без следа — «Удалить»\s*$/, "");
}

/**
 * «Удалить» in words: the task goes without a trace; with work passed down the subtask goes with it
 * all the way down (`delete_task`) — said by the name of who does it (D-223).
 */
export function removeWords(doer: string | null | undefined): string {
  const name = doer?.trim();
  if (!name) return TEXT.removeConfirm;
  // said right after «без следа»: what else goes is the news, the softer way stays last
  const cut = TEXT.removeConfirm.indexOf("без следа.") + "без следа.".length;
  return `${TEXT.removeConfirm.slice(0, cut)} Удалится и работа, которую делает ${name}.${TEXT.removeConfirm.slice(cut)}`;
}

export type VerdictTone = "ok" | "warn" | "danger";

/** `messages` — new words that ask nothing (D-139); a question is counted in `questions`. */
export type InboxCounts = { overdue: number; questions: number; review: number; declined?: number; messages?: number };

/** Block 1 of Пульс: one line, one colour (docs/FRONTEND.md «Пульс»). */
export function verdict(counts: InboxCounts): { tone: VerdictTone; text: string } {
  const parts: string[] = [];
  if (counts.overdue > 0) {
    parts.push(`${counts.overdue} ${pluralRu(counts.overdue, ["просрочка", "просрочки", "просрочек"])}`);
  }
  if ((counts.declined ?? 0) > 0) {
    const n = counts.declined ?? 0;
    parts.push(`${n} ${pluralRu(n, ["отказ", "отказа", "отказов"])}`);
  }
  if (counts.questions > 0) {
    parts.push(`${counts.questions} ${pluralRu(counts.questions, ["вопрос", "вопроса", "вопросов"])}`);
  }
  if ((counts.messages ?? 0) > 0) {
    const n = counts.messages ?? 0;
    parts.push(`${n} ${pluralRu(n, ["сообщение", "сообщения", "сообщений"])}`);
  }
  if (counts.review > 0) parts.push(`${counts.review} на проверке`);

  if (parts.length === 0) return { tone: "ok", text: TEXT.emptyInbox };
  // a refusal is red, as its ball on the board (owner, 2026-11-18, D-181)
  return { tone: counts.overdue > 0 || (counts.declined ?? 0) > 0 ? "danger" : "warn", text: parts.join(", ") };
}

/* -------------------------------------------------------------------------- */
/* What the status block of the task's screen says from the thread (D-173)     */
/* -------------------------------------------------------------------------- */

/** A message as the status block reads it — a thread row has all of this. */
export type WordMessage = {
  id: string;
  seq: number;
  type: string;
  sender_id: string;
  content: string | null;
  meta: unknown;
  created_at: string;
};

/** Words, a voice or a photo — what a person said; a status line is not a word. */
const WORD_TYPES: readonly string[] = ["text", "voice", "photo"];

function flag(message: Pick<WordMessage, "meta">, name: string): boolean {
  const meta = message.meta;
  return Boolean(meta && typeof meta === "object" && !Array.isArray(meta) && (meta as Record<string, unknown>)[name] === true);
}

/**
 * The newest comment of a return for rework — the director's own words of why. Takes the rows
 * oldest first, as a thread holds them; a thread row or a board note will do — only the words
 * and the meta are read.
 */
export function reworkCommentOf(messages: readonly Pick<WordMessage, "content" | "meta">[] | undefined): string | null {
  for (let index = (messages?.length ?? 0) - 1; index >= 0; index -= 1) {
    const message = messages![index]!;
    if (flag(message, "rework_comment") && message.content?.trim()) return message.content.trim();
  }
  return null;
}

/** The banner of a task back for rework: the director's words themselves, not a pointer to them. */
export function reworkBannerText(comment: string | null | undefined): string {
  const words = comment?.trim();
  return words ? `Директор вернул: «${words}»` : TEXT.reworkReturned;
}

/**
 * The other side's newest word, while the reader has not seen it: the thread's newest word is
 * somebody else's and stands above `seenSeq`, the reader's cursor when the screen opened. One's
 * own last word means the conversation is answered; a return's comment is the rework banner's.
 * `seenSeq` null — the cursor is not known: the word is shown, but not as new.
 */
export function unreadWordOf<M extends WordMessage>(
  messages: readonly M[] | undefined,
  meId: string,
  seenSeq: number | null,
): { message: M; unread: boolean } | null {
  for (let index = (messages?.length ?? 0) - 1; index >= 0; index -= 1) {
    const message = messages![index]!;
    if (!WORD_TYPES.includes(message.type)) continue;
    if (message.sender_id === meId || flag(message, "rework_comment")) return null;
    if (seenSeq !== null && message.seq <= seenSeq) return null;
    return { message, unread: seenSeq !== null };
  }
  return null;
}

/** The director's words were spoken: a typed order's «transcript» is its own title and says nothing new. */
export function spokenOf(task: { title: string; source_transcript: string | null }): boolean {
  return Boolean(task.source_transcript && task.source_transcript.trim() !== task.title.trim());
}

/** A word in one line, as «Дела» shows the last one: «голосовое · …», «фото · …», or the words. */
export function wordText(message: Pick<WordMessage, "type" | "content">): string {
  const words = message.content?.trim() ?? "";
  if (message.type === "voice") return words ? `голосовое · ${words}` : "голосовое";
  if (message.type === "photo") return words ? `фото · ${words}` : "фото";
  return words;
}
