import "server-only";

import type { DepartmentRef } from "@/lib/ai/departments";
import { countByAssignee, pickHintRoster } from "@/lib/ai/hint-roster";
import { buildVocabularyHints } from "@/lib/ai/stt";
import type { RosterUser } from "@/lib/matchName";
import { createServiceSupabase } from "@/lib/supabase/service";

/**
 * A person of the roster: the matcher's fields, the position, and whether they are at work today
 * (`availability`): an order to a department whose head is on vacation or sick leave goes to the head
 * above (D-236).
 */
export type RosterProfile = RosterUser & { position: string | null; availability: string | null };

const ROSTER_COLUMNS = "id, full_name, aliases, is_active, position, availability";

type RosterRow = { id: string; full_name: string; aliases: string[] | null; is_active: boolean; position: string | null; availability: string | null };

const toRoster = (rows: RosterRow[] | null): RosterProfile[] =>
  (rows ?? []).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    aliases: row.aliases ?? [],
    is_active: row.is_active,
    position: row.position,
    availability: row.availability,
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

// PostgREST «no such table» and Postgres «undefined_table»: the structure is not built in this database yet
const NO_TABLE = new Set(["PGRST205", "42P01"]);

/**
 * The departments the director's phrase may be addressed to (D-225): every department of the
 * company, read under the service role and filtered by the caller's company (principle 6). Voice
 * and the parser are the director's alone (D-227).
 * A failed read is «no departments»: the parse goes on exactly as it did without them, a voice
 * order must not fail for a list it can live without.
 */
export async function loadSpeakerDepartments(companyId: string): Promise<DepartmentRef[]> {
  try {
    const supabase = createServiceSupabase();
    const { data, error } = await supabase
      .from("departments")
      .select("id, name, head_id, parent_id")
      .eq("company_id", companyId)
      .order("name");
    if (error) {
      if (!NO_TABLE.has(error.code)) console.warn("departments read failed:", error.message);
      return [];
    }
    return data ?? [];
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
    // the API hands back a thousand rows at most: the newest thousand, not whichever came first
    .order("created_at", { ascending: false })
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
