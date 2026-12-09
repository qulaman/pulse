import { HomeSandbox } from "./HomeSandbox";
import { dueParam, HOME_CASES, type HomeCase } from "./fixtures";
import { KitSheet } from "./KitSheet";

/**
 * /dev/home — the home dashboard of the team (D-264) without a sign-in, on made-up days.
 *   ?case=empty|new|work|soon|overdue|rework|review|mix|loading|offline|failed — the employee's screen in
 *     that state (`mix` by default); `&role=manager` shows the same blocks as a head holds them;
 *   &push=on — the phone gets pushes (without it — the phone of the first day: none reach it);
 *   &bare — without the strip of cases and events (a screenshot); &skeleton — the route's skeleton alone;
 *   &look=calm — the calm look (`kit/look`); both looks side by side — /dev/home-looks;
 *   &due=90s | 50m | 2h — the leading order's deadline is that far from now: the last hour of a deadline
 *     (the bar going from amber to red, its pulse) and the turn to «Просрочено» without the wait;
 *   ?view=kit — the kit: every shared primitive of the dashboard on one sheet.
 * Nothing is read from the database or written to it: the sandbox answers the screen's own network
 * calls in the browser (`shim.ts`). Dev only.
 */
export default async function HomeSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  if (params.view === "kit") return <KitSheet />;
  const which = (HOME_CASES as readonly string[]).includes(params.case ?? "") ? (params.case as HomeCase) : "mix";
  return <HomeSandbox which={which} bare={params.bare !== undefined} role={params.role === "manager" ? "manager" : "employee"} skeleton={params.skeleton !== undefined} push={params.push === "on"} look={params.look === "calm" ? "calm" : params.look === "glow" ? "glow" : undefined} due={dueParam(params.due)} />;
}
