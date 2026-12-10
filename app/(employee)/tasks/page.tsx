"use client";

import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import { ReportEntryRow } from "@/components/daily-report/ReportEntryRow";
import { GiveSheet } from "@/components/tasks/give/GiveSheet";
import { DirectorTasksView } from "@/components/tasks/list/DirectorTasksView";
import { EmployeeTasksView } from "@/components/tasks/list/EmployeeTasksView";
import { HeadSwitch } from "@/components/tasks/list/HeadSwitch";
import { FailedScreen, StaleLine } from "@/components/tasks/list/LoadFailed";
import { useReadSinceOpen } from "@/components/tasks/list/useFirstLook";

import { TasksSkeleton } from "@/components/ui/PageSkeletons";
import { dateLineRu } from "@/lib/ai/time";
import { useNamesKey } from "@/lib/people/names";
import { useMyBranch } from "@/lib/people/org-queries";
import { delegatesByParent } from "@/lib/tasks/department";
import { useBossWords, useHeadTasks, useHeadTree } from "@/lib/tasks/department-queries";
import { awayNotice, decisionsOf, defaultHeadView, departmentLane, hasDepartmentView, headViewOf, standInsOf, type HeadView } from "@/lib/tasks/head-view";
import { firstLookOf, lookOnFreshRead, type FirstLook } from "@/lib/tasks/overview";
import { loadStateOf, usePatience } from "@/lib/tasks/load-state";
import { useTaskActions } from "@/lib/tasks/mutations";
import { awaitsMyMove } from "@/lib/tasks/my-move";
import { keptCopy } from "@/lib/offline/persist";
import { taskKeys, useMe, useMyTasks, usePulseBoard } from "@/lib/tasks/queries";
import { useNow } from "@/lib/useNow";

/**
 * «Мои дела» (D-83): the data and the actions; the screen itself is `EmployeeTasksView` —
 * the /dev sandbox draws the same view from fixtures.
 *
 * A head of a department (D-222) has two parts under one tab, «Мои дела · Отдел»: the head's own
 * orders on the employee's screen as it is, and the department's work they run on the director's
 * screen shape (`DirectorTasksView` in the head's words). The first look opens «Отдел» while
 * something there waits for the head's decision; the choice is kept in the address (`?view=`).
 */
