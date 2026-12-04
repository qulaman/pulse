import { z } from "zod";

import { withAuth } from "@/lib/api/handler";
import { apiError, apiOk } from "@/lib/api/respond";
import { canChangeAccess } from "@/lib/people/access";
import { AVATAR_BUCKET, avatarPathOf, loadOtherCardPhotos, removableAvatarPath } from "@/lib/people/avatar";
import { OPEN, openWork, type OpenTask } from "@/lib/people/handover";
import { AUTO_ROWS, HISTORY_SOURCES, STILL_REFERENCED, deleteRefusal, historyLines, sourceKey, type HistorySource } from "@/lib/people/history";
import { departmentBranch, headedBy, type Department } from "@/lib/people/org";
import type { Role } from "@/lib/routes";
import { createServiceSupabase } from "@/lib/supabase/service";
import { headOverTask } from "@/lib/tasks/department";
import { DECISION_STATUSES } from "@/lib/tasks/head-decisions";
import { LIVE_SUBTASK } from "@/lib/tasks/lifecycle";

type Service = ReturnType<typeof createServiceSupabase>;

/** Tables asked at once by the card's quick question. */
const PROBE = 8;
type Target = { id: string; role: Role; avatar_url: string | null };

/** The person, inside the caller's company only: somebody of another company simply is not there. */
async function findTarget(service: Service, rawId: string, companyId: string): Promise<Target | null> {
  const id = z.guid().safeParse(rawId); // guid: seed ids are not RFC-4122
  if (!id.success) return null;
  const { data, error } = await service
    .from("profiles")
    .select("id, role, avatar_url")
    .eq("id", id.data)
    .eq("company_id", companyId)
    .maybeSingle();
  if (error) throw new Error(`profile read failed: ${error.message}`);
  return data;
}

/** Rows of one foreign key to the person. The table and the column come from the list a test holds against the migrations. */
async function countSource(service: Service, source: HistorySource, personId: string): Promise<number> {
  const base = service.from(source.table as "tasks").select(source.column, { count: "exact", head: true }).eq(source.column as "id", personId);
  const scoped = source.only ? base.eq(source.only.column as "id", source.only.value) : base;
  const { count, error } = await (source.notSelf ? scoped.neq(source.notSelf as "id", personId) : scoped);
  if (error) throw new Error(`history count failed: ${sourceKey(source)}: ${error.message}`);
  return count ?? 0;
}

/**
 * Rows per foreign key to the person (lib/people/history.ts). By the person's id alone, after the
 * company check: a stray row of another company would still be taken by the cascade, so it has
 * to stop the delete, not hide behind a filter. Only counts leave this function.
 */
async function countHistory(service: Service, personId: string): Promise<Record<string, number>> {
  const counted = await Promise.all(HISTORY_SOURCES.map(async (source) => [sourceKey(source), await countSource(service, source, personId)] as const));
  return Object.fromEntries(counted);
}

/** The same question answered yes or no, the likeliest tables first: a card that worked stops after the first few. */
async function hasHistory(service: Service, personId: string): Promise<boolean> {
  for (let at = 0; at < HISTORY_SOURCES.length; at += PROBE) {
    const counts = await Promise.all(HISTORY_SOURCES.slice(at, at + PROBE).map((source) => countSource(service, source, personId)));
    if (counts.some((count) => count > 0)) return true;
  }
  return false;
}

type OpenRead = {
  id: string;
  title: string;
  status: OpenTask["status"];
  deadline: string | null;
  department_id: string | null;
  delegated_from: string | null;
  author: { full_name: string } | null;
};

