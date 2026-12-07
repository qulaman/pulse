import { atAqtobe } from "@/lib/ai/time";
import type { CalendarEvent } from "@/lib/calendar/queries";
import { takesPart } from "@/lib/calendar/secretary";
import { mergeSpans, type BusySpan } from "@/lib/desk/busy";
import type { Person } from "@/lib/people/queries";
import type { Me } from "@/lib/tasks/queries";

import { COMPANY, P, PEOPLE } from "../desk-tasks/fixtures";

/**
 * Ербол's meetings for the desk's «Календарь» (D-245): only the ones he is in, as RLS gives a head
 * (`events_select`: the director all, anyone else — his own and the ones he is invited to). The
 * director's other meetings are not here: the head's screen never had them to read.
 * The secretary's state (D-256): Сауле runs two directors' calendars — Аян's and Гульнар's — and
 * reads every meeting of theirs but the private ones, which reach her as busy time only.
 */

const id = (n: number) => `00000000-0000-4000-9200-${String(n).padStart(12, "0")}`;

/** The second director of the secretary's state: two calendars to run, «Чей календарь» in the forms. */
export const GULNAR_ID = id(990);
const GULNAR: Person = { ...PEOPLE.find((person) => person.id === P.director)!, id: GULNAR_ID, full_name: "Гульнар Тулегенова", position: "Финансовый директор" };
/** The company of the secretary's state: everyone of the tasks' fixtures and the second director. */
export const SECRETARY_PEOPLE: Person[] = [...PEOPLE, GULNAR];
export const SAULE: Me = { userId: P.saule, companyId: COMPANY, role: "secretary", isActive: true, fullName: "Сауле Ахметова" };

const PERSON = { ...P, gulnar: GULNAR_ID };
type Who = keyof typeof PERSON;
type Answer = "going" | "invited" | "declined";

const nameOf = (id: string) => SECRETARY_PEOPLE.find((person) => person.id === id)?.full_name ?? "Сотрудник";

/** An instant on the Aqtobe clock: `days` from today at hh:mm. */
function atDay(now: Date, days: number, hm: string): string {
  const [h, m] = hm.split(":").map(Number);
  return atAqtobe(now, days, h, m).toISOString();
}

type Extra = { by?: Who; personal?: boolean; setBy?: Who };

function meeting(n: number, title: string, starts: string, ends: string | null, location: string | null, who: [Who, Answer, string?][], { by = "director", personal = false, setBy }: Extra = {}): CalendarEvent {
  const eventId = id(n);
  return {
    id: eventId,
    company_id: COMPANY,
    author_id: PERSON[by],
    title,
    body: null,
    location,
    starts_at: starts,
    ends_at: ends,
    remind_before_min: 30,
    everyone: false,
    reminded_at: null,
    cancelled_at: null,
    audio_path: null,
    source_transcript: null,
    inbox_item_id: null,
    private: personal,
    set_by: setBy ? PERSON[setBy] : null,
    request_id: null,
    created_at: starts,
    updated_at: starts,
    participants: [[by, "going"] as [Who, Answer], ...who].map(([person, status, reason]) => ({
      event_id: eventId,
      user_id: PERSON[person],
      status,
      reason: reason ?? null,
      responded_at: null,
      created_at: starts,
      person: { full_name: nameOf(PERSON[person]) },
    })),
  } as CalendarEvent;
}

/** A fortnight around now, as Ербол reads it. */
export function headEvents(now: Date): CalendarEvent[] {
  return [
    meeting(1, "Планёрка филиала", atDay(now, -1, "09:00"), atDay(now, -1, "09:30"), "Казангапа, 12", [["erbol", "going"], ["bekzat", "going"], ["aizhan", "going"]]),
    meeting(2, "Совет руководителей", atDay(now, 0, "11:00"), atDay(now, 0, "12:00"), "Переговорная", [["erbol", "going"], ["marat", "going"], ["madi", "declined", "В отъезде"]]),
    meeting(3, "Встреча с поставщиком плитки", atDay(now, 1, "15:00"), atDay(now, 1, "16:00"), "Склад на Казангапа", [["erbol", "invited"], ["bekzat", "invited"]]),
    meeting(4, "Разбор продаж филиала", atDay(now, 2, "10:00"), atDay(now, 2, "11:30"), null, [["erbol", "going"], ["stas", "going"]]),
    meeting(5, "Инвентаризация: итоги", atDay(now, 3, "17:00"), null, "Казангапа, 12", [["erbol", "invited"]]),
    meeting(6, "Планёрка филиала", atDay(now, 6, "09:00"), atDay(now, 6, "09:30"), "Казангапа, 12", [["erbol", "going"], ["bekzat", "going"], ["aizhan", "going"]]),
  ];
}

/**
 * The directors' calendars as the company holds them (D-256): Ербол's fortnight, and around today a
 * meeting Сауле put in Аян's calendar, Аян's private hour, Гульнар's meetings (one of them private)
 * and an invitation to Сауле herself. The director reads all of it, a private one with its lock.
 */
export function companyEvents(now: Date): CalendarEvent[] {
  return [
    ...headEvents(now),
    meeting(11, "Встреча с банком", atDay(now, 0, "15:00"), atDay(now, 0, "16:00"), "Отделение на Абулхаир-хана", [["marat", "going"]], { setBy: "saule" }),
    meeting(12, "Врач", atDay(now, 0, "17:00"), atDay(now, 0, "18:00"), null, [], { personal: true }),
    meeting(13, "Бюджет на квартал", atDay(now, 1, "10:00"), atDay(now, 1, "11:00"), "Переговорная", [["director", "going"], ["marat", "invited"]], { by: "gulnar" }),
    meeting(14, "Подготовка к собранию", atDay(now, 1, "12:00"), atDay(now, 1, "12:30"), "Приёмная", [["saule", "invited"]]),
    meeting(15, "Семейное", atDay(now, 2, "14:00"), atDay(now, 2, "15:30"), null, [], { by: "gulnar", personal: true }),
  ];
}

/** What RLS gives Сауле (D-256): every meeting but a private one she is not in. */
export function secretaryEvents(now: Date): CalendarEvent[] {
  return companyEvents(now).filter((event) => !event.private || takesPart(event, P.saule));
}

/**
 * The directors' busy time as `director_busy` answers it: every meeting a director makes or goes to,
 * private ones too, merged; no end lasts an hour.
 */
export function directorBusySpans(now: Date): BusySpan[] {
  const directors = new Set<string>([P.director, GULNAR_ID]);
  const spans = companyEvents(now)
    .filter((event) => directors.has(event.author_id) || event.participants.some((person) => directors.has(person.user_id) && person.status !== "declined"))
    .map((event) => ({ starts_at: event.starts_at, ends_at: event.ends_at ?? new Date(Date.parse(event.starts_at) + 60 * 60_000).toISOString() }));
  return mergeSpans(spans);
}
