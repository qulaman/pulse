import { create } from "zustand";

import { shortName } from "@/lib/people/names";

import { isDepartmentTask } from "./department";
import type { TaskStatus } from "./status-text";

/**
 * Who gave a task and who is doing it, in the words of the reader's card (D-222, D-223, words —
 * CONTRACT §1): a department's task tells the director «Марат → Ерлан» and its holder «от Марата»;
 * the director's task a head has passed down names its holder, «Марат», and the stage «делегирована ·
 * Ерлан» says who does it (D-269). A company without departments gets none of these words — `department_id` and
 * `delegated_from` are null on every row, and the cards say what they always said.
 */

type Gender = "m" | "f" | null;

const FEMALE_SURNAME = /(ова|ева|ёва|ина|ына|ская|цкая|кызы|қызы)$/;
const MALE_SURNAME = /(ов|ев|ёв|ин|ын|ский|цкий|улы|ұлы)$/;
const CONSONANT = /[бвгджзклмнпрстфхцчшщ]$/;
const HUSHING = /[гкхжшщч]$/;

/** Russian and Kazakh surnames say the gender a first name ending in a consonant does not. */
function genderOf(surname: string | undefined): Gender {
  const word = (surname ?? "").toLowerCase();
  if (FEMALE_SURNAME.test(word)) return "f";
  if (MALE_SURNAME.test(word)) return "m";
  return null;
}

/**
 * A first name in the genitive — «Марата», «Даны», «Алии», «Сергея». Where the ending alone does
 * not say how (a consonant: «Марат» and «Айгерим» part ways only by gender) the surname decides;
 * when it cannot either, the name stays as the roster has it — «от Айгерим» is right, «от Айгерима»
 * would be the one mistake worse than an undeclined «от Марат».
 */
export function genitiveFirst(name: string, gender: Gender): string {
  const lower = name.toLowerCase();
  if (lower.length < 2) return name;
  if (lower.endsWith("ия")) return `${name.slice(0, -1)}и`;
  if (lower.endsWith("я")) return `${name.slice(0, -1)}и`;
  if (lower.endsWith("а")) return `${name.slice(0, -1)}${HUSHING.test(lower.slice(0, -1)) ? "и" : "ы"}`;
  if (lower.endsWith("й")) return gender === "f" ? name : `${name.slice(0, -1)}я`;
  if (lower.endsWith("ь")) return gender === "m" ? `${name.slice(0, -1)}я` : name;
  if (CONSONANT.test(lower)) return gender === "m" ? `${name}а` : name;
  return name;
}

/** A whole surname in the genitive, for the rare screen name that needs it («Ерлан Бекмуханов»). */
function genitiveSurname(surname: string, gender: Gender): string {
  const lower = surname.toLowerCase();
  if (gender === "f" && /(ова|ева|ёва|ина|ына)$/.test(lower)) return `${surname.slice(0, -1)}ой`;
  if (gender === "m" && /(ов|ев|ёв|ин|ын)$/.test(lower)) return `${surname}а`;
  return surname;
}

/**
 * «от Марата» — who gave the order, said to its holder (CONTRACT §1). The name is the screen's
 * (`shortName`: «Ерлан Б.» beside a namesake), only its first word — and a whole surname — decline.
 */
export function fromName(fullName: string | null | undefined): string {
  const short = shortName(fullName);
  if (!short) return "";
  const gender = genderOf((fullName ?? "").trim().split(/\s+/)[1]);
  const [first, ...rest] = short.split(" ");
  const tail = rest.map((word) => (word.endsWith(".") ? word : genitiveSurname(word, gender)));
  return `от ${[genitiveFirst(first!, gender), ...tail].join(" ")}`;
}

/**
 * A first name in the dative — «Стасу», «Дане», «Алии», «Сергею» (D-226: «Делегировал Стасу»). As
 * the genitive: where the ending alone does not tell the gender, the surname decides, and when it
 * cannot either the name stays as the roster has it — «Передал Айгуль» is right, «Айгулю» is not.
 */
