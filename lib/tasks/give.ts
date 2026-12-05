import { aqtobeHour } from "@/lib/ai/time";
import { addDays, todayYmd, weekdayOf } from "@/lib/datetime/calendar";
import { shortName } from "@/lib/people/names";
import type { BoardTask } from "@/lib/pulse/board";

import { wallIso } from "./deadline-choices";
import type { ManualTask } from "./manual-issue";
import { pluralRu } from "./status-text";

/**
 * «Новая задача» of a head (D-227): a head gives tasks by hand — no voice, no parser (the owner,
 * 2026-11-30). Who («Кому», the people of the branch, one or several — several share a group, D-02),
 * what («Что сделать», one line), the details, the deadline, «срочно» — and «Поручить». The form,
 * its rules and the body of `POST /api/tasks` live here, pure, for the phone's sheet and the
 * computer's form alike (`useGiveTask` in lib/tasks/mutations.ts sends it).
 */

export type GiveDraft = {
  assigneeIds: string[];
  title: string;
  body: string;
  /** null — without a deadline */
  deadlineIso: string | null;
  urgent: boolean;
};

/**
 * The route's bounds: the form says them before the server has to, and the server's schema
 * (`ManualTaskSchema`, lib/tasks/manual-issue.ts) is built on these very numbers. `people` — as many
 * as one phrase of the director may name (D-02). Plain numbers here: the form is a phone screen, and
 * the schema's zod stays out of the browser (D-126).
 */
export const GIVE_LIMITS = { people: 20, title: 300, body: 2000 } as const;

