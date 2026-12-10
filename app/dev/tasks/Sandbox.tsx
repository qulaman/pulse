"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { DirectorTasksView } from "@/components/tasks/list/DirectorTasksView";
import { EmployeeTasksView } from "@/components/tasks/list/EmployeeTasksView";
import type { DirectorDepartments } from "@/components/tasks/list/useDirectorDepartments";
import { toast } from "@/components/ui/Toast";
import type { BoardTask } from "@/lib/pulse/board";
import { departmentPath } from "@/lib/people/org";
import { awaitsDirector, awayHeadOf, workByDepartment } from "@/lib/tasks/department";
import { departmentLines, laneFigures, staleLine, type LaneFigures } from "@/lib/tasks/department-lines";
import { vacancyWords } from "@/lib/tasks/issued";
import type { TaskActions } from "@/lib/tasks/mutations";
import type { TaskWithPeople } from "@/lib/tasks/queries";

import { build, buildDepartments, DIRECTOR, rules, type RELAY_STEPS } from "./fixtures";

/**
 * The real «Задачи» and «Мои дела» views on fixtures. The actions change the fixtures in
 * memory — cards leave their tab, the next one opens, toasts speak — and nothing reaches
 * the network or anybody's phone.
 */
export function Sandbox({
  role,
  empty,
  departments: withDepartments = false,
  away = false,
  relay = "accepted",
}: {
  role: "director" | "employee";
  empty: boolean;
  departments?: boolean;
  away?: boolean;
  /** the step of the task passed down (D-269) */
  relay?: (typeof RELAY_STEPS)[number];
}) {
  const company = useMemo(() => (withDepartments ? buildDepartments(relay) : null), [withDepartments, relay]);
  const initial = useMemo(() => (empty ? { tasks: [], board: [] } : (company ?? build())), [empty, company]);
  // the departments of «У команды» (D-224): one unfolds at a time, its «Закрытые» by a tap
  const [openDept, setOpenDept] = useState<string | null>(null);
  const [closedShown, setClosedShown] = useState(false);
  // «Повторы» (D-148): the company's rules are fixtures here, not a query
  const [ruleList] = useState(() => (empty ? [] : rules()));
  const [tasks, setTasks] = useState<TaskWithPeople[]>(initial.tasks);
  const [board, setBoard] = useState<BoardTask[]>(initial.board);
  const now = useMemo(() => new Date(), []);
  // the server holds more closed tasks than the first page (D-130): «Показать ещё» brings
  // copies of the closed fixtures, a month older
  const [olderLeft, setOlderLeft] = useState(empty ? 0 : 24);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const closedNow = tasks.filter((task) => ["done", "revoked", "declined"].includes(task.status));
  const loadOlder = () => {
    setLoadingOlder(true);
    setTimeout(() => {
      const month = 30 * 86_400_000;
      const older = Array.from({ length: olderLeft }, (_, i) => {
        const base = closedNow[i % Math.max(1, closedNow.length)];
        const at = new Date(now.getTime() - month - i * 86_400_000).toISOString();
        return { ...base, id: `older-${i}`, title: `${base.title} (архив ${i + 1})`, closed_at: at, created_at: at, updated_at: at };
      });
      setTasks((list) => [...list, ...older]);
      setOlderLeft(0);
      setLoadingOlder(false);
    }, 600);
  };

  const patch = (taskId: string, change: Partial<TaskWithPeople>) => {
    setTasks((list) => list.map((task) => (task.id === taskId ? { ...task, ...change, updated_at: new Date().toISOString() } : task)));
    setBoard((list) => list.map((row) => (row.id === taskId ? { ...row, ...change } : row)));
  };
  const stamp = new Date().toISOString();

  const actions: TaskActions = {
    transition: ({ taskId, toStatus }) => {
      const extra: Partial<TaskWithPeople> =
        toStatus === "accepted"
          ? { accepted_at: stamp }
          : toStatus === "pending_review"
            ? { completed_at: stamp }
            : toStatus === "done" || toStatus === "declined"
              ? { closed_at: stamp }
              : {};
      patch(taskId, { status: toStatus, ...extra });
    },
    complete: ({ taskId }) => patch(taskId, { status: "pending_review", completed_at: stamp }),
    revoke: (taskId) => patch(taskId, { status: "revoked", closed_at: stamp }),
    sendNow: (taskId) => patch(taskId, { status: "sent", scheduled_send_at: stamp }),
    extend: ({ taskId, deadlineIso }) => patch(taskId, { deadline: deadlineIso }),
    reassign: ({ taskId, assigneeName }) => patch(taskId, { assignee: { full_name: assigneeName } }),
    edit: ({ taskId, title, body }) => patch(taskId, { title, body }),
    sendMessage: ({ taskId }) => setBoard((list) => list.map((row) => (row.id === taskId ? { ...row, question: null } : row))),
    remove: (taskId) => {
      setTasks((list) => list.filter((task) => task.id !== taskId));
      setBoard((list) => list.filter((row) => row.id !== taskId));
    },
    // «Выдать снова» (D-139): a fresh copy, handed out now
    reissue: ({ task, assigneeId, assigneeName, deadlineIso }) => {
      const copy: TaskWithPeople = {
        ...task,
        id: `${task.id}-again-${Date.now()}`,
        assignee_id: assigneeId,
        assignee: { full_name: assigneeName },
        status: "sent",
        deadline: deadlineIso,
        created_at: stamp,
        updated_at: stamp,
        accepted_at: null,
        completed_at: null,
        closed_at: null,
      };
      setTasks((list) => [copy, ...list]);
      toast(`Выдал снова: ${assigneeName.split(" ")[0]}`);
    },
    markRead: () => {},
    requestTime: ({ taskId, fromStatus, proposedIso, words }) => {
      if (fromStatus === "sent") patch(taskId, { status: "accepted", accepted_at: stamp });
      setBoard((list) =>
        list.map((row) =>
          row.id === taskId
            ? { ...row, time_request: { id: `${taskId}-t`, proposed: proposedIso, words: words ?? null, at: stamp, senderId: row.assignee_id } }
            : row,
        ),
      );
    },
    answerTime: ({ taskId, approve, proposedIso }) => {
      if (approve && proposedIso) patch(taskId, { deadline: proposedIso });
      setBoard((list) => list.map((row) => (row.id === taskId ? { ...row, time_request: null } : row)));
    },
    nudge: ({ taskId, name }) => {
      setBoard((list) => list.map((row) => (row.id === taskId ? { ...row, nudged_at: stamp } : row)));
      toast(name ? `Напомнил · ${name}` : "Напомнил");
    },
    busy: false,
  };

  // the holder's side of a department's work: Мади of «Продажи» reads «от Марата» (D-222)
  const holderId = company ? "u-madi" : "u-marat";
  const mine = company ? company.deptTasks.filter((task) => task.assignee_id === holderId) : tasks.filter((task) => task.assignee_id === holderId);
  // a department's hand-in with nobody heading the branch waits for the director (D-224), as `useOwnBoard` says it
  const vacant = useMemo(() => {
    if (!company) return undefined;
    const map = new Map<string, string>();
    // `away=1` (D-236): the head of «Стройка» is on vacation — its hand-ins and refusals wait for the director
    const people = company.people.map((person) => ({ id: person.id, is_active: true, availability: away && person.id === company.departments.find((d) => d.id === "dept-build")?.head_id ? "vacation" : "active" }));
    for (const row of board) {
      const department = company.departments.find((d) => d.id === row.department_id);
      if (!department || !awaitsDirector(row, company.departments, people)) continue;
      const head = awayHeadOf(row, company.departments, people);
      map.set(row.id, vacancyWords(departmentPath(department, company.departments), head ? { fullName: company.people.find((person) => person.id === head.id)?.full_name, away: head.away } : null));
    }
    return map;
  }, [company, board, away]);
  // a department is the work of its people (D-241): the director's own tasks to them, by their department,
  // and the department's own work without the subtasks of his tasks — as `useDirectorDepartments` reads it
  const places = new Map((company?.people ?? []).map((person) => [person.id, person.department_id]));
  const placeOf = (id: string) => places.get(id);
  const work = company ? workByDepartment([...tasks.filter((t) => t.department_id == null), ...company.deptTasks], placeOf) : new Map<string | null, TaskWithPeople[]>();
  const laneCounts = new Map<string, LaneFigures>();
  for (const [id, list] of work) if (id) laneCounts.set(id, laneFigures(list.filter((t) => t.department_id == null)));
  const openOf = (t: TaskWithPeople) => t.status !== "done" && t.status !== "revoked";
  const departments: DirectorDepartments | undefined = company
    ? {
        lines: departmentLines(company.departments, company.overview, company.people, laneCounts),
        stale: staleLine(company.overview, 2),
        openId: openDept,
        onOpen: (id) => {
          setOpenDept(id);
          setClosedShown(false);
        },
        tasks: openDept ? (work.get(openDept) ?? []).filter(openOf) : undefined,
        closedShown,
        onShowClosed: () => setClosedShown(true),
        closed: openDept && closedShown ? (work.get(openDept) ?? []).filter((t) => !openOf(t)) : undefined,
      }
    : undefined;

  return (
    <div className="app-shell flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-border/80 bg-bg px-4 py-2">
        <div className="mx-auto flex max-w-lg items-center gap-2 text-[13px]">
          <span className="font-display font-bold text-accent">/dev/tasks</span>
          <Link className={role === "director" ? "text-text" : "text-muted"} href="/dev/tasks?role=director">
            Директор
          </Link>
          <Link className={role === "employee" ? "text-text" : "text-muted"} href="/dev/tasks?role=employee">
            Сотрудник
          </Link>
          <Link className={empty ? "text-text" : "text-muted"} href={`/dev/tasks?role=${role}${empty ? "" : "&empty=1"}`}>
            Пусто
          </Link>
          <Link className={withDepartments ? "text-text" : "text-muted"} href={`/dev/tasks?role=${role}${withDepartments ? "" : "&departments=1"}`}>
            Отделы
          </Link>
        </div>
      </header>
      {role === "director" ? (
        <DirectorTasksView
          meId={DIRECTOR.id}
          companyId="company"
          rules={ruleList}
          tasks={tasks}
          board={board}
          actions={actions}
          now={now}
          onPurge={(done) => {
            setTasks((list) => list.filter((task) => !["done", "revoked", "declined"].includes(task.status)));
            setOlderLeft(0);
            done();
          }}
          closedPages={{ total: closedNow.length + olderLeft, loading: loadingOlder, onMore: loadOlder }}
          departments={departments}
          vacant={vacant}
        />
      ) : (
        <EmployeeTasksView
          meId={holderId}
          companyId="company"
          tasks={mine}
          board={board.filter((row) => row.assignee_id === holderId)}
          actions={actions}
          now={now}
        />
      )}
    </div>
  );
}