export function dativeFirst(name: string, gender: Gender): string {
  const lower = name.toLowerCase();
  if (lower.length < 2) return name;
  if (lower.endsWith("ия")) return `${name.slice(0, -1)}и`;
  if (lower.endsWith("я") || lower.endsWith("а")) return `${name.slice(0, -1)}е`;
  if (lower.endsWith("й")) return gender === "f" ? name : `${name.slice(0, -1)}ю`;
  if (lower.endsWith("ь")) return gender === "m" ? `${name.slice(0, -1)}ю` : name;
  if (CONSONANT.test(lower)) return gender === "m" ? `${name}у` : name;
  return name;
}

function dativeSurname(surname: string, gender: Gender): string {
  const lower = surname.toLowerCase();
  if (gender === "f" && /(ова|ева|ёва|ина|ына)$/.test(lower)) return `${surname.slice(0, -1)}ой`;
  if (gender === "m" && /(ов|ев|ёв|ин|ын)$/.test(lower)) return `${surname}у`;
  return surname;
}

/** The screen's name of a person (`shortName`) in the dative: «Стасу», «Ерлану Б.». */
export function dativeName(fullName: string | null | undefined): string {
  const short = shortName(fullName);
  if (!short) return "";
  const gender = genderOf((fullName ?? "").trim().split(/\s+/)[1]);
  const [first, ...rest] = short.split(" ");
  return [dativeFirst(first!, gender), ...rest.map((word) => (word.endsWith(".") ? word : dativeSurname(word, gender)))].join(" ");
}

/**
 * A first name in the accusative — «за Марата», «за Дану», «за Алию», «за Сергея», «за Айгуль». An
 * animate masculine is its genitive; a feminine in «-а»/«-я» changes its ending; a name ending in a
 * consonant or «-ь» the surname cannot place stays as the roster has it.
 */
export function accusativeFirst(name: string, gender: Gender): string {
  const lower = name.toLowerCase();
  if (lower.length < 2) return name;
  if (lower.endsWith("ия")) return `${name.slice(0, -1)}ю`;
  if (lower.endsWith("я")) return `${name.slice(0, -1)}ю`;
  if (lower.endsWith("а")) return `${name.slice(0, -1)}у`;
  return genitiveFirst(name, gender);
}

function accusativeSurname(surname: string, gender: Gender): string {
  const lower = surname.toLowerCase();
  if (gender === "f" && /(ова|ева|ёва|ина|ына)$/.test(lower)) return `${surname.slice(0, -1)}у`;
  return genitiveSurname(surname, gender);
}

/** «за Ерлана», «за Дану Б.» — the screen's name (`shortName`) after «за», in the accusative. */
export function forName(fullName: string | null | undefined): string {
  const short = shortName(fullName);
  if (!short) return "";
  const gender = genderOf((fullName ?? "").trim().split(/\s+/)[1]);
  const [first, ...rest] = short.split(" ");
  return `за ${[accusativeFirst(first!, gender), ...rest.map((word) => (word.endsWith(".") ? word : accusativeSurname(word, gender)))].join(" ")}`;
}

/** Why a head is away, in a card's words (D-236). */
export const AWAY_WORD: Record<"vacation" | "sick", string> = { vacation: "в отпуске", sick: "на больничном" };

/**
 * «за Ерлана: в отпуске» — beside a task decided now by whoever stands in for its away head (D-236):
 * the head above on a head's «Отдел», the director on his own screens, the head the voice card routes
 * an order to.
 */
export function standInWords(fullName: string | null | undefined, away: "vacation" | "sick"): string {
  const who = forName(fullName);
  return who ? `${who}: ${AWAY_WORD[away]}` : `руководитель ${AWAY_WORD[away]}`;
}

/**
 * The tail of a department's task that waits for the director (`vacant`, D-224): «Склад · без
 * руководителя» — nobody heads the branch; «Опт · за Ерлана: в отпуске» — its head is away and nobody
 * above is at work (D-236).
 */
export function vacancyWords(place: string, away?: { fullName: string | null | undefined; away: "vacation" | "sick" } | null): string {
  return away ? `${place} · ${standInWords(away.fullName, away.away)}` : `${place} · без руководителя`;
}

/**
 * The stage of the subtask on its parent's card — the one ladder of D-194 (Поручено → В работе →
 * На проверке → Готово), a return in place of «В работе», a refusal where it happened.
 */
