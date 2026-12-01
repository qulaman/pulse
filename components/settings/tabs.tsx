import type { ReactNode } from "react";

import { AppsIcon, BuildingIcon, PeopleIcon, SparkIcon } from "@/components/settings/icons";
import type { SettingsTab } from "@/lib/settings-tabs";

/** The four tabs of the desk's «Настройки» (D-85): the phone shows the same rules as one list (D-244). */
export const SETTINGS_TAB_META: Record<SettingsTab, { title: string; short: string; about: string; icon: ReactNode }> = {
  company: { title: "Компания", short: "Компания", about: "название, логотип, часы", icon: <BuildingIcon /> },
  app: { title: "Программа", short: "Программа", about: "модули и секретарь", icon: <AppsIcon /> },
  team: { title: "Очки и отчёты", short: "Очки и отчёты", about: "очки, отчёт за день, утренняя сводка", icon: <PeopleIcon /> },
  ai: { title: "ИИ-модель", short: "ИИ", about: "речь, разбор, словарь", icon: <SparkIcon /> },
};

export function DirtyDot() {
  return <span aria-label="есть несохранённое" className="block h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--accent)" }} />;
}
