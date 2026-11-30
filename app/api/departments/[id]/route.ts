import { z } from "zod";

import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiError, apiOk, NO_ACCESS, rpcFailure, rpcResult } from "@/lib/api/respond";
import { openTasksRefusal, type DepartmentOpen } from "@/lib/people/org";
import { createServiceSupabase } from "@/lib/supabase/service";
import { fromDirectorLane } from "@/lib/tasks/department";

const BodySchema = z.strictObject({ client_request_id: z.uuid() });

/** What `delete_department` calls open work of a department: anything not done or recalled. */
const CLOSED = "(done,revoked)";
/** A guard, not a page: no department holds this many open tasks. */
const OPEN_CAP = 2000;
/** How far up a chain of subtasks is followed — as the director's list does (lib/tasks/department-queries.ts). */
const CHAIN_DEPTH = 8;

type Link = { id: string; department_id: string | null; delegated_from: string | null };

/**
 * What keeps the department (E-4): its open tasks, how many of them are the director's own orders
 * done by its people (`fromDirectorLane` — his «Мои» holds them, the department's list leaves them
 * out) and how many wait for the morning (only their author sees them). Read under the service role
 * by the caller's company; only numbers leave — the secretary reads no tasks (D-104). Null — the
 * read failed: the refusal then says no number.
 */
async function openTasksOf(departmentId: string, companyId: string): Promise<DepartmentOpen | null> {
  const service = createServiceSupabase();
  const { data, error } = await service
    .from("tasks")
    .select("id, status, department_id, delegated_from")
    .eq("company_id", companyId)
    .eq("department_id", departmentId)
    .not("status", "in", CLOSED)
    .limit(OPEN_CAP);
  if (error) {
    console.error("department open tasks read failed:", error.message);
    return null;
  }
  const rows = data ?? [];
  const known = new Map<string, Link>(rows.map((row) => [row.id, row]));
  let wanted = [...new Set(rows.map((row) => row.delegated_from).filter((id): id is string => Boolean(id) && !known.has(id as string)))];
  for (let round = 0; round < CHAIN_DEPTH && wanted.length > 0; round++) {
    const links = await service.from("tasks").select("id, department_id, delegated_from").eq("company_id", companyId).in("id", wanted);
    // a link that cannot be read leaves its task counted as the department's own
    if (links.error || !links.data) break;
    for (const link of links.data) known.set(link.id, link);
    wanted = [...new Set(links.data.filter((link) => link.department_id != null && link.delegated_from && !known.has(link.delegated_from)).map((link) => link.delegated_from as string))];
  }
  const morning = rows.filter((row) => row.status === "scheduled").length;
  const mine = rows.filter((row) => row.status !== "scheduled" && fromDirectorLane(row, (id) => known.get(id))).length;
  return { total: rows.length, mine, morning };
}

/**
 * A department deleted (D-221): its people stay without a department — they answer to the director
 * — and the departments under it go to its parent. Refused while a task of the department is still
 * open: that work has a head to answer to; the refusal says how many and, by the caller's role,
 * what to do. A head of a department deletes a group under their own (D-229) — never their own
 * department; the SQL decides.
 */
export const DELETE = withAuth<z.infer<typeof BodySchema>>(
  ["director", "secretary", "manager"],
  async ({ req, body, params, profile }) => {
    const supabase = await userSupabase(req);
    const { data, error } = await supabase.rpc("delete_department", { p_id: params.id, client_request_id: body.client_request_id });
    if (error) {
      if (error.message.includes("has_open_tasks")) {
        // the refusal in the words of who asked (E-4, A-11): how many, whose, and who closes them;
        // the numbers beside the words, so the dialog leads where the tasks are
        const open = await openTasksOf(params.id, profile.companyId);
        return apiError(409, "has_open_tasks", openTasksRefusal(profile.role, open), open ? { open } : undefined);
      }
      return rpcFailure(
        error,
        {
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
