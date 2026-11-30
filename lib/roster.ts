import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { departmentsForSpeaker, type DepartmentRef } from "@/lib/ai/departments";
import { countByAssignee, pickHintRoster } from "@/lib/ai/hint-roster";
import { buildVocabularyHints } from "@/lib/ai/stt";
import type { SessionProfile } from "@/lib/auth";
import type { RosterUser } from "@/lib/matchName";
import { createServiceSupabase } from "@/lib/supabase/service";
import type { Database } from "@/lib/supabase/types";

export type RosterProfile = RosterUser & { position: string | null };

const ROSTER_COLUMNS = "id, full_name, aliases, is_active, position";

type RosterRow = { id: string; full_name: string; aliases: string[] | null; is_active: boolean; position: string | null };

const toRoster = (rows: RosterRow[] | null): RosterProfile[] =>
  (rows ?? []).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    aliases: row.aliases ?? [],
    is_active: row.is_active,
    position: row.position,
  }));

/**
 * Roster of the company: the matcher's candidate list and the STT prompt in one read.
 * Service client — a director's own RLS would do, but the pipeline also runs for
 * employee voice messages, whose RLS shows them nobody else.
 * Stable order by id keeps prompt caching honest (docs/AI.md §9).
 * The TV kiosk is a login, not a person: it can neither be assigned a task nor be
 * heard in speech, and «TV Kiosk» in the STT prompt is one more line to echo (D-53).
 */
export async function loadRoster(companyId: string): Promise<RosterProfile[]> {
  const supabase = createServiceSupabase();
  const { data, error } = await supabase
    .from("profiles")
    .select(ROSTER_COLUMNS)
    .eq("company_id", companyId)
    .eq("is_active", true)
    .neq("role", "tv")
    .order("id");

  if (error) throw new Error(`roster read failed: ${error.message}`);

  return toRoster(data);
}

/**
 * Whom a head of a department may give a task to (D-222): the people of the branch — the
 * department they run and every department under it, the head excluded. Who that is, the database
 * says: `subordinates()` under the head's own token, the very rule the task insert checks — never a
 * list the phone sent. The rows are then read like the company roster: working people only.
 */
export async function loadBranchRoster(
  caller: SupabaseClient<Database>,
  companyId: string,
  headId: string,
): Promise<RosterProfile[]> {
  const { data: ids, error: branchError } = await caller.rpc("subordinates", { mgr: headId });
  if (branchError) throw new Error(`branch read failed: ${branchError.message}`);
  const branch = (ids ?? []).filter((id): id is string => typeof id === "string");
  if (branch.length === 0) return [];

  const supabase = createServiceSupabase();
  const { data, error } = await supabase
    .from("profiles")
    .select(ROSTER_COLUMNS)
    .eq("company_id", companyId)
    .eq("is_active", true)
    .neq("role", "tv")
    .in("id", branch)
    .order("id");

  if (error) throw new Error(`branch roster read failed: ${error.message}`);
  return toRoster(data);
}

/**
 * The names a speaker's phrase is heard and matched against (D-222): the director's — the whole
 * company; a head's — the branch, so neither the recogniser's hints nor the matcher can put
 * somebody outside it on a card.
 */
export async function loadSpeakerRoster(
  profile: Pick<SessionProfile, "role" | "companyId" | "userId">,
  caller: () => Promise<SupabaseClient<Database>>,
): Promise<RosterProfile[]> {
  if (profile.role !== "manager") return loadRoster(profile.companyId);
  return loadBranchRoster(await caller(), profile.companyId, profile.userId);
}

// PostgREST «no such table» and Postgres «undefined_table»: the structure is not built in this database yet
const NO_TABLE = new Set(["PGRST205", "42P01"]);

/**
 * The departments a speaker's phrase may be addressed to (D-225): the company's, read under the
 * service role and filtered by the caller's company (principle 6), then narrowed to the speaker —
 * every department for the director, the ones under their own for a head (`departmentsForSpeaker`).
 * A failed read is «no departments»: the parse goes on exactly as it did without them, a voice
 * order must not fail for a list it can live without.
 */
export async function loadSpeakerDepartments(profile: Pick<SessionProfile, "role" | "companyId" | "userId">): Promise<DepartmentRef[]> {
  try {
    const supabase = createServiceSupabase();
    const { data, error } = await supabase
      .from("departments")
      .select("id, name, head_id, parent_id")
      .eq("company_id", profile.companyId)
      .order("name");
    if (error) {
      if (!NO_TABLE.has(error.code)) console.warn("departments read failed:", error.message);
      return [];
    }
    return departmentsForSpeaker(data ?? [], profile);
  } catch (error) {
    console.warn("departments read failed:", (error as Error).message);
    return [];
  }
}

export type CompanySettings = Record<string, unknown> | null;

/** Everything client-specific lives here, never in code (V-02, docs/BACKEND.md §0.5). */
/**
 * Whether anybody answers errands (D-79 §4): the «кофе» matcher and the «Секретарь» ball
 * are on exactly when the company has an active secretary.
 */
export async function hasActiveSecretary(companyId: string): Promise<boolean> {
  const supabase = createServiceSupabase();
  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("company_id", companyId)
    .eq("role", "secretary")
    .eq("is_active", true)
    .limit(1);

  if (error) throw new Error(`secretary lookup failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

export async function loadCompanySettings(companyId: string): Promise<CompanySettings> {
  const supabase = createServiceSupabase();
  const { data, error } = await supabase
    .from("companies")
    .select("settings")
    .eq("id", companyId)
    .maybeSingle();

  if (error) throw new Error(`company settings read failed: ${error.message}`);
  const settings = data?.settings;
  return settings && typeof settings === "object" && !Array.isArray(settings)
    ? (settings as CompanySettings)
    : null;
}

/**
 * Tasks per assignee over the last `days` — the order of preference for the STT prompt
 * when the roster is larger than the prompt can safely carry (D-55).
 */
export async function loadAssigneeCounts(companyId: string, days = 90): Promise<Map<string, number>> {
  const supabase = createServiceSupabase();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("tasks")
    .select("assignee_id")
    .eq("company_id", companyId)
    .gte("created_at", since)
    .limit(5000);
  if (error) throw new Error(`assignee counts read failed: ${error.message}`);
  return countByAssignee(data ?? []);
}

/**
 * company.settings.vocabulary — counterparties and site names (docs/AI.md §1).
 * A roster over HINT_MAX_PEOPLE is trimmed to the most-addressed people (`counts`).
 */
export function vocabularyHintsFor(
  roster: RosterProfile[],
  settings?: { vocabulary?: string[] } | null,
  counts: ReadonlyMap<string, number> = new Map(),
): string[] {
  return buildVocabularyHints({
    users: pickHintRoster(roster, counts).map((u) => ({ full_name: u.full_name, aliases: u.aliases })),
    counterparties: settings?.vocabulary ?? [],
  });
}
