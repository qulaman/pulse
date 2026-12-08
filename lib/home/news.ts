/**
 * News on the home dashboard (D-264) — what came from the other side, as apart from what the person
 * has just done themselves. Pure: the screens decide what to say and what the phone plays.
 *
 * Two rules live here. A heap is answered once: changes that follow one another closely are one
 * touch of the phone, not a row of them (`spaced`). And a row the person's own move took away that
 * comes back as it was — «Отменить» of that move, or a write the server refused — is not news:
 * nobody on the other side did anything (`turnMark`, `leftMarks`, `cameBackAsItWas`).
 */

/** Changes closer than this to the last answered one are the same heap: the phone answers once. */
export const NEWS_GAP_MS = 2_000;

/** Whether news at `now` is a new moment and not more of the heap answered at `lastAt`. */
export function spaced(now: number, lastAt: number, gapMs = NEWS_GAP_MS): boolean {
  return now - lastAt >= gapMs;
}

/** What of a row says «this turn of the work»: any of it new, and the other side has moved. */
type Turn = {
  id: string;
  status: string;
  updated_at?: string | null;
  completed_at?: string | null;
  question?: string | null;
  decline_reason?: string | null;
  time_request?: { proposed?: string | null } | null;
  last_message?: { id: string } | null;
};

/** The mark of a row as it stands: the same mark later is the same row put back, not a new turn. */
export function turnMark(task: Turn): string {
  return [task.status, task.updated_at ?? "", task.completed_at ?? "", task.question ?? "", task.decline_reason ?? "", task.time_request?.proposed ?? "", task.last_message?.id ?? ""].join("|");
}

const NO_MARKS: ReadonlyMap<string, string> = new Map();

/**
 * The marks of the rows that have left the list between `prev` and `next`, added to those that left
 * before (`left`). Returns `left` itself when nothing has gone, so a state holding it does not change.
 */
export function leftMarks(prev: readonly Turn[], next: readonly Turn[], left: ReadonlyMap<string, string> = NO_MARKS): ReadonlyMap<string, string> {
  const stays = new Set(next.map((task) => task.id));
  const gone = prev.filter((task) => !stays.has(task.id));
  if (gone.length === 0) return left;
  const marks = new Map(left);
  for (const task of gone) marks.set(task.id, turnMark(task));
  return marks;
}

/** A row that left and is back exactly as it left: the person's own move undone, not news. */
export function cameBackAsItWas(task: Turn, left: ReadonlyMap<string, string>): boolean {
  return left.get(task.id) === turnMark(task);
}
