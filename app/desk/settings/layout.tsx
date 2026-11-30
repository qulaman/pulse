import { SettingsFrame } from "@/components/desk/settings/SettingsFrame";
import { guardDesk } from "@/lib/desk/guard";
import { deskDevTools } from "@/lib/lab/access";

/**
 * «Настройки» on the desk (D-153): the settings' own navigation beside every screen under it. The
 * developers' tools are decided here, on the server, so the navigation's first frame is right. The
 * director's and the secretary's: a head's address leads to his tasks (D-229).
 */
export default async function DeskSettingsLayout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/settings");
  return <SettingsFrame devTools={await deskDevTools()}>{children}</SettingsFrame>;
}
