import { parseCompanySettings, type CompanySettings, type SettingsPatch } from "@/lib/settings";
import { createBrowserSupabase } from "@/lib/supabase/client";

/** One cache entry for the company settings: the settings tabs and the dictionary share it. */
export const settingsKey = ["settings"] as const;

/** The same settings read from the company's own row (`settingsSourceOf` → "row"), under their own key. */
export const settingsRowKey = [...settingsKey, "row"] as const;

export async function fetchSettings(): Promise<CompanySettings> {
  const res = await fetch("/api/settings", { credentials: "include" });
  if (!res.ok) throw new Error("settings failed");
  return ((await res.json()) as { settings: CompanySettings }).settings;
}

/** Any subset of the sections in one PATCH (the settings' draft, «Лаборатория для всех»): the settings as saved. */
export async function patchSettings(patch: SettingsPatch): Promise<CompanySettings> {
  const res = await fetch("/api/settings", {
    method: "PATCH",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error("save failed");
  return ((await res.json()) as { settings: CompanySettings }).settings;
}

/**
 * Where a screen reads the company's settings, by who reads (live pass 2026-12-01): the director and
 * the secretary — `/api/settings`, the route of «Настройки» (a save there is seen at once); anybody
 * else — the company's row under RLS, as the report screens already read it: the route is closed to
 * them and answered 403 on every mount. Null — not known yet who reads: nothing is asked.
 */
export function settingsSourceOf(role: string | null | undefined): "api" | "row" | null {
  if (!role) return null;
  return role === "director" || role === "secretary" ? "api" : "row";
}

/** The company's settings from its own row (RLS: the caller's company), the defaults applied as the route does. */
export async function fetchSettingsRow(): Promise<CompanySettings> {
  const { data, error } = await createBrowserSupabase().from("companies").select("settings").limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return parseCompanySettings((data as { settings?: unknown } | null)?.settings ?? {});
}
