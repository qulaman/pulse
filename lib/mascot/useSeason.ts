"use client";

import { useMemo } from "react";

import { seasonOf, type MascotSeason } from "@/lib/mascot/season";
import type { CompanySettings } from "@/lib/settings";
import { useSettingsOf } from "@/lib/settings-query";

const seasonsOn = (settings: CompanySettings) => settings.mascot_seasons !== false;

/**
 * What the home faces wear today (D-119): the holiday of the company's calendar, unless the
 * company has turned the dressing off — a slice of the one settings read (D-255), so a save of the
 * switch reaches the faces at once. The day is taken once a mount: a holiday does not start by the
 * minute. Nobody signed in (a sandbox, a signed-out page) — nothing to wear.
 */
export function useMascotSeason(): MascotSeason | null {
  const on = useSettingsOf(seasonsOn, { staleTime: 60 * 60_000 }).data;
  return useMemo(() => (on ? seasonOf(new Date()) : null), [on]);
}
