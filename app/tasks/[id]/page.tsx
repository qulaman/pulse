"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { TaskDetail } from "@/components/tasks/detail/TaskDetail";
import { LoadFailed } from "@/components/tasks/list/LoadFailed";
import { useTaskLanding } from "@/components/tasks/TaskCardScreen";
import { TaskOnWall } from "@/components/tasks/TaskOnWall";

import { PageHead } from "@/components/ui/PageHead";
import { TaskPageSkeleton } from "@/components/ui/PageSkeletons";
import { useNamesKey } from "@/lib/people/names";
import { useMyBranch } from "@/lib/people/org-queries";
import { useBossWords, useSubtasks } from "@/lib/tasks/department-queries";
import { clearTaskNotifications } from "@/lib/push/client";
import { homeForRole } from "@/lib/routes";
import { loadStateOf, taskOpenStateOf, usePatience } from "@/lib/tasks/load-state";
import { useTaskActions } from "@/lib/tasks/mutations";
import { useMe, useTaskThread } from "@/lib/tasks/queries";
import { readCursorOf } from "@/lib/tasks/thread";
import { useNow } from "@/lib/useNow";

/**
 * One task on its own screen (D-87): the data, the read cursor and the way back; the screen
 * itself is `TaskDetail` — a status screen with this role's buttons, «О задаче» and the
 * thread (D-64 §4), in the language of «Задачи» (D-83).
 */
export default function TaskThreadPage() {
  // a namesake on screen gets the surname's initial once the roster has come (D-146)
  useNamesKey();
  const params = useParams<{ id: string }>();
  const taskId = params.id;
  const router = useRouter();

  const me = useMe();
  const { task, messages } = useTaskThread(taskId);
  const actions = useTaskActions(me.data);
  const now = useNow();
  // a head runs the department's tasks and passes their own down (D-222, D-223): the branch decides
  // which; who does a task passed down is its subtask — read for a head and for the director only
  const role = me.data?.role;
  const { branch, reach } = useMyBranch(me.data?.userId, role === "manager");
  const subtasks = useSubtasks(taskId, role === "manager" || role === "director");
  // the holder of a department's task reads who runs it — a head, or the director when nobody heads it
  useBossWords(role !== "director" && task.data?.department_id != null);

  // the thread on screen is a thread seen: the read cursor follows the newest message the server
  // numbered (D-61) — a message still on its way has a stand-in number, not a cursor (D-266)
  const newestSeq = readCursorOf(messages.data);
  const companyId = me.data?.companyId;
  const markRead = actions.markRead;
  // once per cursor: `actions` is a new object on every render, and a screen that also
  // watches the board would otherwise loop through its own mutation
  const marked = useRef("");
  useEffect(() => {
    if (!companyId || newestSeq === 0) return;
    const cursor = `${taskId}:${newestSeq}`;
    if (marked.current === cursor) return;
    marked.current = cursor;
    markRead({ taskId, companyId, seq: newestSeq });
  }, [taskId, companyId, newestSeq, markRead]);
  // a task on screen is a task seen: its bubbles leave the shade and the icon's number follows (D-114)
  useEffect(() => {
    clearTaskNotifications(taskId);
  }, [taskId, newestSeq]);
  const home = me.data ? homeForRole(me.data.role) : "/";
  // a card of the home grows into this screen and the screen folds back into it (`lib/ui/cardScreen.ts`):
  // only into the screen itself, drawn in the first commit — never into its skeleton
  const leaving = useTaskLanding(taskId, !task.isLoading && !me.isLoading && Boolean(me.data) && Boolean(task.data));

  const back = () => {
    // over the step back, never before it: the history is asked in this same tap (principle 1a)
    leaving();
    if (window.history.length > 1) router.back();
    else router.replace(home);
  };

  // «не найдена» only when the server answered that there is no such task for this person; a failure,
  // no network with nothing kept, or a silence past the patience is «не удалось открыть» (D-266)
  const openWait = usePatience((task.data === undefined && !task.isError) || (me.data === undefined && !me.isError));
  const open = taskOpenStateOf({
    hasData: task.data !== undefined,
    isError: task.isError,
    fetchStatus: task.fetchStatus,
    late: openWait.late,
    error: task.error,
  });
  const meFailed = me.data === undefined && (me.isError || me.fetchStatus === "paused" || openWait.late);
  // the thread is read on its own: the task can be on screen while its words did not come (D-266)
  const threadWait = usePatience(messages.data === undefined && !messages.isError);
  const threadLoad = loadStateOf({ hasData: messages.data !== undefined, isError: messages.isError, fetchStatus: messages.fetchStatus, late: threadWait.late });

  if (open === "missing") {
    return (
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-6">
        <PageHead bare tone="muted" back={{ label: "Назад", onClick: back }} />
        <p className="mt-4 text-[16px] leading-[22px] text-muted">Задача не найдена — возможно, её удалили</p>
      </main>
    );
  }

  if (open === "failed" || meFailed) {
    const retry = () => {
      openWait.restart();
      if (me.data === undefined) void me.refetch();
      void task.refetch();
      void messages.refetch();
    };
    return (
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-6">
        <PageHead bare tone="muted" back={{ label: "Назад", onClick: back }} />
        <LoadFailed
          title="Не удалось открыть задачу"
          onRetry={retry}
          busy={(task.isError && task.isFetching) || (me.isError && me.isFetching)}
        />
      </main>
    );
  }

  if (!task.data || !me.data) return <TaskPageSkeleton />;

  return (
    <TaskDetail
      task={task.data}
      messages={messages.data}
      messagesLoading={messages.isLoading && threadLoad === "loading"}
      messagesFailed={
        threadLoad === "failed"
          ? {
              onRetry: () => {
                threadWait.restart();
                void messages.refetch();
              },
              busy: messages.isError && messages.isFetching,
            }
          : null
      }
      me={me.data}
      base={actions}
      now={now}
      onBack={back}
      wall={me.data.role === "director" ? <TaskOnWall taskId={task.data.id} status={task.data.status} title={task.data.title} /> : null}
      branch={branch}
      reach={reach}
      subtasks={subtasks.data}
    />
  );
}
