import { z } from "zod";

import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiOk, NO_ACCESS, rpcFailure, rpcResult, type RpcRefusal } from "@/lib/api/respond";

const BodySchema = z.strictObject({
  /** null — a new department; otherwise the department written whole */
  id: z.guid().nullable(), // guid: seed ids are not RFC-4122
  /** the SQL says what a name may be (`invalid_name`): one rule, one set of words */
  name: z.string().max(200),
  head_id: z.guid().nullable(),
  parent_id: z.guid().nullable(),
  client_request_id: z.uuid(),
});

/**
 * «No id», «no head», «no department above»: the function takes null for each, but the generated
 * types call every argument without a default a string — the same cast as the daily report's NO_TIME.
 */
const NONE = null as unknown as string;

/** The words of `save_department`'s refusals (D-221), the order of a message's first match. */
const SAVE_REFUSALS: Record<string, RpcRefusal> = {
  name_taken: [409, "Такой отдел уже есть"],
  head_taken: [409, "Этот человек уже ведёт другой отдел"],
  head_role: [422, "Руководителем отдела может быть сотрудник или руководитель"],
  cycle: [422, "Отдел не может входить сам в себя"],
  invalid_name: [422, "Название отдела — от 1 до 60 знаков"],
  department_not_found: [404, "Отдел не найден"],
  forbidden: NO_ACCESS,
};

/**
 * A department created or written whole (D-221): its name, its head and where it stands. One RPC
 * under the caller's own rights — the rules (who may, a head of this company, no loop) live in the
 * SQL; a head who was an employee becomes a manager in the same step. A repeat with the same
 * `client_request_id` gets the first answer back. A head of a department splits their own into
 * groups (D-229): the SQL lets them write the departments under their own and nothing else.
 */
export const POST = withAuth<z.infer<typeof BodySchema>>(
  ["director", "secretary", "manager"],
  async ({ req, body }) => {
    const supabase = await userSupabase(req);
    const { data, error } = await supabase.rpc("save_department", {
      p_id: body.id ?? NONE,
      p_name: body.name,
      p_head_id: body.head_id ?? NONE,
      p_parent_id: body.parent_id ?? NONE,
      client_request_id: body.client_request_id,
    });
    if (error) return rpcFailure(error, SAVE_REFUSALS, "save_department");
    return apiOk(rpcResult(data));
  },
  BodySchema,
);
