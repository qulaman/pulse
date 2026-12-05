"use client";

import { useMinute } from "@/components/tasks/list/TaskList";
import { useDepartments } from "@/lib/people/org-queries";
import { usePeople } from "@/lib/people/queries";
import { usePushHealth } from "@/lib/push/health-query";
import { useMe } from "@/lib/tasks/queries";

import { NO_BALANCES, NO_DEPARTMENTS, NO_LOADS, NO_TASKS, NO_WORK, TeamTableView } from "./TeamTableView";

/** The secretary's: the roster only — nobody's tasks or points are hers to read (D-104). */
export function SecretaryTeam() {
  const now = useMinute();
  const me = useMe();
  const people = usePeople();
  const departments = useDepartments();
  const push = usePushHealth();
  return (
    <TeamTableView
      director={false}
      companyId={me.data?.companyId}
      me={me.data ? { id: me.data.userId, role: me.data.role } : null}
      people={people.data}
      departments={departments.data ?? NO_DEPARTMENTS}
      departmentsFailed={departments.isLoadingError}
      loading={people.isLoading}
      failed={people.isLoadingError}
      retrying={people.isFetching}
      onRetry={() => void people.refetch()}
      loads={NO_LOADS}
      balances={NO_BALANCES}
      pointsOn={false}
      push={push.data}
      tasks={NO_TASKS}
      work={NO_WORK}
      report={null}
      now={now}
    />
  );
}
