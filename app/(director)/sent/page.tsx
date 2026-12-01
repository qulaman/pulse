"use client";

import { useState } from "react";

import { DirectorTasksView } from "@/components/tasks/list/DirectorTasksView";
import { useDirectorDepartments } from "@/components/tasks/list/useDirectorDepartments";
import { useReadSinceOpen } from "@/components/tasks/list/useFirstLook";

import { SentSkeleton } from "@/components/ui/PageSkeletons";
import { useNamesKey } from "@/lib/people/names";
import { useRecurrenceRulesSettled } from "@/lib/recurrence/queries";
import { usePurgeClosed, useTaskActions } from "@/lib/tasks/mutations";
import { useClosedPages, useMe, useOwnBoard, useSentTasks } from "@/lib/tasks/queries";
import { useNow } from "@/lib/useNow";

/**
 * «Задачи» директора (D-83): the data and the actions; the screen itself is
 * `DirectorTasksView` — the /dev sandbox draws the same view from fixtures.
 */
export default function SentPage() {
  // a namesake on screen gets the surname's initial once the roster has come (D-146)
  useNamesKey();
  const me = useMe();
  const tasks = useSentTasks(me.data?.userId);
  // read since the screen opened — not the phone’s copy: the first look is decided on it (D-127, D-173)
  const tasksFresh = useReadSinceOpen(tasks.dataUpdatedAt);
  // the board, and of it what waits for the director though it is not his order: a department's task
  // handed in or refused where nobody heads the branch (`vacant`, D-224) — it joins «Ждут вас»
  const { board, vacant, delegates } = useOwnBoard(me.data);
  const actions = useTaskActions(me.data);
  const purge = usePurgeClosed();
  const now = useNow();
  const pages = useClosedPages(me.data?.userId);
  // «Повторы» stand between the people and the tabs: landing after the list, they pushed it
  // down — the screen comes with them (warmed with the list, so this is no wait in the common case)
  const rulesSettled = useRecurrenceRulesSettled();
  const [loadingMore, setLoadingMore] = useState(false);
  // the departments under «У команды» (D-224): they stand at the foot of the tab, so the screen
  // does not wait for them — arriving later they push nothing. A department is the work of its people
  // (D-241): the director's own tasks to them count and stand in it too
  // — each by the one who does it: a task a head passed down is «не принята» until his person takes it (D-194)
  const departments = useDirectorDepartments(Boolean(me.data), tasks.data, delegates);

  // isPending, not isLoading: a query enabled in this very render has not started fetching yet
  if (me.isPending || tasks.isPending || board.isPending || !rulesSettled || !me.data) return <SentSkeleton />;

  return (
    <DirectorTasksView
      meId={me.data.userId}
      companyId={me.data.companyId}
      tasks={tasks.data ?? []}
      board={board.data ?? []}
      vacant={vacant}
      actions={actions}
      now={now}
      purging={purge.isPending}
      onPurge={(done) => purge.mutate(undefined, { onSettled: done })}
      departments={departments}
      // the first look waits for the list read now, not the phone's copy of it (D-127, D-173)
      fresh={tasksFresh}
      closedPages={{
        total: pages.total,
        loading: loadingMore,
        onMore: () => {
          setLoadingMore(true);
          void pages.more().finally(() => setLoadingMore(false));
        },
      }}
    />
  );
}