export const STAGE_WORD: Record<TaskStatus, string> = {
  scheduled: "ждёт отправки",
  sent: "поручено",
  accepted: "в работе",
  in_progress: "в работе",
  rework: "доработка",
  pending_review: "на проверке",
  done: "готово",
  declined: "отказ",
  revoked: "отозвана",
};

type Named = { full_name: string } | null | undefined;

/** What a card needs of a task to name its people. */
export type BylineTask = {
  department_id: string | null;
  author_id?: string;
  assignee?: Named;
  author?: Named;
};

/** The subtask of a passed-down task, as the board holds it (`delegatesByParent`). */
export type Delegate = { status: TaskStatus; assignee?: Named };

/**
 * The people of a task in three parts, so a narrow card cuts the right one: `before` — who gave a
 * department's task («Асхат →»), the first to go; `holder` — who has it, the last to go; `after` —
 * whose it is («· Склад · без руководителя», «· от вас»).
 */
export type BylineParts = { before: string | null; holder: string; after: string | null };

/**
 * The people of a task as the director reads them, when there is more to say than the holder:
 * «Асхат → Ерлан» — a department's task; «Марат» alone — a task a head passed down: who does the work
 * is the stage's word, «делегирована · Мади» (D-269), never a second time in the people;
 * «Ерлан · Склад · без руководителя» — a department's task that waits for the director because
 * nobody heads its branch at work (`vacant` — the tail in words, `vacancyWords`, D-224, D-236); on a
 * head's «Отдел» the same tail says whom the head stands in for («за Ерлана: в отпуске»). `groupHead` — the card stands
 * under its department, whose head the group already names: his own order says only the holder.
 * `readerId` — who reads the card: a task of the director's lane somebody else gave (another
 * director, a head's order from before the departments) names its giver too, «Ербол → Юля», so it
 * does not read as the reader's own order. Null — nothing to add: the card names the holder.
 */
export function directorBylineParts(
  task: BylineTask,
  delegate?: Delegate | null,
  vacant?: string | null,
  groupHead?: string | null,
  readerId?: string | null,
): BylineParts | null {
  const holder = shortName(task.assignee?.full_name) || "без исполнителя";
  if (vacant && isDepartmentTask(task)) return { before: null, holder, after: `· ${vacant}` };
  if (delegate) return { before: null, holder, after: null };
  if (isDepartmentTask(task)) {
    const head = shortName(task.author?.full_name);
    // the reader's own order on his «Отдел» names its holder only, as the director's own do (D-222)
    if (!head || (groupHead && head === groupHead) || (readerId && task.author_id === readerId)) return null;
    return { before: `${head} →`, holder, after: null };
  }
  const giver = readerId && task.author_id && task.author_id !== readerId ? shortName(task.author?.full_name) : "";
  return giver ? { before: `${giver} →`, holder, after: null } : null;
}

/**
 * The people of a card with a quiet word after them — «Бекзат · от вас»: the director's own task
 * standing in a department's list (D-241). No word — the parts as given.
 */
export function withTail(parts: BylineParts | null, task: BylineTask, tail: string | null | undefined): BylineParts | null {
  if (!tail) return parts;
  if (!parts) return { before: null, holder: shortName(task.assignee?.full_name) || "без исполнителя", after: `· ${tail}` };
  return { ...parts, after: parts.after ? `${parts.after} · ${tail}` : `· ${tail}` };
}

/** The same in one line, where nothing cuts it apart (a tile, a chip). */
export function directorByline(task: BylineTask, delegate?: Delegate | null, vacant?: string | null): string | null {
  const parts = directorBylineParts(task, delegate, vacant);
  return parts ? [parts.before, parts.holder, parts.after].filter(Boolean).join(" ") : null;
}

/** The stage word of a passed-down task: what the person doing it is at (null — not passed down). */
export function delegateStage(delegate: Delegate | null | undefined): string | null {
  return delegate ? STAGE_WORD[delegate.status] : null;
}

/** «от Марата» on the holder's card of a department's task; null — the screen names the giver as always. */
export function holderByline(task: BylineTask): string | null {
  if (!isDepartmentTask(task)) return null;
  return fromName(task.author?.full_name) || null;
}

