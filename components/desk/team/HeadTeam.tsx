"use client";

import { useMemo } from "react";

import { DeskScreenBone } from "@/components/desk/ui/DeskScreenBone";
import { EmptyState } from "@/components/desk/ui/EmptyState";
import { DeskPage, PageTitle } from "@/components/desk/ui/PageTitle";
import { useMinute } from "@/components/tasks/list/TaskList";
import { useTeamLoads, useTeamWork } from "@/lib/people/loads";
import { useDepartments, useMyBranch } from "@/lib/people/org-queries";
import { usePeople } from "@/lib/people/queries";
import { useHeadTasks } from "@/lib/tasks/department-queries";
import { useMe } from "@/lib/tasks/queries";

import type { HeadScope } from "./head";
import { NO_BALANCES, NO_DEPARTMENTS, NO_LOADS, NO_TASKS, NO_WORK, TeamTableView } from "./TeamTableView";

/**
 * A head's «Команда» (D-229): he and his branch — the people of the department he heads and of its
 * groups, those who left among them as history; the work of his people from the tasks he sees
 * (`useHeadTasks`), no reports, no points, no push column. Somebody with the role who heads no
 * department has no team here yet: the screen says who gives one.
 */
export function HeadTeam() {
  const now = useMinute();
  const me = useMe();
  const userId = me.data?.userId;
  const people = usePeople();
  const departments = useDepartments();
  const mine = useMyBranch(userId);
  const loads = useTeamLoads();
  const work = useTeamWork();
  const tasks = useHeadTasks(userId, mine.reach, Boolean(mine.department));
  const head = useMemo<HeadScope | null>(
    () => (mine.department ? { department: mine.department, tree: mine.reach.departments, branch: mine.branch } : null),
    [mine.department, mine.reach, mine.branch],
  );
  const team = useMemo(() => people.data?.filter((p) => p.id === userId || mine.branch.has(p.id)), [people.data, userId, mine.branch]);
  if (mine.isLoading) return <DeskScreenBone title="Команда" width="full" />;
  if (!head) {
    return (
      <DeskPage width="full">
        <PageTitle title="Команда" />
        <EmptyState title="Вы пока не ведёте отдел" hint="Отдел и его людей назначают директор и секретарь — тогда здесь появится ваша команда." />
      </DeskPage>
    );
  }
  return (
    <TeamTableView
      director={false}
      head={head}
      companyId={me.data?.companyId}
      me={me.data ? { id: me.data.userId, role: me.data.role } : null}
      people={team}
      departments={departments.data ?? NO_DEPARTMENTS}
      departmentsFailed={departments.isLoadingError}
      loading={people.isLoading || loads.isLoading}
      failed={people.isLoadingError}
      retrying={people.isFetching || loads.isFetching}
      onRetry={() => {
        void people.refetch();
        void loads.refetch();
      }}
      loads={loads.data ?? NO_LOADS}
      balances={NO_BALANCES}
      pointsOn={false}
      push={undefined}
      tasks={tasks.data ?? NO_TASKS}
      work={work.data?.rows ?? NO_WORK}
      report={null}
      now={now}
    />
  );
}
