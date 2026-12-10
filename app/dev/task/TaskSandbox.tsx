"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";

import { TaskDetail } from "@/components/tasks/detail/TaskDetail";
import type { BoardTask } from "@/lib/pulse/board";
import type { TaskActions } from "@/lib/tasks/mutations";
import type { Me, TaskWithPeople } from "@/lib/tasks/queries";

import { CAST } from "../fixtures/people";
import { build, DIRECTOR, messagesFor } from "../tasks/fixtures";
import type { Doer, Sub } from "./subs";

/**
 * The task's own screen (D-87) on a fixture task: the actions change it in memory, so the
 * status screen, the steps and the buttons can be watched moving — nothing reaches the network.
 */
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

/** The subtask Мади got of this task, in the asked state — and the task itself as that leaves it. */
function delegated(task: TaskWithPeople, sub: Sub): { task: TaskWithPeople; subtask: TaskWithPeople } {
  const taken = sub !== "sent";
  const handedIn = sub === "review" || sub === "done";
  // a department's task, as every subtask is: its head runs it (`runnerOf`)
  const department = task.department_id ?? "fx-dep";
  const subtask: TaskWithPeople = {
    ...task,
    id: `${task.id}-sub`,
    delegated_from: task.id,
    author_id: task.assignee_id,
    author: task.assignee,
    department_id: department,
    assignee_id: CAST.madi.id,
    assignee: { full_name: CAST.madi.full_name },
    status: sub === "review" ? "pending_review" : sub,
    above_status: null,
    above_lane: null,
    created_at: ago(95),
    accepted_at: taken && sub !== "declined" ? ago(90) : null,
    completed_at: handedIn ? ago(20) : null,
    closed_at: sub === "done" ? ago(8) : sub === "declined" ? ago(60) : null,
  };
  // the head accepted the work: his own task went up for review by itself
  const parent: TaskWithPeople = sub === "done" ? { ...task, status: "pending_review", accepted_at: task.accepted_at ?? ago(100), completed_at: ago(8) } : { ...task, status: "accepted", accepted_at: task.accepted_at ?? ago(100) };
  return { task: parent, subtask };
}

/** The subtask as its doer reads it (D-269, table 1.2): the row SQL keeps, `above_status` / `above_lane` included. */
function doerSide(task: TaskWithPeople, doer: Doer): TaskWithPeople {
  const { subtask } = delegated(task, doer === "handed" ? "review" : "done");
  if (doer === "handed") return subtask;
  const above = doer === "review" ? "pending_review" : doer === "returned" ? "rework" : null;
  return { ...subtask, above_status: above, above_lane: above ? "director" : null };
}

export function TaskSandbox({ role, id, sub = null, doer = null }: { role: "director" | "employee"; id: string; sub?: Sub | null; doer?: Doer | null }) {
  // the fixtures are now-relative: drawn in the browser only, or the server's «now» and the
  // browser's disagree and React reports a mismatch on every visit
  const client = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return client ? <Sandbox role={role} id={id} sub={sub} doer={doer} /> : null;
}

function Sandbox({ role, id, sub, doer }: { role: "director" | "employee"; id: string; sub: Sub | null; doer: Doer | null }) {
  const fixtures = useMemo(() => build(), []);
  const found = useMemo(() => {
    const base = fixtures.tasks.find((t) => t.id === id) ?? null;
    if (base && doer) return { task: doerSide(base, doer), subtask: null };
    return base && sub ? delegated(base, sub) : { task: base, subtask: null };
  }, [fixtures, id, sub, doer]);
  const subtasks = useMemo(() => (found.subtask ? [found.subtask] : undefined), [found.subtask]);
  const [task, setTask] = useState<TaskWithPeople | null>(() => found.task);
  const [board, setBoard] = useState<BoardTask | undefined>(() => fixtures.board.find((row) => row.id === id));
  const messages = useMemo(() => (task ? messagesFor(task, board) : []), [task, board]);
  const now = useMemo(() => new Date(), []);

  const me: Me =
    role === "director" && !doer
      ? { userId: DIRECTOR.id, companyId: "company", role: "director", isActive: true, fullName: DIRECTOR.name }
      : { userId: task?.assignee_id ?? CAST.marat.id, companyId: "company", role: "employee", isActive: true, fullName: task?.assignee?.full_name ?? "" };

  const stamp = new Date().toISOString();
  const patch = (change: Partial<TaskWithPeople>) => setTask((current) => (current ? { ...current, ...change } : current));
  const actions: TaskActions = {
    transition: ({ toStatus }) =>
      patch({
        status: toStatus,
        ...(toStatus === "accepted" ? { accepted_at: stamp } : toStatus === "pending_review" ? { completed_at: stamp } : toStatus === "done" ? { closed_at: stamp } : {}),
      }),
    complete: () => patch({ status: "pending_review", completed_at: stamp }),
    revoke: () => patch({ status: "revoked", closed_at: stamp }),
    sendNow: () => patch({ status: "sent", scheduled_send_at: stamp }),
    extend: ({ deadlineIso }) => patch({ deadline: deadlineIso }),
    reassign: ({ assigneeName }) => patch({ assignee: { full_name: assigneeName } }),
    edit: ({ title, body }) => patch({ title, body }),
    sendMessage: () => {},
    remove: () => setTask(null),
    reissue: () => {},
    markRead: () => {},
    requestTime: ({ fromStatus, proposedIso, words }) => {
      if (fromStatus === "sent") patch({ status: "accepted", accepted_at: stamp });
      setBoard((row) => (row ? { ...row, time_request: { id: `${id}-t`, proposed: proposedIso, words: words ?? null, at: stamp, senderId: row.assignee_id } } : row));
    },
    answerTime: ({ approve, proposedIso }) => {
      if (approve && proposedIso) patch({ deadline: proposedIso });
      setBoard((row) => (row ? { ...row, time_request: null } : row));
    },
    nudge: () => setBoard((row) => (row ? { ...row, nudged_at: stamp } : row)),
    busy: false,
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-border/80 bg-bg px-4 py-2">
        <div className="no-bar mx-auto flex max-w-lg items-center gap-2 overflow-x-auto whitespace-nowrap text-[13px]">
          <span className="font-display font-bold text-accent">/dev/task</span>
          <Link className={role === "director" ? "text-text" : "text-muted"} href={`/dev/task?id=${id}&role=director`}>
            Директор
          </Link>
          <Link className={role === "employee" ? "text-text" : "text-muted"} href={`/dev/task?id=${id}&role=employee`}>
            Сотрудник
          </Link>
          {fixtures.tasks.map((t) => (
            <Link key={t.id} className={t.id === id ? "text-accent" : "text-muted"} href={`/dev/task?id=${t.id}&role=${role}`}>
              {t.id.replace("fx-", "#")}
            </Link>
          ))}
        </div>
      </header>
      {task ? (
        <TaskDetail task={task} messages={messages} messagesLoading={false} me={me} base={actions} now={now} onBack={() => history.back()} subtasks={subtasks} />
      ) : (
        <p className="p-6 text-muted">Удалена</p>
      )}
    </div>
  );
}
