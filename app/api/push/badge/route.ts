import { userSupabase, withAuth } from "@/lib/api/handler";
import { apiOk } from "@/lib/api/respond";
import { awaitsDirector } from "@/lib/tasks/department";
import { DECISION_STATUSES, decisionDepartments } from "@/lib/tasks/head-decisions";
import { myMoveFilter } from "@/lib/tasks/my-move";

/**
 * The number on the app icon (D-114, Badging API — the iPhone home-screen app and desktop;
 * Android shows the notification dot itself). What waits for this person's hand: for the
 * director — work handed back (на приёмке, отказы); for everybody else — the orders waiting for
 * their move (new, sent back for rework, overdue), the same number as the «Дела» tab
 * (D-173); for a head of a department besides — the work of the departments they run, handed in
 * or refused, waiting for the head's decision (D-224). Counted under the caller's own RLS.
 */
export const GET = withAuth("any", async ({ req, profile }) => {
  const supabase = await userSupabase(req);
  const director = profile.role === "director";
  const query = supabase.from("tasks").select("id", { count: "exact", head: true });
  if (director) {
    // the director's own orders handed back, and a department's work nobody else can decide: no
    // head in its department nor above (D-224) — the screens count the same with `awaitsDirector`
    const [own, handed, departments] = await Promise.all([
      query.eq("author_id", profile.userId).in("status", [...DECISION_STATUSES]),
      supabase.from("tasks").select("department_id, assignee_id, status").not("department_id", "is", null).in("status", [...DECISION_STATUSES]),
      supabase.from("departments").select("id, head_id, parent_id"),
    ]);
    // a base without the structure yet, or a read that failed, leaves the director's own count
    if (handed.error || departments.error || !handed.data?.length) return apiOk({ count: own.count ?? 0 });
    const heads = departments.data.map((d) => d.head_id).filter((id): id is string => Boolean(id));
    const people = heads.length ? await supabase.from("profiles").select("id, is_active").in("id", heads) : { data: [] };
    const vacant = handed.data.filter((task) => awaitsDirector(task, departments.data, people.data ?? [])).length;
    return apiOk({ count: (own.count ?? 0) + vacant });
  }

  const own = query.eq("assignee_id", profile.userId).or(myMoveFilter(new Date()));
  if (profile.role !== "manager") {
    const { count } = await own;
    return apiOk({ count: count ?? 0 });
  }

  // a task belongs to its department: the head decides in the departments `my_departments()`
  // names — the rule `can_run_task()` uses — whoever issued the task or does it
  const [mine, runs] = await Promise.all([own, supabase.rpc("my_departments")]);
  // a base without the structure yet, or a read that failed, leaves the head's own count
  if (runs.error) return apiOk({ count: mine.count ?? 0 });
  const departments = decisionDepartments(runs.data);
  if (departments.length === 0) return apiOk({ count: mine.count ?? 0 });

  const { count: waiting } = await supabase
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .in("department_id", departments)
    // nobody accepts their own work: a head's own task waits for the head above (`can_run_task`)
    .neq("assignee_id", profile.userId)
    .in("status", [...DECISION_STATUSES]);
  return apiOk({ count: (mine.count ?? 0) + (waiting ?? 0) });
});