export default function TasksPage() {
  // a namesake on screen gets the surname's initial once the roster has come (D-146)
  useNamesKey();
  const me = useMe();
  const queryClient = useQueryClient();
  const tasks = useMyTasks(me.data?.userId);
  // read since the screen opened — not the phone’s copy: the first look is decided on it (D-127, D-173)
  const tasksFresh = useReadSinceOpen(tasks.dataUpdatedAt);
  const board = usePulseBoard(me.data);
  const actions = useTaskActions(me.data);
  const now = useNow();

  const role = me.data?.role;
  const { department, branch, reach, isLoading: branchLoading } = useMyBranch(me.data?.userId, role === "manager");
  const head = hasDepartmentView(me.data, department);
  const headRows = useHeadTasks(me.data?.userId, reach, head);
  const headFresh = useReadSinceOpen(headRows.dataUpdatedAt);
  // who the nearest head of each task is (D-224): a group's own head is called by its work, not the head above
  const tree = useHeadTree(head);
  // «у руководителя» or «у директора» follows the department tree, for whoever holds a department's task (D-222)
  useBossWords(role === "manager" || (tasks.data ?? []).some((task) => task.department_id != null));
  const who = useMemo(() => (me.data ? { userId: me.data.userId, role: me.data.role } : null), [me.data]);
  const lane = useMemo(() => (who && headRows.data ? departmentLane(headRows.data, who, reach, tree) : null), [who, headRows.data, reach, tree]);
  // a head away (D-236): the head above decides for him — «за Ерлана: в отпуске» by the holder's name;
  // the away head's own «Отдел» says who decides meanwhile
  const standIns = useMemo(() => (who && lane ? standInsOf(lane.all, who, tree) : undefined), [who, lane, tree]);
  const notice = useMemo(() => (who ? awayNotice(who, tree) : null), [who, tree]);
  // the head's own orders passed down: who does each (D-223) — the subtasks are the head's own department work
  const delegates = useMemo(() => delegatesByParent(headRows.data ?? []), [headRows.data]);
  const headProps = useMemo(() => (head ? { branch, delegates } : undefined), [head, branch, delegates]);

  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const chosen = headViewOf(params.get("view"));
  // the first look is decided once the department's work is read — again by the first fresh read when
  // the first was the phone's copy (D-127) — and kept: a decision arriving later does not throw the
  // head out of «Мои дела» from under the finger; his own pick is the address (`chosen`)
  const [firstLook, setFirstLook] = useState<FirstLook<HeadView> | null>(null);
  // «Новая задача» open, with the person it was opened for
  const [giving, setGiving] = useState<{ preset: string | null } | null>(null);
  // the first read of the list: a failure, no network with nothing kept, or a silence past the
  // patience is «Не удалось загрузить дела» — never the empty list, which says «дел нет» (D-266)
  const firstWait = usePatience(tasks.data === undefined && !tasks.isError && !(me.data === undefined && me.isError));
  const meFailed = me.data === undefined && (me.isError || me.fetchStatus === "paused" || firstWait.late);
  const tasksLoad = loadStateOf({ hasData: tasks.data !== undefined, isError: tasks.isError, fetchStatus: tasks.fetchStatus, late: firstWait.late });
  // an empty list kept on the phone, its first read still on the way (see below) — waited for no longer
  // than the patience: a server that says nothing leaves the kept copy to speak
  const keptEmpty = tasks.data?.length === 0 && me.data !== undefined && tasks.fetchStatus === "fetching" && keptCopy(queryClient, taskKeys.mine(me.data.userId));
  const keptWait = usePatience(keptEmpty);
  // the head's part waits for the branch and the department's work — not past the patience (D-266)
  const headWait = usePatience(role === "manager" && (branchLoading || (head && headRows.data === undefined && !headRows.isError)));
  const headLoad = head
    ? loadStateOf({ hasData: headRows.data !== undefined, isError: headRows.isError, fetchStatus: headRows.fetchStatus, late: headWait.late })
    : "ready";
  // a read that failed, waits for the network (D-127) or keeps silent opens on the head's own orders
  const laneSettled = lane !== null || headLoad === "failed";
  if (head && who && laneSettled && (firstLook === null || (!firstLook.settled && headFresh))) {
    const pick: HeadView = lane ? defaultHeadView(lane.all, who, reach, tree) : "mine";
    const next = firstLook === null ? firstLookOf(pick, headFresh) : lookOnFreshRead(firstLook, headFresh, pick);
    if (next !== firstLook) setFirstLook(next);
  }
  const view: HeadView = chosen ?? firstLook?.tab ?? "mine";
  const choose = (next: HeadView) => router.replace(`${pathname}?view=${next}`, { scroll: false });

  // the board only adds the director's last word: the list does not wait for it; a head's switch
  // waits for the department's work, so the first look does not jump from one part to the other
  const headPending = role === "manager" && !headWait.late && (branchLoading || (head && firstLook === null && !chosen));
  if (meFailed || tasksLoad === "failed") {
    const retry = () => {
      firstWait.restart();
      if (me.data === undefined) void me.refetch();
      // the list is read for a known person only: its key needs the id
      else void tasks.refetch();
    };
    return (
      <FailedScreen
        eyebrow={dateLineRu(now)}
        title="Мои дела"
        words="Не удалось загрузить дела"
        onRetry={retry}
        busy={(me.isError && me.isFetching) || (tasks.isError && tasks.isFetching)}
      />
    );
  }
  // an empty list kept on the phone (D-127) is not «дел нет» until the server has said so: while the
  // first read since it was restored is on its way, the screen waits for it (offline it is what there is)
  if (me.isPending || tasks.isPending || !me.data || headPending || (keptEmpty && !keptWait.late)) return <TasksSkeleton />;

  const headRetry = () => {
    headWait.restart();
    void headRows.refetch();
  };
  // the department's part did not come: said under the head, not left out without a word (D-266)
  const headLine =
    headLoad === "failed" ? (
      <StaleLine words="Не удалось загрузить дела отдела" onRetry={headRetry} busy={headRows.isError && headRows.isFetching} />
    ) : headLoad === "stale" && view === "department" ? (
      <StaleLine words="Не удалось обновить дела отдела" onRetry={headRetry} busy={headRows.isFetching} />
    ) : null;
  const switcher =
    head && who && lane ? (
      <HeadSwitch
        value={view}
        mine={(tasks.data ?? []).filter((task) => awaitsMyMove(task, now)).length}
        department={decisionsOf(lane.all, who, reach, tree).length}
        onChange={choose}
      />
    ) : undefined;
  // the list on screen is an earlier read and the read now failed: it may be old (D-266)
  const mineLine =
    tasksLoad === "stale" ? <StaleLine words="Не удалось обновить дела" onRetry={() => void tasks.refetch()} busy={tasks.isFetching} /> : null;

  if (head && view === "department" && lane) {
    return (
      <>
      <DirectorTasksView
        meId={me.data.userId}
        companyId={me.data.companyId}
        tasks={lane.all}
        board={lane.all}
        actions={actions}
        now={now}
        viewer={who}
        quiet={lane.quiet}
        far={lane.far}
        vacant={standIns}
        notice={notice}
        title={department?.name ?? "Отдел"}
        switcher={
          <>
            {switcher}
            {headLine}
          </>
        }
        onlyIds={branch}
        onGive={(personId) => setGiving({ preset: personId })}
        fresh={headFresh}
      />
      {/* «Новая задача» (D-227): by hand, to the people of the branch */}
      <GiveSheet
        open={giving !== null}
        onClose={() => setGiving(null)}
        branch={branch}
        head={{ id: me.data.userId, full_name: me.data.fullName }}
        departmentId={department?.id ?? null}
        companyId={me.data.companyId}
        preset={giving?.preset ?? null}
      />
      </>
    );
  }

  return (
    <EmployeeTasksView
      meId={me.data.userId}
      companyId={me.data.companyId}
      tasks={tasks.data ?? []}
      board={board.data ?? []}
      actions={actions}
      now={now}
      report={<ReportEntryRow />}
      switcher={
        <>
          {switcher}
          {headLine}
          {mineLine}
        </>
      }
      head={headProps}
      // «Передать» is a head's (D-226): a manager who heads no department has nobody to answer for (A-4)
      passer={head}
      // the first look waits for the list read now, not the phone's copy of it (D-127, D-173)
      fresh={tasksFresh}
    />
  );
}
