import { z } from "zod";

import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiOk, NO_ACCESS, rpcFailure, rpcResult } from "@/lib/api/respond";

const BodySchema = z.strictObject({ client_request_id: z.uuid() });

/**
 * A department deleted (D-221): its people stay without a department — they answer to the director
 * — and the departments under it go to its parent. Refused while a task of the department is still
 * open: that work has a head to answer to. A head of a department deletes a group under their own
 * (D-229) — never their own department; the SQL decides.
 */
export const DELETE = withAuth<z.infer<typeof BodySchema>>(
  ["director", "secretary", "manager"],
  async ({ req, body, params }) => {
    const supabase = await userSupabase(req);
    const { data, error } = await supabase.rpc("delete_department", { p_id: params.id, client_request_id: body.client_request_id });
    if (error) {
      return rpcFailure(
        error,
        {
          has_open_tasks: [409, "В отделе есть незакрытые задачи — сначала закройте или передайте их"],
          department_not_found: [404, "Отдел не найден"],
          forbidden: NO_ACCESS,
        },
        "delete_department",
      );
    }
    return apiOk(rpcResult(data));
  },
  BodySchema,
  { id: { code: "department_not_found", message: "Отдел не найден" } },
);
