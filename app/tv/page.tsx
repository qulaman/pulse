import { redirect } from "next/navigation";

import { TvScreen } from "@/components/tv/TvScreen";
import { AuthError, getSessionProfile, homeForRole } from "@/lib/auth";
import { loadBrandOrThrow } from "@/lib/brand";

/**
 * `/tv` — the wall. What it shows is decided by the `tv_state` row from the director's remote (D-76);
 * `?guest=1` stays the starting value of «Посетитель» until that row arrives.
 *
 * Who may in: an auth user of the `tv` role; the director too, to look at the wall from a laptop
 * without signing in as the kiosk. Only the `tv` kiosk leaves the wall's receipt: the director's
 * laptop has nothing to sign for.
 *
 * Only a real sign-out goes to the sign-in screen (`AuthError`); a base that does not answer —
 * for the session or for the company's name and logo — throws on to `app/tv/error.tsx`, which
 * tries again by itself: the wall reloads unattended (04:00, a deploy, a remote's restart).
 */
export default async function TvPage({ searchParams }: { searchParams: Promise<{ guest?: string }> }) {
  const { guest } = await searchParams;

  let profile;
  try {
    profile = await getSessionProfile();
  } catch (error) {
    if (error instanceof AuthError) redirect("/login");
    throw error;
  }
  if (profile.role !== "tv" && profile.role !== "director") redirect(homeForRole(profile.role));

  // the name and the logo are read on the server (the `tv` role does not read companies) — of the
  // kiosk's own company, not of the first one in the shared base (D-134)
  const brand = await loadBrandOrThrow(profile.companyId);
  return (
    <TvScreen company={brand.name} guest={guest === "1"} logoUrl={brand.logoUrl} role={profile.role} me={profile} />
  );
}
