import { draftOf, endMs } from "./agenda";
import type { EventDraft } from "./mutations";
import type { CalendarEvent } from "./queries";

/** How long the write of a dragged meeting waits for «Отменить»: everyone in it gets «Перенос» (D-180). */
export const MOVE_HOLD_MS = 5000;

/**
 * The same meeting at another time (D-180, a drag on the desk week): its own draft (`draftOf` —
 * place, agenda, reminder, people or «все» as they are), only the time new. A meeting said without
 * its end keeps none: it still lasts the calendar's one hour.
 */
export function moveDraft(event: CalendarEvent, start: Date, end: Date): EventDraft {
  return { ...draftOf(event), starts_at: start.toISOString(), ends_at: event.ends_at ? end.toISOString() : null };
}

/**
 * The meeting may be dragged: not over yet, and this person's to change — the author's own; for a
 * secretary, who runs the directors' calendars, any meeting but a private one (D-256: the server
 * answers her «not found» for it).
 */
export function canMove(event: Pick<CalendarEvent, "author_id" | "starts_at" | "ends_at"> & { private?: boolean }, meId: string, now: Date, secretary = false): boolean {
  if (!meId || endMs(event) <= now.getTime()) return false;
  return secretary ? !event.private : event.author_id === meId;
}
