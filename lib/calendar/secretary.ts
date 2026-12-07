import { mergeSpans, type BusySpan } from "@/lib/desk/busy";
import type { Role } from "@/lib/routes";

import { endMs, hhmm } from "./agenda";
import type { CalendarEvent } from "./queries";

/*
 * The secretary runs the directors' calendars (D-256): she reads their meetings, makes, changes,
 * moves and deletes them in their name; a meeting the director marked «Личное» reaches her only as
 * busy time. What a person's own calendar is, what of the director's time she cannot read, and
 * whether a new stretch runs into his busy time — pure functions over the rows and the spans.
 */

/** The key root of the director's busy spans (`useDirectorBusy`): a write asks them again. */
export const DIRECTOR_BUSY_ROOT = "director-busy";

/** The hint under «Личное» of the director's forms, desk and phone: what the switch keeps from whom. */
export const PRIVATE_HINT = "Секретарь увидит только «занят», на стене встречи не будет";

/**
 * Under the people of the secretary's forms: the server leaves every secretary out of what she adds
 * (herself and a colleague, by name or through «все»); the ones the director invited stay.
 */
export const NO_SECRETARY_HINT = "Секретаря на встречу приглашает директор";

/** The secretaries of the company out of a roster: never offered in her forms. */
export function secretaryIdsOf(roster: readonly { id: string; role: string | null }[]): string[] {
  return roster.filter((person) => person.role === "secretary").map((person) => person.id);
}

/**
 * The server's limits on the secretary's writes (D-256), its code → the words. The codes are the
 * database's: a rename there is one line here.
 */
const SECRETARY_REFUSALS: readonly (readonly [code: string, words: string])[] = [
  ["event_too_long", "Слишком длинно: название — до 200 знаков"],
  ["event_bad_time", "Проверьте время встречи"],
  ["too_many_meetings", "На сегодня встреч поставлено слишком много"],
];

/**
 * A repeat of her put whose meeting has been deleted (or made «Личное») since: the key is spent, and
 * the server answers it with its one word for a meeting that is not there.
 */
export const SPENT_KEY = "event_not_found";

/** The words of a refusal of the secretary's limits; null — none of them. */
export function secretaryRefusal(message: string): string | null {
  return SECRETARY_REFUSALS.find(([code]) => message.includes(code))?.[1] ?? null;
}

type Takes = Pick<CalendarEvent, "author_id" | "participants">;

/** A person takes part in a meeting: made it, or is on its list (whatever the answer). */
export function takesPart(event: Takes, meId: string): boolean {
  if (!meId) return false;
  return event.author_id === meId || event.participants.some((person) => person.user_id === meId);
}

/**
 * Who hears the recording a meeting was set with (D-256) — the server's rule, said once for both
 * screens: whoever said it, a director, and a person the director put on the meeting himself. The
 * recording is his whole phrase, so a seat a secretary gave (`added_by`) opens the meeting, never
 * his voice.
 */
export function hearsRecording(event: Pick<CalendarEvent, "author_id" | "participants">, viewer: { userId: string; isDirector: boolean }): boolean {
  if (!viewer.userId) return false;
  if (viewer.isDirector || event.author_id === viewer.userId) return true;
  return event.participants.some((person) => person.user_id === viewer.userId && !person.added_by);
}

/**
 * What a director's form says of «Личное» when it saves (D-256). A new meeting always says it. An
 * edit says it only when the switch stands otherwise than on the meeting the form opened with: a
 * form opened before the meeting was made private elsewhere — or a save that waited for the
 * network — must not open it again. Nothing said keeps what the server holds.
 */
export function privateWord(opened: Pick<CalendarEvent, "private"> | null | undefined, personal: boolean): { private?: boolean } {
  if (opened && Boolean(opened.private) === personal) return {};
  return { private: personal };
}

/** The person's own meetings out of a read — the same list when nothing is left out. */
export function ownMeetings<T extends Takes>(events: readonly T[], meId: string): readonly T[] {
  const own = events.filter((event) => takesPart(event, meId));
  return own.length === events.length ? events : own;
}

/** Who reads: enough of the session to know whose calendar is «mine». */
export type CalendarViewer = { userId: string; role: Role } | null;

/**
 * What a read of «my calendar» hands this viewer. A director's calendar is the company's (every
 * meeting RLS gives him); anyone else's — only the meetings they take part in: RLS gives a
 * secretary the directors' meetings too (D-256), and they are not hers. An unknown viewer gets
 * nothing yet (undefined, as a read on its way) — never somebody else's calendar for a moment.
 */
export function mineFor<T extends Takes>(events: readonly T[] | undefined, viewer: CalendarViewer): readonly T[] | undefined {
  if (events === undefined) return undefined;
  if (!viewer) return undefined;
  if (viewer.role === "director") return events;
  return ownMeetings(events, viewer.userId);
}

