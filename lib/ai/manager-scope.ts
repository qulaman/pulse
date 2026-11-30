/**
 * What a head of a department may give by voice or one line (D-222): tasks for the people of the
 * branch — no announcements, meetings, repeats, points, notes or reminders, those stay the
 * director's. The parse is the director's own; this trims its answer, and
 * `confirm_voice_batch` refuses anything else with `forbidden_kind`, so a stale card cannot slip by.
 */
export const MANAGER_KINDS: ReadonlySet<string> = new Set(["task", "delegation"]);

/** The words a head reads when the phrase held something that is not a task. */
export const MANAGER_TASKS_ONLY = "Руководитель выдаёт задачи своим людям";

export type Scoped<T> = { entities: T[]; dropped: number };

/** The entities this speaker may confirm, and how many were left out. The director keeps all. */
export function scopeForSpeaker<T extends { kind: string }>(role: string, entities: readonly T[]): Scoped<T> {
  if (role !== "manager") return { entities: [...entities], dropped: 0 };
  const kept = entities.filter((entity) => MANAGER_KINDS.has(entity.kind));
  return { entities: kept, dropped: entities.length - kept.length };
}