/** An instant as the route's schema takes it (`z.iso.datetime({ offset: true })`): seconds, a real day, `Z` or `±HH:MM`. */
const INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function isInstant(iso: string): boolean {
  const match = INSTANT.exec(iso);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return month >= 1 && month <= 12 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function emptyGive(assigneeIds: readonly string[] = []): GiveDraft {
  return { assigneeIds: [...assigneeIds], title: "", body: "", deadlineIso: null, urgent: false };
}

export type GiveProblem = "nobody" | "too_many" | "no_title" | "title_long" | "body_long" | "deadline_past";

/** What stands between the form and «Поручить», in its order down the form. */
export function giveProblems(draft: GiveDraft, now: Date = new Date()): GiveProblem[] {
  const problems: GiveProblem[] = [];
  if (draft.assigneeIds.length === 0) problems.push("nobody");
  if (draft.assigneeIds.length > GIVE_LIMITS.people) problems.push("too_many");
  const title = draft.title.trim();
  if (!title) problems.push("no_title");
  if (title.length > GIVE_LIMITS.title) problems.push("title_long");
  if (draft.body.trim().length > GIVE_LIMITS.body) problems.push("body_long");
  if (draft.deadlineIso && new Date(draft.deadlineIso).getTime() <= now.getTime()) problems.push("deadline_past");
  return problems;
}

/** The words of a problem under its field; the empty ones are said by the disabled «Поручить» alone. */
export const GIVE_PROBLEM_WORDS: Record<GiveProblem, string> = {
  nobody: "Кому — выберите человека",
  too_many: `Не больше ${GIVE_LIMITS.people} человек за раз`,
  no_title: "Что сделать — одной строкой",
  title_long: `Короче — до ${GIVE_LIMITS.title} знаков, остальное в подробности`,
  body_long: `Подробности — до ${GIVE_LIMITS.body} знаков`,
  deadline_past: "Это время уже прошло — выберите позже",
};

/**
 * Nothing stands in the way, and the body is one the route's schema takes: the bounds are the same
 * numbers, the deadline an instant of its shape (give.test.ts holds the two to each other). The people
 * are checked by count; their ids come from the picker, not the hand.
 */
export function canGive(draft: GiveDraft, now: Date = new Date()): boolean {
  return giveProblems(draft, now).length === 0 && (!draft.deadlineIso || isInstant(draft.deadlineIso));
}

/** The body of `POST /api/tasks` (`ManualTask`) — the key is the tap's, so a repeat is the same task (principle 7). */
export type GiveBody = ManualTask;

export function giveBody(draft: GiveDraft, requestId: string): GiveBody {
  const body = draft.body.trim();
  return {
    assignee_ids: [...new Set(draft.assigneeIds)],
    title: draft.title.trim().replace(/\s+/g, " "),
    ...(body ? { body } : {}),
    ...(draft.deadlineIso ? { deadline_iso: draft.deadlineIso } : {}),
    ...(draft.urgent ? { priority: "high" as const } : {}),
    client_request_id: requestId,
  };
}

/**
 * «Выдать снова» of a head (D-139, D-227): a closed task of the department goes out again by hand,
 * as «Новая задача» — the same words, the deadline picked, «срочно» kept. Voice and the parser are the
 * director's, so the head's copy carries no recording (the director's own «Выдать снова» keeps it).
 * Words longer than the form takes are cut to its bounds, never refused.
 */
export function reissueBody(
  task: { title: string; body: string | null; priority?: string | null },
  assigneeId: string,
  deadlineIso: string | null,
  requestId: string,
): GiveBody {
  const title = task.title.trim().replace(/\s+/g, " ").slice(0, GIVE_LIMITS.title);
  const body = (task.body ?? "").trim().slice(0, GIVE_LIMITS.body);
  return {
    assignee_ids: [assigneeId],
    title,
    ...(body ? { body } : {}),
    ...(deadlineIso ? { deadline_iso: deadlineIso } : {}),
    ...(task.priority === "high" ? { priority: "high" as const } : {}),
    client_request_id: requestId,
  };
}

/** «Поручено · Стас», «Поручено · Стас и Айгуль», «Поручено · 3 человека». */
export function giveReceipt(names: readonly string[]): string {
  if (names.length === 0) return "Поручено";
  if (names.length === 1) return `Поручено · ${shortName(names[0]) || names[0]}`;
  if (names.length === 2) return `Поручено · ${names.map((name) => shortName(name) || name).join(" и ")}`;
  return `Поручено · ${names.length} ${pluralRu(names.length, ["человек", "человека", "человек"])}`;
}

/** The quiet hours' promise (D-38): «уйдёт в 08:00»; null — it goes now. */
export function giveWhen(quiet: boolean, opensAt: string): string | null {
  return quiet ? `уйдёт в ${opensAt}` : null;
}

/**
 * When a task given in the quiet hours goes (D-38): the window's next opening by the Aqtobe clock —
 * this morning before it, tomorrow after the evening's close. Only for the rows shown at the tap; the
 * server decides for real.
 */
export function nextOpening(now: Date, opensAt: string): string {
  const today = todayYmd(now);
  const hour = aqtobeHour(now);
  return new Date(wallIso(hour < 12 ? today : addDays(today, 1), opensAt.padStart(5, "0"))).toISOString();
}

export type GivePreset = { label: string; iso: string };

/** The last working day of the month the day is in (D-187: «до конца месяца»). */
function monthEnd(ymd: string): string {
  const [year, month] = ymd.split("-").map(Number) as [number, number];
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  let day = addDays(next, -1);
  while (weekdayOf(day) > 4) day = addDays(day, -1);
  return day;
}

/**
 * The deadline chips — the director's line of text has the same four (`DUE_PRESETS`, D-192), here as
 * instants: the end of today, tomorrow, the week's end (Friday) and the month's (its last working
 * day), all 18:00; one already behind (or within the half hour) is left out.
 */
export function givePresets(now: Date = new Date()): GivePreset[] {
  const today = todayYmd(now);
  const weekday = weekdayOf(today);
  const friday = addDays(today, weekday <= 4 ? 4 - weekday : 11 - weekday);
  const presets: GivePreset[] = [
    { label: "Сегодня", iso: wallIso(today, "18:00") },
    { label: "Завтра", iso: wallIso(addDays(today, 1), "18:00") },
    { label: "Конец недели", iso: wallIso(friday, "18:00") },
    { label: "Конец месяца", iso: wallIso(monthEnd(today), "18:00") },
  ];
  const floor = now.getTime() + 30 * 60_000;
  const seen = new Set<string>();
  return presets.filter((preset) => {
    if (new Date(preset.iso).getTime() < floor || seen.has(preset.iso)) return false;
    seen.add(preset.iso);
    return true;
  });
}

/**
 * The rows «У отдела» shows at the tap (principle 1a): one per person, «не принята» or «уйдёт в
 * 08:00»; the real rows replace them when the department's list is read again.
 */
export function pendingGiven(
  draft: GiveDraft,
  {
    requestId,
    people,
    head,
    departmentId,
    companyId,
    now,
    heldUntil,
  }: {
    requestId: string;
    people: readonly { id: string; full_name: string }[];
    head: { id: string; full_name: string };
    departmentId: string | null;
    companyId: string;
    now: Date;
    /** outside the delivery window: when it goes (the task waits as `scheduled`) */
    heldUntil: string | null;
  },
): BoardTask[] {
  const at = now.toISOString();
  const body = giveBody(draft, requestId);
  return body.assignee_ids.map((id, index) => ({
    id: `pending:${requestId}:${index}`,
    company_id: companyId,
    author_id: head.id,
    assignee_id: id,
    department_id: departmentId,
    delegated_from: null,
    parent_task_id: null,
    passed_to: null,
    passed: null,
    group_id: null,
    title: body.title,
    body: body.body ?? null,
    status: heldUntil ? "scheduled" : "sent",
    priority: draft.urgent ? "high" : "normal",
    deadline: draft.deadlineIso,
    created_at: at,
    updated_at: at,
    accepted_at: null,
    completed_at: null,
    closed_at: null,
    scheduled_send_at: heldUntil,
    source: "typed",
    source_audio_path: null,
    source_transcript: null,
    recurrence_rule_id: null,
    assignee: { full_name: people.find((person) => person.id === id)?.full_name ?? "" },
    author: { full_name: head.full_name },
    question: null,
    question_id: null,
    question_at: null,
    decline_reason: null,
    time_request: null,
    suggestion: null,
    nudged_at: null,
    partial: false,
    rework_comment: null,
    last_message: null,
    seen_seq: 0,
  })) as unknown as BoardTask[];
}
