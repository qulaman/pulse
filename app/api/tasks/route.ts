import { after } from "next/server";

import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiError, apiOk, NO_ACCESS, rpcFailure, rpcResult } from "@/lib/api/respond";
import { kickDeliveries } from "@/lib/push/send";
import { deadlineAhead, manualTaskPayload, manualTaskResult, ManualTaskSchema, type ManualTask } from "@/lib/tasks/manual-issue";

/**
 * «Новая задача» → «Поручить» (D-227): a head of a department gives a task by hand to people of the
 * branch. One `confirm_voice_batch` under the head's own rights — the branch (`not_your_person`), the
 * department stamp, the delivery window and the key are the SQL's; several people share one group
 * (D-02). The answer: `{ result: { task_ids, scheduled }, duplicate }`, `scheduled` — the tasks wait
 * for the morning window.
 */
export const POST = withAuth<ManualTask>(
  ["manager"],
  async ({ req, body }) => {
    if (!deadlineAhead(body.deadline_iso, Date.now())) {
      return apiError(422, "deadline_in_past", "Это время уже прошло — выберите позже");
    }

    const supabase = await userSupabase(req);
    const { data, error } = await supabase.rpc("confirm_voice_batch", {
      payload: manualTaskPayload(body),
      client_request_id: body.client_request_id,
    });

    if (error) {
      return rpcFailure(
        error,
        {
          not_your_person: [403, "Этот человек не в вашем отделе"],
          no_department: [403, "У вас пока нет отдела — задачи выдаёт директор"],
          assignee_inactive: [404, "Такого сотрудника нет"],
          // only tasks are sent; `forbidden_kind` before `forbidden`: the first word found wins
          forbidden_kind: NO_ACCESS,
          forbidden: NO_ACCESS,
        },
        "confirm_voice_batch",
      );
    }

    const { result, duplicate } = rpcResult(data);
    // the outbox trigger queued the pushes of the tasks that went now; send them after the answer
    after(() => kickDeliveries());
    return apiOk({ result: manualTaskResult(result), duplicate });
  },
  ManualTaskSchema,
);
