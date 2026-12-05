import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { DeskShell } from "@/components/desk/DeskShell";
import { AuthError, getSessionProfile, homeForRole } from "@/lib/auth";
import { loadBrand } from "@/lib/brand";
import { NAV_COOKIE, navFoldedFromCookie } from "@/lib/desk/frame";
import { isDeskRole } from "@/lib/desk/routes";

// The sheets every desk screen needs: what the shell, the order line, the windows and several
// sections draw. A sheet only one section (or two) draws is imported by that section's own layout
// (`app/desk/<section>/layout.tsx`), so a screen does not carry every other screen's CSS. A
// section's sheets load after these and win a tie with them: a sheet goes into a section only when
// nothing it styles is drawn outside that section and it does not restyle what a sheet here does.
import "./journal.css";
// «Графит» (D-171) over the journal: after it, so a tie of specificity is its
import "./graphite.css";
// «Команда» as a grid with a card under the row (D-172); its face is the desk's everywhere
import "./team.css";
// the desk polish wave (D-174): one file a screen group, each owned by one hand; the task window
// and the order's editor (DeskConfirm) open over any screen
import "./tasks.css";
// «Секретарь» (D-175, D-197): the station's door pill and calls stand in the top bar, the alarm over any screen
import "./errands-stoika.css";
import "./errands-alarm.css";
// the profile, a person's page, the section tabs and the login code: several sections draw them
import "./reports.css";
// the settings, with «Рейтинг», «Магазин» and the award dialog (points.css) that several sections open
import "./settings.css";
// the window in the middle of the page (D-252): every card a click opens
import "./popup.css";
// the transitions of the screen and of «Команда» (D-184): they style only ::view-transition-*
import "./transitions.css";

/**
 * The parts of the screen that move on their own are cut by the screen's box while the screen moves
 * (D-184, transitions.css: `view-transition-group: desk-screen` inside `#desk-main`). The browser
 * draws this pseudo-element; the build's CSS compiler does not know it yet and warned on every build,
 * so the one rule goes in a `<style>` of its own — React hoists it and keeps one copy by `href`.
 */
const SCREEN_CLIP = "::view-transition-group-children(desk-screen) { overflow: clip; }";

export const metadata: Metadata = { title: "Pulse" };

/**
 * The desk (D-153): the director's, the secretary's and a head's (D-229) working surface on a
 * computer, a shell of its own like the wall's (`app/tv/layout.tsx`). Everyone else goes home; the
 * screens below are client pages over the same hooks as the phone, and every section the role may
 * not have turns it home on the server (`guardDesk` in the section's layout).
 */
export default async function DeskLayout({ children }: { children: React.ReactNode }) {
  let profile;
  try {
    profile = await getSessionProfile();
  } catch (error) {
    if (error instanceof AuthError) redirect("/login");
    throw error;
  }
  if (!isDeskRole(profile.role)) redirect(homeForRole(profile.role));
  // the client's logo and the points switch, from the company row the root layout has read (D-126)
  const { name, logoUrl, pointsEnabled } = await loadBrand(profile.companyId);
  // the navigation as this browser left it — folded to icons or wide (D-154 wave 3)
  const navFolded = navFoldedFromCookie((await cookies()).get(NAV_COOKIE)?.value);

  return (
    <>
      <style href="desk-screen-clip" precedence="default">
        {SCREEN_CLIP}
      </style>
      <DeskShell me={profile} role={profile.role} brand={{ name, logoUrl, pointsEnabled }} navFolded={navFolded}>
        {children}
      </DeskShell>
    </>
  );
}
