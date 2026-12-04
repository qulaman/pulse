"use client";

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/Toast";
import { handBody, type Who } from "@/lib/mindboard/assignPoint";
import { isNetworkError, NetworkError } from "@/lib/net";
import { shortName } from "@/lib/people/names";
import { spendRequestKey } from "@/lib/request-key";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { pluralRu } from "@/lib/tasks/status-text";
import { voiceApi, VoiceApiError } from "@/lib/voice/api";

import { noteKeys, type Note } from "./queries";

/**
 * «Поручить» on a note or a board's point (D-108): the director picks a person in the sheet
 * and the task is sent from where they stand — no trip to /confirm. The pick is the
 * confirmation (D-36 holds: nothing leaves without the director's tap on a name).
 *
 * The same RPC as every batch — `confirm_voice_batch` through `/api/voice/confirm` — with
 * one task: the first line is the title, the rest the body (D-81), the recording of the
 * thought follows it (principle 5), `note_id` marks what the note became (D-75 §5). Outside
 * the delivery window the task waits for the morning like any other (D-38), unless the
 * director asked «сразу». Online only: a task handed out «later» is worse than an honest
 * «нет связи», and the note keeps its button.
 *
 * On the desk a line is handed out with more (D-254): several people — a task each, one group
 * (D-02); a deadline; «срочно»; and `kids` — the sub-points of a point given whole: they go
 * inside the task as a list and are marked as that task's lines.
 */

/**
 * `client_request_id` is minted with the pick, not per attempt: a retry after a lost answer —
 * the hook's own or the next tap on «Поручить» — lands on the task already made (principle 7).
 */
export type AssignInput = {
  note: Note;
  person: Who;
  forceNow: boolean;
  client_request_id: string;
  /** everybody the line goes to, `person` first (D-254); absent — `person` alone */
  people?: readonly Who[];
  deadlineIso?: string | null;
  urgent?: boolean;
  /** the sub-points that go inside the task of a point given whole */
  kids?: readonly Note[];
};

export type AssignResult = { taskId: string | null; scheduled: boolean };

const peopleOf = (input: Pick<AssignInput, "person" | "people">): readonly Who[] => (input.people && input.people.length > 0 ? input.people : [input.person]);

/**
 * The sub-points of a point given whole become lines of its task: the same mark the point got, so
 * the board shows them handed out and never offers them a second time. One table, the author's own
 * rows; a repeat writes the same values, and a line that became a task meanwhile is left alone.
 */
async function markKids(taskId: string, kidIds: string[]): Promise<void> {
  if (kidIds.length === 0) return;
  const supabase = createBrowserSupabase();
  const { error } = await supabase.from("notes").update({ converted_task_id: taskId, converted_at: new Date().toISOString() }).in("id", kidIds).is("converted_task_id", null);
  if (error) throw new Error(error.message);
}

/**
 * The marks that did not get through: task → its sub-points. The task exists by then, so the line
 * is sent whatever happens to its marks — failing it would show the director «не получилось» over a
 * task his person already has. The marks are tried again here: with the network back, and before
 * the next line is sent.
 */
const unmarked = new Map<string, string[]>();
const MARK_WAITS_MS = [0, 400, 1200];

async function markKidsSurely(taskId: string, kidIds: string[]): Promise<void> {
  if (kidIds.length === 0) return;
  for (const wait of MARK_WAITS_MS) {
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      await markKids(taskId, kidIds);
      unmarked.delete(taskId);
      return;
    } catch {
      // the next try, or the queue
    }
  }
  unmarked.set(taskId, kidIds);
}

async function markLeftovers(): Promise<void> {
  for (const [taskId, kidIds] of [...unmarked]) {
    try {
      await markKids(taskId, kidIds);
      unmarked.delete(taskId);
    } catch {
      // stays for the next time
    }
  }
}

if (typeof window !== "undefined") window.addEventListener("online", () => void markLeftovers());