/** One meeting read by id, for «my calendar»: null when it is not this viewer's (see `mineFor`). */
export function oneMineFor<T extends Takes>(event: T | null | undefined, viewer: CalendarViewer): T | null | undefined {
  if (event === undefined || event === null) return event;
  if (!viewer) return undefined;
  if (viewer.role === "director") return event;
  return takesPart(event, viewer.userId) ? event : null;
}

/** What the secretary may do to a meeting, as the server allows it: anything but a private one. */
export function secretaryMayChange(event: Pick<CalendarEvent, "private">): boolean {
  return !event.private;
}

type Timed = Pick<CalendarEvent, "starts_at" | "ends_at"> & { cancelled_at?: string | null };

/** A meeting as a span of time: no end lasts an hour (as `director_busy` counts it). */
function spanOfMeeting(event: Timed): BusySpan {
  return { starts_at: event.starts_at, ends_at: new Date(endMs(event)).toISOString() };
}

/** Pieces shorter than this (a second's rounding between the server's and the page's clocks) are dropped. */
const SLIVER_MS = 60_000;

/**
 * The director's time a secretary cannot read (D-256 «Личное»): his busy spans (`director_busy`)
 * minus the time under every meeting she sees. What is left is busy for a reason she is not told —
 * the hatched «Занят» of her week and month. Cancelled meetings cover nothing.
 */
export function privateSpans(spans: readonly BusySpan[], visible: readonly Timed[]): BusySpan[] {
  const covers = mergeSpans(visible.filter((event) => !event.cancelled_at).map(spanOfMeeting)).map((span) => [Date.parse(span.starts_at), Date.parse(span.ends_at)] as const);
  const out: BusySpan[] = [];
  for (const span of spans) {
    let from = Date.parse(span.starts_at);
    const to = Date.parse(span.ends_at);
    for (const [a, b] of covers) {
      if (b <= from) continue;
      if (a >= to) break;
      if (a - from >= SLIVER_MS) out.push({ starts_at: new Date(from).toISOString(), ends_at: new Date(a).toISOString() });
      from = Math.max(from, b);
      if (from >= to) break;
    }
    if (to - from >= SLIVER_MS) out.push({ starts_at: new Date(from).toISOString(), ends_at: new Date(to).toISOString() });
  }
  return out;
}

/**
 * The director's busy time a stretch `from`–`to` runs into, merged and in order — what the
 * secretary's form says before she saves («Директор в это время занят · 15:00–16:00», D-256).
 * His busy time is his private time (`privateSpans` of `spans` against every meeting `known`) and
 * the meetings `known` he takes part in and has not refused — `exceptId` (the meeting being changed)
 * left out, so a meeting never runs into itself. With several directors the private time is theirs
 * together: `director_busy` does not say whose.
 */
export function directorClash({
  spans,
  known,
  directorId,
  exceptId = null,
  from,
  to,
}: {
  /** `director_busy` of the day; null — not read yet: only the meetings known speak. */
  spans: readonly BusySpan[] | null;
  known: readonly CalendarEvent[];
  directorId: string;
  exceptId?: string | null;
  from: string;
  to: string;
}): BusySpan[] {
  const visible = known.filter((event) => !event.cancelled_at);
  const hidden = spans ? privateSpans(spans, visible) : [];
  const his = visible
    .filter((event) => event.id !== exceptId)
    .filter((event) => event.author_id === directorId || event.participants.some((person) => person.user_id === directorId && person.status !== "declined"))
    .map(spanOfMeeting);
  const start = Date.parse(from);
  const end = Date.parse(to);
  return mergeSpans([...hidden, ...his]).filter((span) => Date.parse(span.starts_at) < end && Date.parse(span.ends_at) > start);
}

/** «Директор в это время занят · 15:00–16:00» (two spans at most, then «и ещё N»); null — free. */
export function clashWords(clash: readonly BusySpan[]): string | null {
  if (clash.length === 0) return null;
  const shown = clash.slice(0, 2).map((span) => `${hhmm(span.starts_at)}–${hhmm(span.ends_at)}`);
  const more = clash.length > 2 ? ` и ещё ${clash.length - 2}` : "";
  return `Директор в это время занят · ${shown.join(", ")}${more}`;
}

/** The directors whose calendar a secretary may put a meeting in: the active ones, by name. */
export function directorsOf<T extends { id: string; full_name: string; role: string; is_active?: boolean }>(people: readonly T[]): T[] {
  return people.filter((person) => person.role === "director" && person.is_active !== false).sort((a, b) => a.full_name.localeCompare(b.full_name, "ru"));
}
