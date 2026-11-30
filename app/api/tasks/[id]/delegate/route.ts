import { after } from "next/server";
import { z } from "zod";

import { TASK_ID, userSupabase, withAuth } from "@/lib/api/handler";
import { apiOk, NO_ACCESS, NO_PERSON, NO_TASK, rpcFailure, rpcResult, STATUS_MOVED } from "@/lib/api/respond";
import { kickDeliveries } from "@/lib/push/send";

const BodySchema = z.strictObject({
  assignee_id: z.guid(),
  /** The head's word to the person, rides in the subtask and its push (`handoff_note`) */
  note: z.string().max(500).optional(),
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
  async ({ req, body, params }) => {
    const supabase = await userSupabase(req);
    const { data, error } = await supabase.rpc("delegate_task", {
      task_id: params.id,
      assignee_id: body.assignee_id,
      note: body.note?.trim() || undefined,
      client_request_id: body.client_request_id,
    });

    if (error) {
      return rpcFailure(
        error,
        {
          task_not_found: NO_TASK,
          assignee_not_found: NO_PERSON,
          not_your_person: [403, "Этот человек не в вашем отделе"],
          already_delegated: [409, "Задача уже делегирована"],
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
