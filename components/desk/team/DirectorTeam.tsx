"use client";

import { useMemo } from "react";

import { useDeskScope } from "@/components/desk/DeskScope";
import { useMinute } from "@/components/tasks/list/TaskList";
import { useTeamDailyReportDay } from "@/lib/daily-report/queries";
import { todayYmd } from "@/lib/datetime/calendar";
import { useCompanySettings } from "@/lib/dictionary-queries";
import { useTeamLoads, useTeamWork } from "@/lib/people/loads";
import { useDepartments } from "@/lib/people/org-queries";
import { usePeople } from "@/lib/people/queries";
import { useTeamBalances } from "@/lib/points/queries";
import { usePushHealth } from "@/lib/push/health-query";
import { useMe, useSentTasks } from "@/lib/tasks/queries";

import { NO_BALANCES, NO_DEPARTMENTS, NO_LOADS, NO_TASKS, NO_WORK, TeamTableView } from "./TeamTableView";

/** The director's board: loads, what each is on, today's reports and points come with it. */
export function DirectorTeam() {
  const { pointsEnabled } = useDeskScope();
  const now = useMinute();
  const me = useMe();
  const people = usePeople();
  const departments = useDepartments();
  const loads = useTeamLoads();
  // the same read as the loads (one cache): the rows behind them, for «Сейчас» and the card's «Задачи»
  const work = useTeamWork();
  const balances = useTeamBalances(pointsEnabled);
  const push = usePushHealth();
  const sent = useSentTasks(me.data?.userId);
  // reports switched off for the company: no column, and no call that would only be refused
  const settings = useCompanySettings();
  const reportsOn = settings.data ? settings.data.daily_report.enabled : undefined;
  const day = useTeamDailyReportDay(todayYmd(now), me.data?.companyId, reportsOn === true);
  const report = useMemo(() => (day.data ? new Map(day.data.rows.map((row) => [row.user_id, row])) : null), [day.data]);
  // stale data stays on a failed refresh; only what never came breaks the screen
  const failed = people.isLoadingError || loads.isLoadingError || sent.isLoadingError;
  return (
    <TeamTableView
      director
      companyId={me.data?.companyId}
      me={me.data ? { id: me.data.userId, role: me.data.role } : null}
      people={people.data}
      departments={departments.data ?? NO_DEPARTMENTS}
      departmentsFailed={departments.isLoadingError}
      loading={people.isLoading || loads.isLoading}
      failed={failed}
      retrying={people.isFetching || loads.isFetching || sent.isFetching}
      onRetry={() => {
        void people.refetch();
        void loads.refetch();
        void sent.refetch();
      }}
      loads={loads.data ?? NO_LOADS}
      balances={balances.data ?? NO_BALANCES}
      // no points came: no column, rather than a zero for everyone
      pointsOn={pointsEnabled && !balances.isLoadingError}
      push={push.data}
      tasks={sent.data ?? NO_TASKS}
      work={work.data?.rows ?? NO_WORK}
      report={reportsOn === false || day.isError ? null : (report ?? new Map())}
      now={now}
    />
  );
}
