"use client";

import { useDeskScope } from "@/components/desk/DeskScope";
import { useMe } from "@/lib/tasks/queries";

import { DirectorTeam } from "./DirectorTeam";
import { HeadTeam } from "./HeadTeam";
import { SecretaryTeam } from "./SecretaryTeam";

/**
 * «Команда» of the desk (D-172, D-221, D-229): one view (`TeamTableView`) over each role's reads —
 * the director's board, the secretary's roster, a head's branch.
 */
export function TeamTable() {
  const { role } = useDeskScope();
  // the head's own view (D-229): the role is read from `me`, so the screen knows it whatever the shell's list of desk roles says
  const me = useMe();
  if (me.data?.role === "manager") return <HeadTeam />;
  return role === "director" ? <DirectorTeam /> : <SecretaryTeam />;
}
