"use client";

import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { PulseMark } from "@/components/brand/PulseMark";
import { HeaderPoints } from "@/components/HeaderPoints";
import { HeadHomeView, ownOf } from "@/components/home/head/HeadHome";
import { HeadHomeSkeleton } from "@/components/home/head/HeadHomeSkeleton";
import type { HomeLook } from "@/components/home/kit/look";
import { TabBar } from "@/components/TabBar";
import { toast } from "@/components/ui/Toast";
import { dailyReportKeys } from "@/lib/daily-report/queries";
import { todayYmd } from "@/lib/datetime/calendar";
import { headTodayKeys } from "@/lib/desk/head-today-queries";
import { setCompanyNames, shortName } from "@/lib/people/names";
import { etherKeys } from "@/lib/ether/queries";
import { departmentKeys } from "@/lib/people/org-queries";
import { peopleKeys } from "@/lib/people/queries";
import { rosterKey } from "@/lib/people/roster";
import { writeMarks } from "@/lib/setup/marks";
import type { BoardTask } from "@/lib/pulse/board";
import { useDelegatingStore } from "@/lib/tasks/delegating";
import type { TaskActions } from "@/lib/tasks/mutations";
import { departmentTaskKeys } from "@/lib/tasks/department-queries";
import { taskKeys, type TaskWithPeople } from "@/lib/tasks/queries";
import type { TaskStatus } from "@/lib/tasks/status-text";
import { firstNameOf, initialsOf } from "@/lib/text/normalize";
import { useHydrated } from "@/lib/useHydrated";

import { CASE_CAPTION, HEAD_HOME_CASES, headDay, type HeadDay, type HeadHomeCase } from "./fixtures";
import { shimNetwork } from "./shim";

/**
 * A head's home (D-264) on a made-up day: the very view of `/feed` (`HeadHomeView`) from fixtures.
 * The keys work in memory — a decided card leaves, «Напомнить» answers — and nothing is read from the
 * database or written to it. The cache is the sandbox's own and is not kept on the phone, so a made-up
 * head or order never shows up on the real screens of whoever opened this page. The screen stands
 * in the app's own shell — the brand bar over it, the tab bar under it — so its first screen here is
 * the first screen of the phone. `bare` — without the strip of cases, for a screenshot; `points=0` —
 * the company does not play; «+ пришло» sends in a
 * piece of work to accept, as a colleague's phone would («+ пришло 3» — three in one read), «+ своё» —
 * an order of his own from the director.
 */
export function HomeHeadSandbox(props: { which: HeadHomeCase; bare: boolean; points: boolean; evening?: boolean; /** how the screen is dressed (`&look=calm`, `kit/look`) */ look?: HomeLook }) {
  // the fixtures are said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox {...props} /> : null;
}

const UNDO = { action: { label: "Отменить", onClick: () => {} }, lifetimeMs: 5_400, windowMs: 5_000 };

/**
 * The actions in memory: what a press would write is written to the sandbox's own rows. `moveOwn` —
 * his own order a press moves with the subtask (`alsoMove`: «Принять» of a subtask hands the order in
 * to the director, D-269), written to the lists his own cards read.
 */
function memoryActions(patch: (taskId: string, change: Partial<BoardTask>) => void, nameOf: (taskId: string) => string, titleOf: (taskId: string) => string, moveOwn: (taskId: string, status: TaskStatus) => void): TaskActions {
  const stamp = () => new Date().toISOString();
  return {
    transition: ({ taskId, toStatus, undo, alsoMove }) => {
      patch(taskId, { status: toStatus, ...(toStatus === "done" ? { closed_at: stamp() } : {}) });
      if (alsoMove) moveOwn(alsoMove.taskId, alsoMove.status);
      // the real one waits out «Отменить» (D-139) and names the task: here the toast says the same
      const said = undo ?? (toStatus === "done" ? `Принято · ${titleOf(taskId)}` : undefined);
      if (said) toast(said, UNDO);
    },
    complete: ({ taskId }) => patch(taskId, { status: "pending_review", completed_at: stamp() }),
    revoke: (taskId) => patch(taskId, { status: "revoked", closed_at: stamp() }),
    sendNow: () => {},
    extend: ({ taskId, deadlineIso }) => patch(taskId, { deadline: deadlineIso }),
    reassign: ({ taskId }) => patch(taskId, { status: "revoked", closed_at: stamp() }),
    edit: () => {},
    sendMessage: ({ taskId }) => patch(taskId, { question: null }),
    remove: () => {},
    reissue: () => {},
    markRead: () => {},
    requestTime: () => {},
    answerTime: ({ taskId }) => patch(taskId, { time_request: null }),
    nudge: ({ taskId }) => {
      patch(taskId, { nudged_at: stamp() });
      toast(`Напомнил · ${nameOf(taskId)}`);
    },
    delegate: ({ taskId, assigneeName }) => {
      patch(taskId, { status: "accepted" });
      toast(`Делегировал · ${shortName(assigneeName)}`, UNDO);
    },
    pass: () => {},
    busy: false,
  };
}

