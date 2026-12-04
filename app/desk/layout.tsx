import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { DeskShell } from "@/components/desk/DeskShell";
import { AuthError, getSessionProfile, homeForRole } from "@/lib/auth";
import { loadBrand } from "@/lib/brand";
import { NAV_COOKIE, navFoldedFromCookie } from "@/lib/desk/frame";
import { isDeskRole } from "@/lib/desk/routes";

import "./journal.css";
// «Графит» (D-171) over the journal: after it, so a tie of specificity is its
import "./graphite.css";
// a person's dashboard in «Команда» (D-172)
import "./person-stats.css";
// «Команда» as a grid with a card under the row (D-172)
import "./team.css";
// «Команда → Структура»: departments as a tree (D-221)
import "./structure.css";
// the desk polish wave (D-174): one file a screen group, each owned by one hand
import "./tasks.css";
import "./errands.css";
// «Секретарь» (D-197), its requests as a station and a remote (D-175): the director, the secretary, the alarm
import "./errands-pult.css";
import "./errands-stoika.css";
import "./errands-alarm.css";
// «Секретарь»: its «Кнопки» and «Настройки» tabs (D-197)
import "./errands-settings.css";
import "./planning.css";
// «Заметки» and «Доски» apart (D-177): one file a section, after planning.css so they win a tie
import "./notes.css";
import "./boards.css";
// «Календарь» (D-180): the week grid, the side (day and meeting), the month and «Окна директора»
import "./cal-grid.css";
import "./cal-side.css";
import "./cal-month.css";
import "./reports.css";
// «Отчёты» (D-183): «Сводка», «Табель», «Дневник» — one file each, after reports.css so they win a tie
import "./reports-day.css";
import "./reports-tabel.css";
import "./reports-diary.css";
import "./settings.css";
// «Сегодня», the right side (D-196): the day around the director; the keypad, «Эфир» and the day's feed own a file each
import "./today.css";
import "./today-band.css";
import "./today-line.css";
import "./today-work.css";
import "./today-figures.css";
import "./today-pult.css";
import "./today-ether.css";
import "./today-feed.css";
import "./today-people.css";
// the window in the middle of the page (D-252): every card a click opens
import "./popup.css";
// the transitions of the screen and of «Команда» (D-184): last, they style only ::view-transition-*
import "./transitions.css";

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
    <DeskShell me={profile} role={profile.role} brand={{ name, logoUrl, pointsEnabled }} navFolded={navFolded}>
      {children}
    </DeskShell>
  );
}
