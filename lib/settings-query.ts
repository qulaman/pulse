import { useQuery } from "@tanstack/react-query";

import { useSessionMe } from "@/lib/people/me";
import type { CompanySettings, SettingsPatch } from "@/lib/settings";
import { plainCompanySettings } from "@/lib/settings-plain";
import { createBrowserSupabase } from "@/lib/supabase/client";

// No zod on this path (D-126): every phone screen reads the settings through here, so the row is
// read by the plain reader of settings-plain.ts and the types come from lib/settings.ts as types only.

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
 * them and answered 403 on every mount. Null — nothing is asked: not known yet who reads, or the wall
 * (`tv`), which may read neither — its row read gives no row, and «no row» made into the defaults
 * dressed the wall's face for a holiday the company had turned off; unknown, every reader keeps to
 * its own «off» (D-255).
 */
export function settingsSourceOf(role: string | null | undefined): "api" | "row" | null {
  if (!role || role === "tv") return null;
  return role === "director" || role === "secretary" ? "api" : "row";
}

/** The company's settings from its own row (RLS: the caller's company), the defaults applied as the route does. */
export async function fetchSettingsRow(): Promise<CompanySettings> {
  const { data, error } = await createBrowserSupabase().from("companies").select("settings").limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return plainCompanySettings((data as { settings?: unknown } | null)?.settings ?? {});
}

/** The key and the read of the settings for who reads (`settingsSourceOf`); null — not known yet who reads. */
export function settingsQueryOf(source: "api" | "row" | null): { queryKey: readonly string[]; queryFn: () => Promise<CompanySettings> } {
  return source === "row" ? { queryKey: settingsRowKey, queryFn: fetchSettingsRow } : { queryKey: settingsKey, queryFn: fetchSettings };
}

/**
 * One read of the company's settings for every screen on the phone (D-255): whatever a screen needs of
 * them — the points switch, the delivery window, the reaction prices, the season of the faces — it
 * takes from this one query with `select`, and a save on «Настройки» (`setQueryData(settingsKey)`)
 * reaches all of them at once. Pass `select` as a function defined once (module level): a new one
 * each render runs again each render.
 */
export function useSettingsOf<T>(select: (settings: CompanySettings) => T, options: { enabled?: boolean; staleTime?: number } = {}) {
  const source = settingsSourceOf(useSessionMe().data?.role);
  return useQuery({
    ...settingsQueryOf(source),
    enabled: (options.enabled ?? true) && source !== null,
    ...(options.staleTime !== undefined ? { staleTime: options.staleTime } : {}),
    select,
  });
}
