import { z } from "zod";

import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiError, apiOk, NO_ACCESS, rpcFailure, rpcResult } from "@/lib/api/respond";
import { departmentBranch, headedBy, openTasksRefusal, type DepartmentOpen } from "@/lib/people/org";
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
 * May this caller ask about this department: one of the caller's company; a head — only a group of
 * his own tree (D-229), the departments he may delete. Read under the service role, filtered by the
 * company (principle 6).
 */
async function mayAsk(departmentId: string, companyId: string, userId: string, role: string): Promise<boolean> {
  const { data, error } = await createServiceSupabase().from("departments").select("*").eq("company_id", companyId);
  if (error) throw new Error(`departments read failed: ${error.message}`);
  const departments = data ?? [];
  if (!departments.some((d) => d.id === departmentId)) return false;
  if (role !== "manager") return true;
  const own = headedBy(userId, departments);
  return Boolean(own) && own?.id !== departmentId && departmentBranch(own!.id, departments).has(departmentId);
}

/**
 * What keeps a department from going, asked when «Удалить отдел» opens (live finding 8): the same
 * counts and words as the refusal, before the press — numbers only, by the caller's company and
 * reach. `open: null` — the count did not come; the delete still asks the database itself.
 */
export const GET = withAuth(
  ["director", "secretary", "manager"],
  async ({ params, profile }) => {
    if (!(await mayAsk(params.id, profile.companyId, profile.userId, profile.role))) return apiError(404, "department_not_found", "Отдел не найден");
    const open = await openTasksOf(params.id, profile.companyId);
    return apiOk({ open, words: open && open.total > 0 ? openTasksRefusal(profile.role, open) : null });
  },
  undefined,
  { id: { code: "department_not_found", message: "Отдел не найден" } },
);

/**
 * A department deleted (D-221): the departments under it go to its parent, and its people with
 * them when it has one (a group: one step up, whoever deletes it); a top department's people stay
 * without one — they answer to the director (live finding 19). Refused while a task of the
 * department is still open: that work has a head to answer to; the refusal says how many and, by
 * the caller's role, what to do. A head of a department deletes a group under their own (D-229) —
 * never their own department; the SQL decides.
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
