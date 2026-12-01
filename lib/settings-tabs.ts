/** The four tabs of the desk's «Настройки»; `?tab=` carries one of these keys (D-85). The phone has one list (D-244). */
export const SETTINGS_TABS = ["company", "app", "team", "ai"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** An unknown or missing `?tab=` opens the first tile. */
export function parseSettingsTab(value: string | string[] | undefined): SettingsTab {
  const key = Array.isArray(value) ? value[0] : value;
  return SETTINGS_TABS.find((tab) => tab === key) ?? "company";
}
