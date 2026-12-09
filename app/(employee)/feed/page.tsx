"use client";

import { FaceHome } from "@/components/feed/FaceHome";
import { EmployeeHome } from "@/components/home/employee/EmployeeHome";
import { HeadHome } from "@/components/home/head/HeadHome";
import { TaskCardsOpen } from "@/components/tasks/TaskCardScreen";
import { FeedSkeleton } from "@/components/ui/PageSkeletons";
import { useMyBranch } from "@/lib/people/org-queries";
import { hasDepartmentView } from "@/lib/tasks/head-view";
import { useMe } from "@/lib/tasks/queries";

/**
 * The team's home tab (`/feed`): one address, a screen per role. An employee (and the shop keeper)
 * gets the dashboard of their own work, a head with a department — the dashboard of the team with
 * their own work under it; the secretary keeps the desk with its face (D-87). The profile is in the
 * cache from the layout (RoleScope), so the role is known on the first frame — and the skeleton on
 * the way is the one of the person's own screen (`FeedSkeleton` picks by the same profile).
 */
export default function FeedPage() {
  const me = useMe();
  const role = me.data?.role;
  // only a head's screen depends on the department: nobody else waits for the tree
  const { department, isLoading } = useMyBranch(me.data?.userId, role === "manager");
  if (!me.data) return <FeedSkeleton />;
  if (role === "secretary") return <FaceHome />;
  if (role === "manager" && isLoading) return <FeedSkeleton />;
  // the cards of both dashboards open into the task's screen and take it back (`TaskCardsOpen`)
  if (hasDepartmentView(me.data, department)) {
    return (
      <>
        <TaskCardsOpen />
        <HeadHome me={me.data} />
      </>
    );
  }
  return (
    <>
      <TaskCardsOpen />
      <EmployeeHome me={me.data} />
    </>
  );
}
