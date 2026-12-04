import { firstLine, restLines } from "@/lib/notes/list";
import type { Note } from "@/lib/notes/queries";

/**
 * The body «Поручить этот пункт» sends (D-177) — the very request `useAssignNote` makes from a
 * line (`lib/notes/assign.ts`): one task, the first line its title, the rest its body, the
 * recording with it, `note_id` marking what the point became. Kept here for the outbox copy of
 * the 5-second «Отменить» window (`holdForUndo`): a page closed inside the window still sends the
 * same request on the next start, and the same `client_request_id` lands once (principle 7).
 */
export const CONFIRM_PATH = "/api/voice/confirm";

export type Who = { id: string; full_name: string };

/**
 * What a line is handed out with on the desk (D-254): the people — each gets a task of their own,
 * sharing one group as «Ерлану и Марату» does (D-02); a deadline as the parser's ISO; «срочно»;
 * `details` — the sub-points that go inside the task as a list, when a point is given whole.
 */
export type HandOrder = { people: readonly Who[]; deadlineIso?: string | null; urgent?: boolean; details?: readonly string[] };

/** A sub-point as one line of the task's body: its words in a row, no line breaks. */
export function detailLine(text: string): string {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ");
}

/** The body of a task: what stood under the heading, then the sub-points as a list. */
export function handDetails(text: string, details: readonly string[] = []): string | null {
  const list = details.map(detailLine).filter(Boolean).map((line) => `— ${line}`);
  return [restLines(text.trim()), list.join("\n")].filter(Boolean).join("\n\n") || null;
}

/** The request of a hand-out: one task per person from one line, the line marked by `note_id`. */
export function handBody(note: Pick<Note, "id" | "text" | "audio_path">, order: HandOrder, clientRequestId: string, forceNow = false) {
  const text = note.text.trim();
  // several people — copies of one order (D-02): the batch turns the key into one group id
  const group = order.people.length > 1 ? "g1" : null;
  const deadline = order.deadlineIso ?? null;
  return {
    client_request_id: clientRequestId,
    source: "typed" as const,
    audio_path: note.audio_path,
    transcript: text,
    parsed_entities: [],
    confirmed_entities: order.people.map((person) => ({
      kind: "task" as const,
      assignee_queries: [],
      assignee_id: person.id,
      assignee_name: person.full_name,
      assignee_confidence: 1,
      group_id: group,
      title: firstLine(text) || text,
      body: handDetails(text, order.details),
      deadline_iso: deadline,
      deadline_confidence: deadline ? 1 : null,
      deadline_source_text: null,
      priority: order.urgent ? ("high" as const) : ("normal" as const),
      scheduled_send_at: null,
      source_span: text,
    })),
    note_id: note.id,
    ...(forceNow ? { force_now: true } : {}),
  };
}

export function assignBody(note: Pick<Note, "id" | "text" | "audio_path">, person: Who, clientRequestId: string, forceNow = false) {
  return handBody(note, { people: [person] }, clientRequestId, forceNow);
}

/**
 * Who stands in the row of faces under «Поручить этот пункт» (D-177, owner's answer 7): the people
 * already on this board's tasks, then the latest the director gave tasks to — each once, up to
 * `limit`, never the director. Pure — tests in `assignPoint.test.ts`.
 */
export function facesFor(
  boardAssignees: readonly (string | null | undefined)[],
  sentNewestFirst: readonly { assignee_id: string | null }[],
  meId: string,
  isPerson: (id: string) => boolean,
  limit = 6,
): string[] {
  const out: string[] = [];
  const take = (id: string | null | undefined) => {
    if (!id || id === meId || out.includes(id) || !isPerson(id) || out.length >= limit) return;
    out.push(id);
  };
  for (const id of boardAssignees) take(id);
  for (const task of sentNewestFirst) take(task.assignee_id);
  return out;
}