/** Who does each of these tasks in a live subtask (D-223): the newest subtask per task, by name. */
async function doersOf(service: Service, companyId: string, taskIds: readonly string[]): Promise<Map<string, string>> {
  const doers = new Map<string, string>();
  if (taskIds.length === 0) return doers;
  const { data, error } = await service
    .from("tasks")
    .select("delegated_from, created_at, assignee:profiles!tasks_assignee_id_fkey(full_name)")
    .eq("company_id", companyId)
    .in("delegated_from", [...taskIds])
    .in("status", [...LIVE_SUBTASK])
    .order("created_at", { ascending: true });
  if (error) throw new Error(`subtasks read failed: ${error.message}`);
  for (const row of (data ?? []) as unknown as { delegated_from: string | null; assignee: { full_name: string } | null }[]) {
    if (row.delegated_from) doers.set(row.delegated_from, row.assignee?.full_name ?? "—");
  }
  return doers;
}

/**
 * The department's work handed in or refused that waits for this person as its nearest head (A-6,
 * the twin of `task_owner()`): what leaves with the head and waits for whoever comes after.
 */
async function decisionsOf(service: Service, companyId: string, personId: string, departments: readonly Department[]): Promise<number> {
  const led = headedBy(personId, departments);
  if (!led) return 0;
  const tree = [...departmentBranch(led.id, departments)];
  const { data, error } = await service
    .from("tasks")
    .select("department_id, assignee_id, status")
    .eq("company_id", companyId)
    .in("department_id", tree)
    .in("status", [...DECISION_STATUSES]);
  if (error) throw new Error(`decisions read failed: ${error.message}`);
  if (!data?.length) return 0;
  // who has left and who is away (D-236): a head on vacation or sick leave is stood in for, as `task_owner()` does
  const heads = [...new Set(departments.map((department) => department.head_id).filter((id): id is string => Boolean(id)))];
  const people = await service.from("profiles").select("id, is_active, availability").eq("company_id", companyId).in("id", heads);
  if (people.error) throw new Error(`heads read failed: ${people.error.message}`);
  return data.filter((task) => headOverTask(task, departments, people.data ?? []) === personId).length;
}

/** The tasks the person gave for later (R7): leaving the team takes them away before they reach anybody. */
async function morningOf(service: Service, companyId: string, personId: string): Promise<number> {
  const { count, error } = await service
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .eq("author_id", personId)
    .eq("status", "scheduled");
  if (error) throw new Error(`scheduled read failed: ${error.message}`);
  return count ?? 0;
}

/**
 * What stands behind a card (the owner, 2026-11-04): may it be deleted, and the person's open
 * work. Tasks are read here because neither viewer sees them all under RLS: a secretary sees none
 * (she gets the numbers, D-104), a director does not see scheduled tasks of other authors. Task
 * titles go to the director only — each with whose it is (a department's: the department and who
 * gave it) and, when a subtask does it, by whom (A-1). Beside them (A-6): how much of the
 * department's work waits for this person's decision, and how many tasks they gave for the
 * morning. `?history=1` — the «Удалить» dialog (D-160): the history itself by kind, «задачи — 12,
 * очки — 3», so the dialog says why a card is not erased; without it the quick yes-or-no, which
 * stops after the first tables that answer. Every read is by the caller's company.
 */