type World = { now: Date; day: HeadDay; client: QueryClient };

/** The world of the case on screen. A case is opened by a full load, so one page holds one. */
let made: { key: string; world: World } | null = null;

/** The cache of the day on screen — for the sandbox that opens one of its tasks on the next route (`/dev/home-task`). */
export const headWorldClient = (): QueryClient | null => made?.world.client ?? null;

function makeWorld(which: HeadHomeCase, points: boolean, evening: boolean): World {
  // strict mode runs a state initialiser twice and keeps the first answer: one world a case
  const key = `${which}:${points}:${evening}`;
  if (made?.key === key) return made.world;
  const now = new Date();
  const day = headDay(which, now.getTime());
  const { company } = day;
  // `evening`: his own day as `my_daily_report` hands it, the report not in — asked from 17:00 by the clock
  const ymd = todayYmd(now);
  const report = evening ? { date: ymd, today: true, workday: true, holiday: false, enabled: true, report: null, tasks: [], suggest: { arrived_at: `${ymd}T09:00:00+05:00`, left_at: now.toISOString() }, points: { enabled: points, reward: 1, penalty: 0 } } : null;
  // before anything reads: the blocks mounted as they are ask the network by themselves
  shimNetwork({ me: company.me, people: company.people, departments: company.departments, report });
  // «Подключение» opens by itself on a phone's first sign-in (D-190): this one has seen it
  writeMarks(company.me.userId, { seen: now.toISOString() });
  // namesakes are told apart against the company's names, as the app's shell does it (D-146)
  setCompanyNames(company.people.map((person) => person.full_name));
  // the sandbox's own cache: the app's one is kept on the phone (D-127), and a made-up head must not be
  const client = new QueryClient({
    defaultOptions: {
      queries: { staleTime: Infinity, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false },
      mutations: { networkMode: "offlineFirst", retry: false },
    },
  });
  // what the sheets and the employee's blocks read by themselves is answered from the cache up front
  client.setQueryData(taskKeys.me(), company.me);
  client.setQueryData(peopleKeys.all, company.people);
  client.setQueryData(rosterKey, company.people.map(({ id, full_name, position, avatar_url, role, aliases }) => ({ id, full_name, position, avatar_url, role, aliases })));
  client.setQueryData(departmentKeys.all, company.departments);
  client.setQueryData(taskKeys.mine(company.me.userId), day.own);
  // the employee's blocks read the board of his own rows and the department's work by themselves
  client.setQueryData(taskKeys.board(), day.own);
  const sorted = (ids: ReadonlySet<string>) => [...ids].sort();
  client.setQueryData(departmentTaskKeys.head(company.me.userId, `${sorted(company.reach.departments).join(",")}|${sorted(company.reach.people).join(",")}`), day.rows);
  client.setQueryData(etherKeys.feed, day.announcements);
  client.setQueryData(dailyReportKeys.teamDay(ymd), day.teamDay);
  client.setQueryData(headTodayKeys.reach, day.unreached);
  if (points) client.setQueryData(headTodayKeys.rating, day.rating);
  if (report) client.setQueryData(dailyReportKeys.myDay(), report);
  made = { key, world: { now, day, client } };
  return made.world;
}

function Sandbox(props: { which: HeadHomeCase; bare: boolean; points: boolean; evening?: boolean; look?: HomeLook }) {
  const [world] = useState(() => makeWorld(props.which, props.points, props.evening === true));
  return (
    <QueryClientProvider client={world.client}>
      <Screen {...props} world={world} />
    </QueryClientProvider>
  );
}

