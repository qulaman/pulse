import { after } from "next/server";
import { z } from "zod";

import { TASK_ID, userSupabase, withAuth } from "@/lib/api/handler";
import { apiOk, NO_ACCESS, NO_TASK, rpcFailure, rpcResult, STATUS_MOVED } from "@/lib/api/respond";
import { kickDeliveries } from "@/lib/push/send";

const BodySchema = z.strictObject({
  client_request_id: z.uuid(),
});

/**
 * D-01: editing a task = revoke + new one. A task still `scheduled` reached
 * nobody and is deleted outright — the RPC decides which of the two happens.
 */
export const POST = withAuth<z.infer<typeof BodySchema>>(
  // the head of a department runs the department's tasks too (D-222): `can_run_task()` in the RPC decides
  ["director", "manager"],
  async ({ req, body, params }) => {
    const taskId = params.id;
    const supabase = await userSupabase(req);
    const { data, error } = await supabase.rpc("revoke_task", {
      task_id: taskId,
      client_request_id: body.client_request_id,
    });

    if (error) {
      return rpcFailure(error, { task_not_found: NO_TASK, forbidden: NO_ACCESS, invalid_transition: STATUS_MOVED }, "revoke_task");
    }

    // «Отозвано» is queued by the trigger: it goes now, not on the next sweep — the person must
    // not go on with work that is called off (principle 8)
    after(() => kickDeliveries());
    return apiOk(rpcResult(data));
  },
  BodySchema,
  { id: TASK_ID },
);
