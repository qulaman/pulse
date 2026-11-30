/**
 * The department tasks waiting for a head's decision (D-222, D-224): handed in for review or
 * refused, in a department the head runs — the one they lead or one under it. A task belongs to its
 * department, not to whoever issued it or does it: a person who moved on leaves the task behind, a
 * head who stepped down decides nothing of what he issued. The right to decide is `can_run_task()`
 * in SQL, the departments are `my_departments()`; this only counts.
 */
export const DECISION_STATUSES = ["pending_review", "declined"] as const;

/**
 * `my_departments()` as an `in` filter: ids only, each once. Empty — the head runs no department
 * and has nothing to decide: no query at all.
 */
export function decisionDepartments(rows: readonly unknown[] | null | undefined): string[] {
  return [...new Set((rows ?? []).filter((id): id is string => typeof id === "string" && id.length > 0))];
}
