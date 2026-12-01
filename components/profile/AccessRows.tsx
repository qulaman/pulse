"use client";

import { OtherDeviceRow } from "@/components/profile/OtherDeviceRow";
import { PasswordRow } from "@/components/profile/PasswordRow";
import { SignOutOthersRow } from "@/components/profile/SignOutOthersRow";
import { RowGroup } from "@/components/ui/Row";
import { useMe } from "@/lib/tasks/queries";

/**
 * Профиль → «Вход и устройства» (D-244): the password, a one-time code for one's own second device
 * and closing every other sign-in (D-135) — what a person does with their sign-in, rarely, so it
 * stands one tap away from the profile instead of three rows in it. The person is the one the
 * layout has just read (`RoleScope` seeds `useMe`), so the rows are there in the first frame.
 */
export function AccessRows() {
  const me = useMe().data;
  return (
    <RowGroup className="mt-4">
      <PasswordRow />
      {me ? <OtherDeviceRow userId={me.userId} fullName={me.fullName} /> : null}
      {me ? <SignOutOthersRow userId={me.userId} /> : null}
    </RowGroup>
  );
}
