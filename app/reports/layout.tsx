import { redirect } from "next/navigation";

import { DirectorShell } from "@/components/DirectorShell";
import { RoleScope } from "@/components/RoleScope";
import { TabBar } from "@/components/TabBar";
import { homeForRole } from "@/lib/auth";
import { profileOrLogin } from "@/lib/auth-layout";
import { readsTeamReports } from "@/lib/daily-report/hand";
import { tabScope } from "@/lib/lab/access";

/**
 * «Отчёты» (D-152, D-198): the director's screen, entered from the Pulse («Отчёты · N не проверены ›»)
 * and «Настройки» — the chrome of the (director) group. A head of a department reads his branch's
 * here too (Q6b), under the team's chrome — his bar with «Отчёты» lit (he comes from his own
 * «Отчёты», `/report`); everybody else goes home.
 */
export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
  const profile = await profileOrLogin();
  if (!readsTeamReports(profile.role)) redirect(homeForRole(profile.role));
  if (profile.role === "director") return <DirectorShell me={profile}>{children}</DirectorShell>;

  const scope = await tabScope(profile);
  return (
    <div className="app-shell flex min-h-dvh flex-col">
      <RoleScope {...scope} me={profile}>
        {children}
      </RoleScope>
      <TabBar {...scope} />
    </div>
  );
}
