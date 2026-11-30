import { after } from "next/server";
import { z } from "zod";

import type { SupabaseClient } from "@supabase/supabase-js";

import { TASK_ID, userSupabase, withAuth } from "@/lib/api/handler";
import { apiError, apiOk, NO_ACCESS, NO_PERSON, NO_TASK, rpcFailure, rpcResult, STATUS_MOVED } from "@/lib/api/respond";
import { shortName } from "@/lib/people/names";
import { kickDeliveries } from "@/lib/push/send";
import { createServiceSupabase } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/types";
import { subtaskOpenWords } from "@/lib/tasks/status-text";

type TaskStatus = Database["public"]["Enums"]["task_status"];

/** The subtask statuses `transition_task` counts as work still going (`subtask_open`). */
const SUBTASK_OPEN: readonly TaskStatus[] = ["scheduled", "sent", "accepted", "in_progress", "rework", "pending_review"];

/** Who does the open subtask of a task, under the caller's own RLS — the one who runs it sees it; null — unseen. */
async function doerOf(supabase: SupabaseClient<Database>, taskId: string): Promise<string | null> {
  const { data } = await supabase
    .from("tasks")
    .select("assignee:profiles!tasks_assignee_id_fkey(full_name)")
    .eq("delegated_from", taskId)
    .in("status", [...SUBTASK_OPEN])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return shortName(data?.assignee?.full_name) || null;
}

const STATUSES = [
  "scheduled",
  "sent",
  "accepted",
  "in_progress",
  "pending_review",
  "done",
  "rework",
  "declined",
  "revoked",
] as const satisfies readonly TaskStatus[];

const BodySchema = z.strictObject({
  to_status: z.enum(STATUSES),
  reason: z.string().optional(), // «Не могу» — becomes a visible message
  comment: z.string().optional(), // rework note from the director
  /** «Это к другому» (D-128): the colleague the employee suggests with the refusal. */
  suggest_assignee_id: z.guid().optional(),
  /** «Выполнено»: the words and the photo travel with the handover, in one transaction (D-64 §3). */
  report: z
    .strictObject({ text: z.string().optional(), file_path: z.string().optional(), partial: z.boolean().optional() })
    .optional(),
  client_request_id: z.uuid(),
});

/**
 * The single door for status changes (docs/BACKEND.md §0.3): the matrix of §7
 * lives in the RPC's trigger, never in the client.
 */
export const POST = withAuth<z.infer<typeof BodySchema>>(
  "any",
  async ({ req, profile, body, params }) => {
    const taskId = params.id;
    const supabase = await userSupabase(req);
    const { data, error } = await supabase.rpc("transition_task", {
      task_id: taskId,
      to_status: body.to_status,
      payload: {
        reason: body.reason ?? null,
        comment: body.comment ?? null,
        report: body.report ?? null,
        suggest_assignee_id: body.suggest_assignee_id ?? null,
      },
      client_request_id: body.client_request_id,
    });

    if (error) {
      // «Не могу» on a task whose work is passed down (D-223): refused, said by the name of who does it
      if (error.message.includes("subtask_open")) {
        return apiError(409, "subtask_open", subtaskOpenWords(await doerOf(supabase, taskId)));
      }
      return rpcFailure(
        error,
        {
          invalid_transition: STATUS_MOVED,
          task_not_found: NO_TASK,
          forbidden: NO_ACCESS,
          assignee_not_found: NO_PERSON,
          same_assignee: [409, "Себя предложить нельзя"],
          // a head hands his task in only after deciding on the work handed in to him (D-230)
          subtask_waits: [409, "Сначала примите, верните или отзовите работу, которую вам сдали"],
        },
        "transition_task",
      );
    }

    after(async () => {
      if (body.to_status === "accepted") {
        // «принял» (D-32): the receipt on the director's card
        const now = new Date().toISOString();
        await createServiceSupabase()
          .from("notification_deliveries")
          .update({ acted_at: now, seen_at: now })
          .eq("task_id", taskId)
          .eq("user_id", profile.userId)
          // only the receipt of the order itself: a message of the same task is acted on
          // by reading it (mark_thread_read), not by taking the task
          .eq("event_kind", "task_sent")
          .is("acted_at", null);
      }
      // awaited: the platform keeps the function alive only for work it is handed (D-125)
      await kickDeliveries();
    });
    return apiOk(rpcResult(data));
  },
  BodySchema,
  { id: TASK_ID },
);