export const GET = withAuth(["director", "secretary"], async ({ req, profile, params }) => {
  const service = createServiceSupabase();
  const target = await findTarget(service, params.id, profile.companyId);
  if (!target) return apiError(404, "not_found", "Сотрудник не найден");
  const editor = { id: profile.userId, role: profile.role };
  if (!canChangeAccess(editor, target)) return apiError(403, "forbidden", "Эту карточку менять нельзя");
  const full = new URL(req.url).searchParams.get("history") === "1";

  const [lines, open, structure, morning] = await Promise.all([
    full ? countHistory(service, target.id).then(historyLines) : hasHistory(service, target.id).then((worked) => (worked ? null : [])),
    service
      .from("tasks")
      .select("id, title, status, deadline, department_id, delegated_from, author:profiles!tasks_author_id_fkey(full_name)")
      .eq("company_id", profile.companyId)
      .eq("assignee_id", target.id)
      .in("status", [...OPEN])
      .order("deadline", { ascending: true, nullsFirst: false }),
    service.from("departments").select("*").eq("company_id", profile.companyId),
    morningOf(service, profile.companyId, target.id),
  ]);
  if (open.error) throw new Error(`open tasks read failed: ${open.error.message}`);
  if (structure.error) throw new Error(`departments read failed: ${structure.error.message}`);
  const rows = (open.data ?? []) as unknown as OpenRead[];
  const departments = structure.data ?? [];
  const [doers, decisions] = await Promise.all([
    doersOf(
      service,
      profile.companyId,
      rows.map((task) => task.id),
    ),
    decisionsOf(service, profile.companyId, target.id, departments),
  ]);
  const tasks: OpenTask[] = rows.map((task) => ({
    id: task.id,
    title: task.title,
    status: task.status,
    deadline: task.deadline,
    department_id: task.department_id,
    delegated_from: task.delegated_from,
    author_name: task.author?.full_name ?? null,
    doer: doers.get(task.id) ?? null,
  }));

  return apiOk({
    deletable: lines !== null && lines.length === 0 && deleteRefusal(editor, target, []) === null,
    // null — not counted (the quick question); [] — nothing stands behind the card
    history: full ? lines : null,
    open: openWork(tasks, profile.role === "director", { decisions, morning }),
  });
});

/**
 * Deletes a card that has no history (the owner, 2026-11-04, narrowing D-104 §7): a duplicate or
 * a typo. Everything else is a firing. The login goes, the profile and its housekeeping cascade
 * after it; a foreign key that still holds stops the whole delete, the answer is 409. A card that
 * is already gone — a second press, or an id this company never had — is a success with nothing
 * done: the same answer in both cases says nothing about other companies.
 */
export const DELETE = withAuth(["director", "secretary"], async ({ profile, params }) => {
  const service = createServiceSupabase();
  const target = await findTarget(service, params.id, profile.companyId);
  if (!target) return apiOk({ deleted: true });
  const editor = { id: profile.userId, role: profile.role };

  const barred = deleteRefusal(editor, target, null);
  if (barred) return apiError(barred.status, barred.code, barred.message);
  const refused = deleteRefusal(editor, target, historyLines(await countHistory(service, target.id)));
  if (refused) return apiError(refused.status, refused.code, refused.message);

  // what the tick wrote about a card nobody used: the key does not cascade, it would stop the delete
  const auto = await service
    .from(AUTO_ROWS.table)
    .delete()
    .eq(AUTO_ROWS.column, target.id)
    .eq("status", AUTO_ROWS.status)
    .eq("company_id", profile.companyId);
  if (auto.error) throw new Error(`auto rows delete failed: ${auto.error.message}`);

  const removed = await service.auth.admin.deleteUser(target.id);
  if (removed.error) {
    const message = removed.error.message ?? "";
    if (removed.error.status === 404 || /not found/i.test(message)) return apiOk({ deleted: true });
    if (/database error|foreign key|violates/i.test(message)) {
      console.error("deleteUser stopped by a row:", target.id, message);
      return apiError(STILL_REFERENCED.status, STILL_REFERENCED.code, STILL_REFERENCED.message);
    }
    console.error("deleteUser failed:", message);
    return apiError(502, "auth_failed", "Не получилось удалить карточку, попробуйте ещё раз");
  }

  // the photo goes with the card — only the card's own file (`removableAvatarPath`): a card pointed at
  // a colleague's photo never takes it away. A file left behind harms nobody, so it does not fail the answer
  const candidate = avatarPathOf(target.avatar_url, profile.companyId);
  if (candidate) {
    const others = await loadOtherCardPhotos(service, profile.companyId, target.id);
    const bucket = service.storage.from(AVATAR_BUCKET);
    const photo = others
      ? removableAvatarPath(target.avatar_url, profile.companyId, (p) => bucket.getPublicUrl(p).data.publicUrl, others)
      : null;
    if (photo) {
      const { error } = await bucket.remove([photo]);
      if (error) console.error("avatar remove failed:", error.message);
    }
  }
  return apiOk({ deleted: true });
});
