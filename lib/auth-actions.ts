"use server";

import { redirect } from "next/navigation";

import { createServerSupabase } from "@/lib/supabase/server";

/**
 * «Выйти» on the phone's profile and on the desk's: this device only — supabase-js defaults to
 * "global", which would end every session of the account; «Выйти на других устройствах» and
 * «Выйти со всех устройств» are their own action (`revoke_sessions`). Then the sign-in page.
 */
export async function signOut(): Promise<void> {
  const supabase = await createServerSupabase();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
