import "server-only";

import { redirect } from "next/navigation";

import { getSessionProfile } from "@/lib/auth";

import { deskAllows, deskHomeFor } from "./routes";

/**
 * The server's own word on a desk section (D-229): a section's layout asks it before anything of the
 * section is drawn, so a typed address or a link of the director's never opens a section the role
 * may not have — the side navigation only hides it, the shell only turns away on the client. The
 * profile is read once per request (`getSessionProfile` is cached), the desk's layout has asked too.
 * Data stays behind RLS whatever the screen; this keeps the screens to their roles.
 */
export async function guardDesk(section: string): Promise<void> {
  const profile = await getSessionProfile();
  if (!deskAllows(section, profile.role)) redirect(deskHomeFor(profile.role));
}