function Screen({ which, bare, points, look, world: { now, day } }: { which: HeadHomeCase; bare: boolean; points: boolean; look?: HomeLook; world: World }) {
  const side = useMemo(() => ownOf(day.company.me), [day]);
  // his own orders as the cache holds them: a key pressed on his own card («Принял») is counted at once
  const own = useQuery({ queryKey: taskKeys.mine(day.company.me.userId), queryFn: () => day.own, staleTime: Infinity }).data ?? day.own;
  const [rows, setRows] = useState<BoardTask[]>(day.rows);
  const [reminded, setReminded] = useState<ReadonlySet<string>>(() => new Set());
  // everybody who still owed today's report has handed it in: the ring of «Отчёты за день» closes
  const [reportsIn, setReportsIn] = useState(false);
  const patch = (taskId: string, change: Partial<BoardTask>) => setRows((list) => list.map((row) => (row.id === taskId ? { ...row, ...change } : row)));
  const client = useQueryClient();
  const actions = useMemo(
    () =>
      memoryActions(
        patch,
        (taskId) => shortName(day.rows.find((row) => row.id === taskId)?.assignee?.full_name),
        (taskId) => day.rows.find((row) => row.id === taskId)?.title ?? "",
        (taskId, status) => {
          const move = (list: TaskWithPeople[] | undefined) => list?.map((task) => (task.id === taskId ? { ...task, status, completed_at: new Date().toISOString() } : task));
          client.setQueryData<TaskWithPeople[]>(taskKeys.mine(day.company.me.userId), move);
          client.setQueryData<TaskWithPeople[]>(taskKeys.board(), move);
        },
      ),
    // the sandbox's patch and cache are one for its life
    [day, client],
  );
  // «Делегировать» on his own card goes to the network: the shim says so, and the server's subtask is
  // made here — it lands in the department's rows before the press is settled, as the real read lands it
  useEffect(() => {
    const made = (event: Event) => {
      const { taskId, assigneeId } = (event as CustomEvent<{ taskId: string; assigneeId: string }>).detail;
      const order = client.getQueryData<TaskWithPeople[]>(taskKeys.mine(day.company.me.userId))?.find((task) => task.id === taskId);
      const person = day.company.people.find((one) => one.id === assigneeId);
      if (!order || !person) return;
      const stamp = new Date().toISOString();
      const sub = {
        ...(day.rows[0] ?? {}),
        ...order,
        id: `5e00000d-0000-4000-8000-${taskId.slice(-12)}`,
        author_id: day.company.me.userId,
        assignee_id: assigneeId,
        department_id: day.company.department?.id ?? null,
        delegated_from: taskId,
        status: "sent",
        accepted_at: null,
        completed_at: null,
        created_at: stamp,
        updated_at: stamp,
        assignee: { full_name: person.full_name },
        author: { full_name: day.company.me.fullName },
        last_message: null,
        above_status: null,
        above_lane: null,
      } as unknown as BoardTask;
      setRows((list) => (list.some((row) => row.id === sub.id) ? list : [sub, ...list]));
    };
    window.addEventListener("home-head:delegated", made);
    return () => window.removeEventListener("home-head:delegated", made);
  }, [client, day]);
  // what the store holds while the press is on its way — for the smoke to see the window as it is
  const passing = useDelegatingStore((state) => Object.keys(state.byTask).length);
  const teamDay = useMemo(() => {
    const rows = day.teamDay.rows.map((row) => (reminded.has(row.user_id) ? { ...row, reminded: { at: now.toISOString(), by: "manager" as const, by_id: day.company.me.userId, sent_at: null, seen_at: null } } : row));
    if (!reportsIn) return { ...day.teamDay, rows };
    const owed = (state: string) => state === "pending" || state === "missed";
    const totals = { ...day.teamDay.totals, submitted: day.teamDay.totals.submitted + day.teamDay.totals.pending + day.teamDay.totals.missed, pending: 0, missed: 0 };
    return { ...day.teamDay, totals, rows: rows.map((row) => (owed(row.state) ? { ...row, state: "submitted" as const } : row)) };
  }, [day, reminded, now, reportsIn]);
  const { company } = day;
  const [ownSent, setOwnSent] = useState(0);
  /** The director gives him an order of his own: it lands in the cache his own blocks read, as the live socket would land it. */
  const arriveOwn = () => {
    const like = day.own[0];
    if (!like) return;
    const stamp = new Date().toISOString();
    const order = { ...like, id: `5e00000f-0000-4000-8000-${String(ownSent + 1).padStart(12, "0")}`, title: "Согласовать смету с подрядчиком", status: "sent", accepted_at: null, created_at: stamp, updated_at: stamp, last_message: null } as TaskWithPeople;
    setOwnSent(ownSent + 1);
    client.setQueryData<TaskWithPeople[]>(taskKeys.board(), (rows) => [order, ...(rows ?? [])]);
    client.setQueryData<TaskWithPeople[]>(taskKeys.mine(company.me.userId), (rows) => [order, ...(rows ?? [])]);
  };

  /**
   * Colleagues hand work in: the first tasks in work become «на проверке», as their phones would do it.
   * `count` of them in one read — a heap: said once, felt once. Read off the rows of the moment, so
   * presses that follow one another closely take a task each.
   */
  const arrive = (count = 1) =>
    setRows((list) => {
      const targets = list.filter((row) => row.status === "accepted" && row.author_id === company.me.userId && !row.question && !row.time_request && new Date(row.deadline ?? 0).getTime() > now.getTime()).slice(0, count);
      const ids = new Set(targets.map((row) => row.id));
      return list.map((row) => (ids.has(row.id) ? { ...row, status: "pending_review", last_message: { id: `in-${row.id}`, content: "Сделал, посмотрите", type: "text", sender_id: row.assignee_id, seq: 9, created_at: new Date().toISOString() } } : row));
    });

  return (
    <div className="app-shell flex min-h-dvh flex-col" data-case={which} data-passing={passing}>
      {bare ? null : (
        <header className="sticky top-0 z-10 border-b border-border/80 bg-bg px-4 py-2" data-testid="sandbox-cases">
          <div className="no-bar flex items-center gap-2 overflow-x-auto whitespace-nowrap text-[13px]">
            <span className="font-display font-bold text-accent">/dev/home-head</span>
            {HEAD_HOME_CASES.map((name) => (
              <a key={name} className={name === which ? "text-accent" : "text-muted"} href={`?case=${name}${points ? "" : "&points=0"}${look === "calm" ? "&look=calm" : ""}`}>
                {name}
              </a>
            ))}
            <a className="text-accent" href={`?case=${which}${points ? "" : "&points=0"}${look === "calm" ? "" : "&look=calm"}`} data-testid="sandbox-look">
              {look === "calm" ? "→ вид «как сейчас»" : "→ плоский вид"}
            </a>
            <a className="text-accent" href={`/dev/home-looks?who=head&case=${which}`}>
              два вида рядом
            </a>
            <button type="button" className="rounded-[8px] bg-surface-2 px-2 py-1 text-text" onClick={() => arrive()} data-testid="sandbox-arrive">
              + пришло
            </button>
            <button type="button" className="rounded-[8px] bg-surface-2 px-2 py-1 text-text" onClick={() => arrive(3)} data-testid="sandbox-arrive-3">
              + пришло 3
            </button>
            <button type="button" className="rounded-[8px] bg-surface-2 px-2 py-1 text-text" onClick={arriveOwn} data-testid="sandbox-arrive-own">
              + своё
            </button>
            <button type="button" className="rounded-[8px] bg-surface-2 px-2 py-1 text-text" onClick={() => setReportsIn(true)} data-testid="sandbox-reports-in">
              отчёты сданы
            </button>
          </div>
          <p className="pt-1 text-[12px] leading-4 text-muted">{CASE_CAPTION[which]}</p>
        </header>
      )}
      {/* a screenshot without the strip still needs the hand that sends work in */}
      {bare ? (
        <>
          <button type="button" className="sr-only" onClick={() => arrive()} data-testid="sandbox-arrive" />
          <button type="button" className="sr-only" onClick={() => arrive(3)} data-testid="sandbox-arrive-3" />
          <button type="button" className="sr-only" onClick={arriveOwn} data-testid="sandbox-arrive-own" />
          <button type="button" className="sr-only" onClick={() => setReportsIn(true)} data-testid="sandbox-reports-in" />
        </>
      ) : null}
      {/* the brand bar of the home tab, as `AppHeader` draws it for the team */}
      <header className="border-b border-transparent px-4" style={{ paddingTop: 8, paddingBottom: 8 }} data-testid="sandbox-brand">
        <div className="mx-auto grid max-w-lg grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="ml-1.5 flex translate-y-[2px] justify-self-start">
            <PulseMark />
          </div>
          <span />
          <span className="flex shrink-0 items-center gap-2 justify-self-end">
            <span className="flex min-w-0 flex-col items-end whitespace-nowrap">
              <span className="max-w-[110px] truncate text-[13px] leading-4 text-muted">{firstNameOf(company.me.fullName)}</span>
              {points ? <HeaderPoints userId={company.me.userId} /> : null}
            </span>
            <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold text-bg" style={{ background: "linear-gradient(135deg, var(--accent), #1FA88F)" }}>
              {initialsOf(company.me.fullName)}
            </span>
          </span>
        </div>
      </header>
      {which === "loading" ? (
        <HeadHomeSkeleton />
      ) : (
        <HeadHomeView
          me={company.me}
          department={company.department}
          branch={company.branch}
          reach={company.reach}
          tree={day.tree}
          rows={rows}
          own={own}
          staff={company.people}
          departments={company.departments}
          actions={actions}
          now={now}
          unreached={day.unreached}
          rating={points ? day.rating : undefined}
          reportsDay={teamDay}
          onRemindReports={(userIds) => {
            setReminded((was) => new Set([...was, ...userIds]));
            toast(`Напомнил · ${userIds.length}`);
          }}
          side={side}
          look={look}
        />
      )}
      {/* the team's tab bar, as a head's phone carries it: «Отчёт» is on it while the company keeps reports */}
      <TabBar role="employee" reports />
    </div>
  );
}
