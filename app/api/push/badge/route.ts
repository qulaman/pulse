import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiOk } from "@/lib/api/respond";
import { awaitsDirector } from "@/lib/tasks/department";
import { DECISION_STATUSES, decisionDepartments, headAskCount, readHeadAsks, readHeadTree } from "@/lib/tasks/head-decisions";
import { myMoveFilter } from "@/lib/tasks/my-move";

/**
 * The number on the app icon (D-114, Badging API — the iPhone home-screen app and desktop;
 * Android shows the notification dot itself). What waits for this person's hand: for the
 * director — work handed back (на приёмке, отказы) in his lane, the lane his lists and Пульс hold
 * (every task with no department, whoever gave it, D-224); for everybody else — the orders waiting
 * for their move (new, sent back for rework, overdue), the same number as the «Дела» tab (D-173);
 * for a head of a department besides — the department's work waiting for the head where the head is
 * the nearest head at work — a head away is stood in for by the head above (D-236): handed in,
 * refused, a question, a request for time (D-224, `waitsForHead`).
 * Counted under the caller's own RLS.
 */
export const GET = withAuth("any", async ({ req, profile }) => {
  const supabase = await userSupabase(req);
  const director = profile.role === "director";
  const query = supabase.from("tasks").select("id", { count: "exact", head: true });
  if (director) {
    // the director's lane handed back, and a department's work nobody else can decide: no head at work
    // in its department nor above (D-224, D-236) — the screens count the same with `awaitsDirector`
    const [own, handed, departments] = await Promise.all([
      query.is("department_id", null).in("status", [...DECISION_STATUSES]),
      supabase.from("tasks").select("department_id, assignee_id, status").not("department_id", "is", null).in("status", [...DECISION_STATUSES]),
      supabase.from("departments").select("id, head_id, parent_id"),
    ]);
    // a base without the structure yet, or a read that failed, leaves the director's own count
    if (handed.error || departments.error || !handed.data?.length) return apiOk({ count: own.count ?? 0 });
    const heads = departments.data.map((d) => d.head_id).filter((id): id is string => Boolean(id));
    const people = heads.length ? await supabase.from("profiles").select("id, is_active, availability").in("id", heads) : { data: [] };
    const vacant = handed.data.filter((task) => awaitsDirector(task, departments.data, people.data ?? [])).length;
    return apiOk({ count: (own.count ?? 0) + vacant });
  }

  const own = query.eq("assignee_id", profile.userId).or(myMoveFilter(new Date()));
  if (profile.role !== "manager") {
    const { count } = await own;
    return apiOk({ count: count ?? 0 });
  }

  // a task belongs to its department: the head runs the departments `my_departments()` names — the
  // rule `can_run_task()` uses — and of those is called by what he is the nearest head of
  const [mine, runs, tree] = await Promise.all([own, supabase.rpc("my_departments"), readHeadTree(supabase)]);
  // a base without the structure yet, or a read that failed, leaves the head's own count
  if (runs.error) return apiOk({ count: mine.count ?? 0 });
  const departments = decisionDepartments(runs.data);
  if (departments.length === 0) return apiOk({ count: mine.count ?? 0 });

  const asks = await readHeadAsks(supabase, profile.userId, departments).catch(() => null);
  if (!asks) return apiOk({ count: mine.count ?? 0 });
  return apiOk({ count: (mine.count ?? 0) + headAskCount(asks, profile.userId, departments, tree) });
});
