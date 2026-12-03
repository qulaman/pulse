import { redirect } from "next/navigation";

import { ReportIcon } from "@/components/daily-report/icons";
import { PulseMark } from "@/components/brand/PulseMark";
import { SoundHapticsRow } from "@/components/profile/SoundHapticsRow";
import { NotificationsRow } from "@/components/profile/NotificationsRow";
import { AfterPoints } from "@/components/profile/AfterPoints";
import { DeskRows } from "@/components/profile/DeskRows";
import { BuildingIcon, KeyIcon } from "@/components/settings/icons";
import { PointsCard } from "@/components/profile/PointsCard";
import { ProfileCard } from "@/components/profile/ProfileCard";
import { SetupRow } from "@/components/setup/SetupRow";
import { PageHead } from "@/components/ui/PageHead";
import { Row, RowGroup } from "@/components/ui/Row";
import { SignOutRow } from "@/components/profile/SignOutRow";
import { VersionRow } from "@/components/profile/VersionRow";
import { getSessionProfile } from "@/lib/auth";
import { loadBrand } from "@/lib/brand";
import { canManageTeam, isTeamRole } from "@/lib/routes";
import { createServerSupabase } from "@/lib/supabase/server";
import { BUILD, versionLabel } from "@/lib/version";

async function signOut() {
  "use server";
  const supabase = await createServerSupabase();
  // this device only: supabase-js defaults to "global", which would end every session of the
  // account; «Выйти со всех устройств» is its own action (`revoke_sessions`)
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

/**
 * Профиль (D-244): the person and this device — nothing of the company's. The large title (D-113),
 * who is signed in (the card, as the account card of iOS Settings), the points card for an
 * employee; then three short groups, each one question: «Это устройство» (does it ring, sound and
 * run the current build), «Аккаунт» (how I sign in — one row, the three actions are a tap away),
 * and for the director and the secretary «На компьютере». Everything of the company — its
 * sections and its rules — is one row on top, «Компания» (D-104, D-153): not a second settings
 * page inside the profile.
 */
export default async function ProfilePage() {
  const profile = await getSessionProfile();
  const director = profile.role === "director";
  const admin = canManageTeam(profile.role);
  // the company row the shell has already read (cached): whether points exist at all decides the
  // page's shape, and the reports decide whether the bar has «Отчёты» (D-219)
  const brand = await loadBrand(profile.companyId);
  // with the reports off the bar has no «Отчёты»: the past ones still open from here (D-152)
  const ownReports = isTeamRole(profile.role) && !brand.reportsEnabled;

  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-36">
      <PageHead title="Профиль" />
      <div className="mt-3">
        <ProfileCard userId={profile.userId} fullName={profile.fullName} role={profile.role} />
      </div>
      {director ? null : <PointsCard userId={profile.userId} enabled={brand.pointsEnabled} />}

      <AfterPoints userId={director ? null : profile.userId}>
        {admin ? (
          <RowGroup className="mt-4">
            <Row icon={<BuildingIcon />} title="Компания" sub={director ? "Команда, разделы и правила" : "Команда и правила"} href="/settings" />
          </RowGroup>
        ) : null}
        {ownReports ? (
          <RowGroup className="mt-4">
            <Row icon={<ReportIcon />} title="Мои отчёты" value="за день" href="/report" />
          </RowGroup>
        ) : null}

        <h2 className="eyebrow mt-6 px-1">Это устройство</h2>
        <RowGroup className="mt-2">
          <NotificationsRow director={director} />
          <SoundHapticsRow />
          {/* «Подключение · 2 из 4» until the phone is set up, then «Проверить телефон» (D-190) —
              the home screen, push, a test push and the microphone in one place */}
          <SetupRow />
          <VersionRow label={versionLabel(BUILD)} />
        </RowGroup>

        <h2 className="eyebrow mt-6 px-1">Аккаунт</h2>
        <RowGroup className="mt-2">
          <Row icon={<KeyIcon />} title="Вход и устройства" sub="Пароль, код для второго устройства" href="/profile/access" />
        </RowGroup>

        {admin ? <DeskRows /> : null}

        <SignOutRow action={signOut} userId={profile.userId} className="mt-6" />

        <footer className="mt-8 flex justify-center opacity-45">
          <PulseMark />
        </footer>
      </AfterPoints>
    </main>
  );
}
