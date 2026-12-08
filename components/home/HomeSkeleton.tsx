"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { HomeBones } from "@/components/home/employee/HomeBones";
import { HeadHomeSkeleton } from "@/components/home/head/HeadHomeSkeleton";
import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";
import type { Department } from "@/lib/people/org";
import { headedBy } from "@/lib/people/org";
import { departmentKeys } from "@/lib/people/org-queries";
import { useMe } from "@/lib/tasks/queries";

/**
 * The skeleton of the team's home tab (`/feed`) — the one of the screen the person will get (D-122,
 * D-264): the address is one, the screens are three, and nobody is shown the bones of another role's
 * screen on the way to their own. The profile is in the cache from the layout (`RoleScope`), on the
 * server and on the client alike, so the choice is made on the first frame:
 *  - the secretary — `desk`, the bones of the desk with its face (the caller draws them);
 *  - a head — the bones of the department's dashboard; only a head already known to head nothing
 *    (the departments are in the cache) gets the employee's;
 *  - everybody else of the team — the bones of the employee's dashboard;
 *  - nobody known yet — the room of the words on top, which every dashboard starts with.
 * Reads the cache and asks the network for nothing: the page under it does the reading.
 */
export function HomeSkeleton({ desk }: { desk: ReactNode }) {
  const me = useMe().data;
  const departments = useQueryClient().getQueryData<Department[]>(departmentKeys.all);
  if (!me) {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-3 px-4 pb-6 pt-2" data-testid="home-bones-neutral">
        <SkeletonGroup className="min-h-[112px] px-1">
          <Bone h={12} w={150} className="mt-[3px]" />
          <Bone h={22} w="64%" className="mt-[13px] mb-[5px]" />
        </SkeletonGroup>
      </main>
    );
  }
  if (me.role === "secretary") return desk;
  if (me.role === "manager" && (!departments || headedBy(me.userId, departments))) return <HeadHomeSkeleton />;
  return <HomeBones />;
}
