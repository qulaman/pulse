import { after } from "next/server";
import { z } from "zod";

import { TASK_ID, userSupabase, withAuth } from "@/lib/api/handler";
import { apiError, apiOk, NO_ACCESS, NO_PERSON, NO_TASK, rpcFailure, rpcResult, STATUS_MOVED } from "@/lib/api/respond";
import { pastParentRefusal } from "@/lib/tasks/parent-deadline";
import { kickDeliveries } from "@/lib/push/send";
import type { Database } from "@/lib/supabase/types";

const BodySchema = z.strictObject({
  assignee_id: z.guid(),
  /** The head's word to the person, rides in the subtask and its push (`handoff_note`) */
  note: z.string().max(500).optional(),
  /**
   * An earlier deadline for the subtask than the order's (D-242); absent — the order's. Later than the
   * order's the database refuses (`deadline_past_parent`)
   */
  deadline_iso: z.iso.datetime({ offset: true }).optional(),
  client_request_id: z.uuid(),
});

/**
 * «Делегировать» (D-223, D-226): a head holding the director's task hands the work to a person of the
 * branch. The task stays with the head, who answers for it; the person gets a subtask with the
 * same words, deadline and recording. One RPC does it all; the outbox trigger pushes the person,
 * the director hears nothing. The answer: `{ result: { task_id, child_task_id, assignee,
 * scheduled_send_at }, duplicate }`.
 */
export const POST = withAuth<z.infer<typeof BodySchema>>(
  ["manager"],
  async ({ req, body, params, profile }) => {
    const supabase = await userSupabase(req);
    // the date is sent only when the head gave one: the call stays the very one of a database without it
    const args: Database["public"]["Functions"]["delegate_task"]["Args"] = {
      task_id: params.id,
      assignee_id: body.assignee_id,
      note: body.note?.trim() || undefined,
      client_request_id: body.client_request_id,
      ...(body.deadline_iso ? { new_deadline: body.deadline_iso } : {}),
    };
    const { data, error } = await supabase.rpc("delegate_task", args);

    if (error) {
      // a subtask is due no later than its order (D-242): said with the order's date
      const pastParent = await pastParentRefusal(error, supabase, params.id, true, profile.role);
      if (pastParent) return apiError(409, "deadline_past_parent", pastParent);
      return rpcFailure(
        error,
        {
          task_not_found: NO_TASK,
          assignee_not_found: NO_PERSON,
          not_your_person: [403, "Этот человек не в вашем отделе"],
          already_delegated: [409, "Задача уже делегирована"],
          deadline_in_past: [422, "Это время уже прошло — выберите позже"],
          invalid_transition: STATUS_MOVED,
          forbidden: NO_ACCESS,
        },
        "delegate_task",
      );
    }

    after(() => kickDeliveries());

    return apiOk(rpcResult(data));
  },
  BodySchema,
  { id: TASK_ID },
);