/**
 * Who runs the task, as a word of the holder's screens (D-222): a department's work is handed in
 * to, refused to and returned by its head, not the director. The fixed phrases of the cards say
 * «директор» in every case they need («На проверке у директора», «Отказ отправлен директору»,
 * «Директор вернул…», «Отозвано директором»); one helper turns them, case by case, for a
 * department's task — so no screen grows a condition of its own.
 *
 * Which head: the nearest one up the department tree who is not the holder — nobody accepts their own
 * work — and with nobody heading the whole way up, the director (the server sends «На приёмку» the
 * same way). The tree comes from the company's departments as the phone knows them
 * (`setCompanyDepartments`, fed by `useBossWords`); not known yet — a department's task says «руководитель».
 */
export type DepartmentLink = { id: string; head_id: string | null; parent_id: string | null };

const useBossStore = create<{ departments: readonly DepartmentLink[] | null; key: string }>(() => ({ departments: null, key: "" }));

/** The company's departments for the words of every screen; `null` — forget them (a sign-out, a test). */
export function setCompanyDepartments(departments: readonly DepartmentLink[] | null): void {
  const key = departments ? departments.map((d) => `${d.id}:${d.head_id ?? ""}:${d.parent_id ?? ""}`).sort().join("|") : "";
  if (key === useBossStore.getState().key && (departments === null) === (useBossStore.getState().departments === null)) return;
  useBossStore.setState({ departments: departments ? departments.map(({ id, head_id, parent_id }) => ({ id, head_id, parent_id })) : null, key });
}

/** Re-renders the caller when the departments behind the words change. */
export function useDepartmentsKey(): string {
  return useBossStore((state) => state.key);
}

type BossTask = Pick<BylineTask, "department_id"> & { assignee_id?: string | null };

/** Who runs the task: the director, or a head of a department (the nearest up the tree, not the holder). */
export function runnerOf(task: BossTask, departments: readonly DepartmentLink[] | null = useBossStore.getState().departments): "director" | "head" {
  if (!isDepartmentTask(task)) return "director";
  if (!departments) return "head";
  const byId = new Map(departments.map((d) => [d.id, d]));
  if (!byId.has(task.department_id as string)) return "head";
  const seen = new Set<string>();
  for (let at = byId.get(task.department_id as string); at && !seen.has(at.id); at = at.parent_id ? byId.get(at.parent_id) : undefined) {
    seen.add(at.id);
    if (at.head_id && at.head_id !== task.assignee_id) return "head";
  }
  return "director";
}
const BOSS_FORMS: readonly [RegExp, string][] = [
  [/директором/g, "руководителем"],
  [/директору/g, "руководителю"],
  [/директора/g, "руководителя"],
  [/директоре/g, "руководителе"],
  [/директор/g, "руководитель"],
  [/Директором/g, "Руководителем"],
  [/Директору/g, "Руководителю"],
  [/Директора/g, "Руководителя"],
  [/Директор/g, "Руководитель"],
];

export function bossText(text: string, task: BossTask | null | undefined, departments?: readonly DepartmentLink[] | null): string {
  if (!task || runnerOf(task, departments === undefined ? useBossStore.getState().departments : departments) === "director") return text;
  return BOSS_FORMS.reduce((words, [form, head]) => words.replace(form, head), text);
}

/**
 * A phrase that starts with «Директор» and quotes somebody's words after it («Директор вернул:
 * «…»»): only its own first word turns — the quoted words stay exactly as they were written.
 */
export function bossLead(text: string, task: BossTask | null | undefined, departments?: readonly DepartmentLink[] | null): string {
  return text.replace(/^Директор/, () => bossText("Директор", task, departments));
}

/** The same for a phrase about several tasks: the head's word only when a head runs every one of them. */
export function bossTextOf(text: string, tasks: readonly BossTask[], departments?: readonly DepartmentLink[] | null): string {
  const known = departments === undefined ? useBossStore.getState().departments : departments;
  return tasks.length > 0 && tasks.every((task) => runnerOf(task, known) === "head") ? bossText(text, tasks[0], known) : text;
}
