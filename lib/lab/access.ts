import "server-only";

import { apiError } from "@/lib/api/respond";
import { AuthError, getSessionProfile, type SessionProfile } from "@/lib/auth";
import { loadBrand } from "@/lib/brand";
import { deskDevToolsOpen } from "@/lib/desk/routes";
import { canManageTeam, isTeamRole, tabBarRole, type TabBarRole } from "@/lib/routes";

/**
 * May this person into the lab: the director and the secretary (D-63) of a company with the
 * developers' tools (`settings.dev_tools`, closed to a client); the whole team while the company
 * tests the product — `settings.lab_for_all` (D-150). The kiosk never. The lab's benches and their
 * API (`labBenchOpen`) stay the director's and the secretary's either way.
 */
export async function labOpen(profile: SessionProfile): Promise<boolean> {
  const admin = canManageTeam(profile.role);
  if (!admin && !isTeamRole(profile.role)) return false;
  const brand = await loadBrand(profile.companyId);
  return brand.labForAll || (admin && brand.devTools);
}

/**
 * May this person use the lab's benches — and every `/api/lab*` behind them: the director or the
 * secretary, in a company whose lab is open (`labOpen`). The API asks exactly what the pages ask,
 * so a model switch or a paid run is never one call away from a client the lab is closed to. A
 * company row that could not be read is a closed lab.
 */
export async function labBenchOpen(profile: SessionProfile): Promise<boolean> {
  return canManageTeam(profile.role) && (await labOpen(profile));
}

/**
 * May this person run the parser on the lab's bench (`/api/lab/parser/try`, `/eval`) — a paid call
 * that writes no `ai_logs` row, so the company's daily cap does not see it: the bench must be open
 * and the developers' tools on (`dev_tools`). «Лаборатория для всех» alone opens the pages, not the
 * paid runs (D-255).
 */
export async function labRunsOpen(profile: SessionProfile): Promise<boolean> {
  if (!(await labBenchOpen(profile))) return false;
  return (await loadBrand(profile.companyId)).devTools;
}

/** The answer of an `/api/lab*` call while the lab is closed to the caller. */
export function labClosed(): Response {
  return apiError(403, "forbidden", "Нет доступа");
}

/**
 * The desk's «Лаборатория» and «Данные» for whoever is signed in. Nobody signed in: closed — the
 * desk's own layout sends them to the login. Read on the server, so the settings' navigation
 * draws its first frame right and a direct address never shows a screen it should not.
 */
export async function deskDevTools(): Promise<boolean> {
  try {
    const profile = await getSessionProfile();
    return deskDevToolsOpen(profile.role, (await loadBrand(profile.companyId)).devTools);
  } catch (error) {
    if (error instanceof AuthError) return false;
    throw error;
  }
}

/**
 * The tab bar a layout draws, decided on the server so the first paint already has every tab
 * (D-113 §7): the role's bar and, while the company tests, «Лаб» on the team's bar (D-150).
 * `lab` only adds a tab to the team's bar — the director's and the secretary's carry it anyway.
 * `reports` — «Отчёты» on the bar of whoever hands the daily report in, while the company has the
 * reports on (D-219); from the same cached company row.
 */
export async function tabScope(profile: SessionProfile): Promise<{ role: TabBarRole; lab: boolean; reports: boolean }> {
  const role = tabBarRole(profile.role);
  const reports = isTeamRole(profile.role) && (await loadBrand(profile.companyId)).reportsEnabled;
  return { role, lab: role === "employee" && (await labOpen(profile)), reports };
}