/** The tasks of one line: the pick's idempotency key, its note marked by `note_id`. */
async function sendAssign(input: AssignInput): Promise<AssignResult> {
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new NetworkError();
  const { note, forceNow, client_request_id } = input;
  const kids = input.kids ?? [];
  if (unmarked.size > 0) await markLeftovers();
  // one body for a line handed out here and for «Поручить этот пункт» with its undo window (D-177)
  const res = await voiceApi.confirm(
    handBody(note, { people: peopleOf(input), deadlineIso: input.deadlineIso ?? null, urgent: input.urgent ?? false, details: kids.map((kid) => kid.text) }, client_request_id, forceNow),
  );
  // the answer is in: the same line handed out again (its task deleted, say) is a new order
  spendRequestKey(client_request_id);
  const ids = (res.result.task_ids as string[] | null | undefined) ?? [];
  const taskId = ids[0] ?? null;
  // the task is made: its sub-points are marked with retries, and a mark that still fails waits in
  // `unmarked` — the screen shows them inside the task at once either way (`markHanded`)
  if (taskId) await markKidsSurely(taskId, kids.map((kid) => kid.id));
  return { taskId, scheduled: res.result.scheduled === true };
}

/** The note turns into «В деле» / «→ Марат» at once; Realtime confirms the same row. */
function markHanded(queryClient: QueryClient, userId: string, noteIds: readonly string[], taskId: string) {
  const convertedAt = new Date().toISOString();
  const ids = new Set(noteIds);
  queryClient.setQueryData<Note[]>(noteKeys.mine(userId), (rows) =>
    (rows ?? []).map((row) => (ids.has(row.id) && row.converted_task_id === null ? { ...row, converted_task_id: taskId, converted_at: convertedAt } : row)),
  );
}

const handedIds = (input: AssignInput) => [input.note.id, ...(input.kids ?? []).map((kid) => kid.id)];

/** «Ерлан», «Ерлан, Марат» — whom the lines went to, each once. */
const namesOf = (inputs: readonly AssignInput[]) => [...new Set(inputs.flatMap((input) => peopleOf(input).map((person) => shortName(person.full_name))))].join(", ");

function offline(error: unknown): boolean {
  return isNetworkError(error) || (error instanceof VoiceApiError && (error.code === "network" || error.status === 0));
}

export function useAssignNote(me: { userId: string } | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    // the pick is an answer now, not a wish queued for later
    networkMode: "always",
    mutationFn: sendAssign,
    onSuccess: (result, input) => {
      if (me && result.taskId) markHanded(queryClient, me.userId, handedIds(input), result.taskId);
      const who = namesOf([input]);
      toast(result.scheduled ? `Поручено: ${who} · ${peopleOf(input).length > 1 ? "получат" : "получит"} утром` : `Поручено: ${who}`);
    },
    onError: (error) => {
      if (offline(error)) {
        toast("Нет связи — не поручил, попробуйте ещё раз");
        return;
      }
      toast("Не получилось поручить. Попробуйте ещё раз");
    },
  });
}

export type AssignManyResult = { sent: AssignInput[]; failed: AssignInput[]; scheduled: boolean };

/**
 * «Раздать поручения» (D-140): after the briefing every point gets its person and one tap
 * sends them all — one task per point, one after another, each with its own key, each line
 * marked the moment its task exists. One toast for the lot; what did not go stays on the
 * board with its pick, ready for the next tap.
 */
export function useAssignNotes(me: { userId: string } | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    networkMode: "always",
    retry: false,
    mutationFn: async (inputs: AssignInput[]): Promise<AssignManyResult> => {
      const sent: AssignInput[] = [];
      const failed: AssignInput[] = [];
      let scheduled = false;
      for (const [index, input] of inputs.entries()) {
        try {
          const result = await sendAssign(input);
          if (me && result.taskId) markHanded(queryClient, me.userId, handedIds(input), result.taskId);
          scheduled ||= result.scheduled;
          sent.push(input);
        } catch (error) {
          failed.push(input);
          // no network: the rest would fail the same way — keep them for the next tap
          if (offline(error)) {
            failed.push(...inputs.slice(index + 1));
            break;
          }
        }
      }
      return { sent, failed, scheduled };
    },
    onSuccess: ({ sent, failed, scheduled }) => {
      if (sent.length === 0) {
        toast("Не получилось поручить. Попробуйте ещё раз");
        return;
      }
      const head = `Поручено ${sent.length} ${pluralRu(sent.length, ["пункт", "пункта", "пунктов"])}: ${namesOf(sent)}`;
      if (failed.length > 0) toast(`${head} · ${failed.length} не ушли — попробуйте ещё раз`);
      else toast(scheduled ? `${head} · получат утром` : head);
    },
  });
}
