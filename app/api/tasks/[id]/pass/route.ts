import { after } from "next/server";
import { z } from "zod";

import { TASK_ID, userSupabase, withAuth } from "@/lib/api/handler";
import { apiOk, NO_ACCESS, NO_PERSON, NO_TASK, rpcFailure, rpcResult, STATUS_MOVED } from "@/lib/api/respond";
import { kickDeliveries } from "@/lib/push/send";

const BodySchema = z.strictObject({
  assignee_id: z.guid(),
  /** the head's word to the new person, rides in the copy and its push */
  note: z.string().max(500).optional(),
  client_request_id: z.uuid(),
});

type PassTaskArgs = { task_id: string; new_assignee_id: string; note?: string; client_request_id: string };

/**
 * `pass_task` (migration 20261130100000_head_rights.sql) is called through this narrow shape until
 * the generated types carry it; the arguments are the SQL signature's.
 */
type PassTaskClient = {
  rpc(fn: "pass_task", args: PassTaskArgs): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/**
 * «Передать» (D-226): a head holding a task hands it to any other person of the team, for good. The
 * old task closes as passed on; the person gets a copy with the same author, department, words,
 * deadline and recording, and the only push. One RPC under the head's own rights does it all. The
 * answer: `{ result: { old_task_id, new_task_id, assignee, scheduled_send_at }, duplicate }`.
 */
export const POST = withAuth<z.infer<typeof BodySchema>>(
  ["manager"],
  async ({ req, body, params }) => {
    const supabase = (await userSupabase(req)) as unknown as PassTaskClient;
    const { data, error } = await supabase.rpc("pass_task", {
      task_id: params.id,
      new_assignee_id: body.assignee_id,
      note: body.note?.trim() || undefined,
      client_request_id: body.client_request_id,
    });

    if (error) {
      return rpcFailure(
        error,
        {
          task_not_found: NO_TASK,
          assignee_not_found: NO_PERSON,
          same_assignee: [409, "Задача уже у этого человека"],
          invalid_transition: STATUS_MOVED,
          forbidden: NO_ACCESS,
        },
        "pass_task",
      );
    }

    // the copy's push to the new person goes out right away, not with the sweep
    after(() => kickDeliveries());

    return apiOk(rpcResult(data));
  },
  BodySchema,
  { id: TASK_ID },
);
