import type { CalendarEvent } from "@/lib/calendar/queries";

import { COMPANY, P, PEOPLE } from "../desk-tasks/fixtures";

/**
 * Ербол's meetings for the desk's «Календарь» (D-245): only the ones he is in, as RLS gives a head
 * (`events_select`: the director all, anyone else — his own and the ones he is invited to). The
 * director's other meetings are not here: the head's screen never had them to read.
 */

type Who = keyof typeof P;
type Answer = "going" | "invited" | "declined";

const MIN = 60_000;
const nameOf = (id: string) => PEOPLE.find((person) => person.id === id)?.full_name ?? "Сотрудник";
const id = (n: number) => `00000000-0000-4000-9200-${String(n).padStart(12, "0")}`;

/** An instant on the Aqtobe clock: `days` from today at hh:mm. */
function atDay(now: Date, days: number, hm: string): string {
  const wall = new Date(now.getTime() + 5 * 60 * MIN);
  const [h, m] = hm.split(":").map(Number);
  return new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate() + days, h - 5, m)).toISOString();
}

function meeting(n: number, title: string, starts: string, ends: string | null, location: string | null, who: [Who, Answer, string?][], by: Who = "director"): CalendarEvent {
  const eventId = id(n);
  return {
    id: eventId,
    company_id: COMPANY,
    author_id: P[by],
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
    created_at: starts,
    updated_at: starts,
    participants: [[by, "going"] as [Who, Answer], ...who].map(([person, status, reason]) => ({
      event_id: eventId,
      user_id: P[person],
      status,
      reason: reason ?? null,
      responded_at: null,
      created_at: starts,
      person: { full_name: nameOf(P[person]) },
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
