"use client";

import { CalendarClock, ConciergeBell, Megaphone, MessageSquareText, Trophy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, type MouseEvent, type ReactNode } from "react";

import { useDeskParams } from "@/components/desk/DeskAddress";
import { useDeskScope } from "@/components/desk/DeskScope";
import { taggedActions, useDirectorBoard, usePanelFlow, writeParams } from "@/components/desk/tasks/flow";
import { FailedScreen, LoadFailure, LoadNote } from "@/components/desk/tasks/LoadState";
import { DESK_NEW_TASK, momentAct, type MomentCounter } from "@/components/desk/tasks/MomentBar";
import { pressTaskKey } from "@/components/desk/tasks/taskKeys";
import { TaskPanel } from "@/components/desk/tasks/TaskPanel";
import { useCallFirst } from "@/components/desk/tasks/RowMoves";
import { useRowActs } from "@/components/desk/tasks/useRowActs";
import { useScreenKeys } from "@/components/desk/team/keys";
import { usePersonMoves } from "@/components/desk/team/PersonMoves";
import { InPanel, useDeskPanel } from "@/components/desk/ui/DeskPanel";
import { useContextMenu, type MenuItem } from "@/components/desk/ui/Menu";
import { DeskPage, PageTitle } from "@/components/desk/ui/PageTitle";
import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import { formatNum } from "@/lib/desk/format";
import { Bone } from "@/components/ui/Skeleton";
import { isOver, nextEvent, ymdOfEvent } from "@/lib/calendar/agenda";
import { useCalendar, type CalendarEvent } from "@/lib/calendar/queries";
import { aqtobeDay, humanAqtobe } from "@/lib/ai/time";
import { useTeamDailyReportDay } from "@/lib/daily-report/queries";
import { todayYmd } from "@/lib/datetime/calendar";
import { announcementOfLine } from "@/lib/desk/ether";
import { messagesOf, topOf } from "@/lib/desk/home";
import { useSecretaries } from "@/lib/errands/queries";
import { useRating } from "@/lib/points/queries";
import { useDraftTasks } from "@/lib/desk/drafts";
import { untilLine } from "@/lib/errands/scene";
import { cursorStep, disputeLines, extrasWord, loadStateOf, matchesDue, orderLines, personNow, rowKeys, rowMoves, worstLoad, type LoadState, type Move, type QueryView } from "@/lib/desk/tasks";
import { alarmLoad, loadColor, useTeamLoads, useTeamWork } from "@/lib/people/loads";
import { shortName, useNamesKey } from "@/lib/people/names";
import { isTeamMember, usePeople, type Person } from "@/lib/people/queries";
import { absenceOf } from "@/lib/people/team";
import { useOpenDisputes, useResolveDispute } from "@/lib/points/game";
import type { BoardTask } from "@/lib/pulse/board";
import { HELD_STATUS, hasUnread } from "@/lib/pulse/board";
import { greeting, quietLine } from "@/lib/pulse/briefing";
import { lookOf } from "@/lib/idle/look";
import { tasksOf } from "@/lib/idle/people";
import { useComposeStore } from "@/lib/store/compose";
import { usePushHealth } from "@/lib/push/health-query";
import { ordersWaiting } from "@/lib/shop/format";
import { useOrders, useSetOrderStatus } from "@/lib/shop/queries";
import { queueOf, type DeskItem } from "@/lib/tasks/desk";
import { isDepartmentTask } from "@/lib/tasks/department";
import { STALE_HREF } from "@/lib/desk/departments";
import { useDeskDepartments, useDeskOwnBoard } from "@/components/desk/tasks/useDeskDepartments";
import { noPushIds, type AttentionReason } from "@/lib/tasks/attention";
import { BLIND_NUDGE_HINT } from "@/lib/tasks/reasons";
import { useTaskActions } from "@/lib/tasks/mutations";
import { directorScreen, directorTabOf } from "@/lib/tasks/overview";
import { sortByUrgency, useMe, useSentTasks, type Me, type TaskWithPeople } from "@/lib/tasks/queries";
import { useRemindersToday } from "@/lib/notes/reminders";
import { isOverdue } from "@/lib/tasks/status-text";
import type { TvEvent } from "@/lib/tv/feed";
import { useTvDay } from "@/lib/tv/queries";
import { useHydrated } from "@/lib/useHydrated";
import { useNow } from "@/lib/useNow";
import { useAnswerVisit } from "@/lib/visits/mutations";
import { useVisits, type Visit, type VisitAnswer } from "@/lib/visits/queries";
import { awaitingDirector, unreadMessages } from "@/lib/visits/text";

import { addressOf } from "@/components/desk/team/shared";

import { DayAgenda, agendaOf } from "./day/DayAgenda";
import { DayEther, useDayEther } from "./day/DayEther";
import { DayFeed } from "./day/DayFeed";
import { DayLine } from "./day/DayLine";
import { ReportsFailedTile, ReportsTile, WeekTile } from "./day/DayFigures";
import { DayMessages } from "./day/DayMessages";
import { DayPult } from "./day/DayPult";
import { DayColumn, type DaySlot } from "./day/DayColumn";
import { Card, Folded, Ghost, Head } from "./day/kit";
import { DayMoment } from "./day/DayMoment";
import { DayNext, doorHolds, nextUp, restOfDay, standingNext } from "./day/DayNext";
import { meetingNow } from "./day/NowBand";
import { BlockLink, RowsBone } from "./home/parts";
import { LaunchBone, LaunchChecklist, useLaunchGate } from "./LaunchChecklist";
import { PeopleBone, PeopleNow, PersonHome, PersonWindow, type PersonRow } from "./PeopleNow";
import { Attention, Decisions, JustSent, Overdue, Working, reportWord, type ExtraDecision } from "./TodayParts";

/** The verdict's reasons «Требует внимания» lists; the decisions and the late ones have blocks of their own. */
const WATCHED: ReadonlySet<AttentionReason> = new Set(["no_push", "unaccepted", "soon"]);

/** How many decisions stand on the screen before «…ещё N — разобрать по одной». */
const DECISIONS_SHOWN = 6;
/** «В работе» shows this many of the team's tasks, the nearest deadlines first; the rest are a way into «Задачи». */
const WORKING_SHOWN = 8;
/** «Только что отправлено» — the director's own tasks of the last half hour, at most this many. */
const JUST_SENT_MS = 30 * 60_000;
const JUST_SENT_SHOWN = 3;
/** Where a dispute and an order are decided in full: words to the person, a cancelled order. */
const DISPUTES_HREF = "/desk/rating?view=disputes";
const ORDERS_HREF = "/desk/shop";

/** The page under its title: the title's own row, then the grid of the day (D-250, day/DayColumn.tsx). */
const COLUMN = "flex w-full min-w-0 flex-col gap-5";

/** A card of the frame: its head's line and rows of the block's own height. */
function CardBone({ rows, height = 35, wide = "64%", minHeight }: { rows: number; height?: number; wide?: string; minHeight?: number }) {
  return (
    <div className="day-card" style={minHeight ? { minHeight } : undefined}>
      <div className="flex h-7 items-center">
        <Bone h={12} w="34%" />
      </div>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center" style={{ height }}>
          <Bone h={14} w={wide} />
        </div>
      ))}
    </div>
  );
}

/**
 * The frame while the first data lands (D-122): the page's own grid — the line, the band's cells,
 * the first card of each column — so nothing changes place when the day arrives. `pult` false — a
 * head's day, which has no keypad.
 */
export function TodaySkeleton({ pult = true }: { pult?: boolean } = {}) {
  return (
    <DeskPage width="full">
      <div className={COLUMN}>
        {/* the date line's room is kept: the head does not move when the day lands */}
        <PageTitle title="Сегодня" state={{ text: " " }} />
        <div className="@container">
          {/* SkeletonGroup's own frame, with the grid's switch on it */}
          <div className="skeleton day-side" aria-hidden aria-busy="true" data-grow="" data-pult={pult ? undefined : "none"}>
            <div className="day-cell" data-area="line">
              <div className="day-card" style={{ minHeight: 76 }}>
                <div className="flex h-7 items-center">
                  <Bone h={12} w={120} />
                </div>
                <Bone h={2} w="100%" />
              </div>
            </div>
            <div className="day-cell" data-area="moment">
              <div className="day-card">
                <div className="flex h-[72px] items-center gap-4">
                  <Bone h={56} w={44} />
                  <Bone h={20} w="56%" />
                </div>
                <div className="mt-auto flex h-14 items-center gap-2">
                  <Bone h={48} w="100%" />
                </div>
              </div>
            </div>
            {pult ? (
              <div className="day-cell" data-area="pult">
                <CardBone rows={2} height={56} wide="100%" />
              </div>
            ) : null}
            <div className="day-cell" data-area="next">
              <CardBone rows={2} height={44} wide="70%" />
            </div>
            <div className="day-stack" data-area="work">
              <CardBone rows={3} height={44} />
            </div>
            <div className="day-stack" data-area="people">
              <div className="day-card">
                <div className="flex h-7 items-center">
                  <Bone h={12} w="22%" />
                </div>
                <PeopleBone />
              </div>
            </div>
            <div className="day-stack" data-area="day">
              <CardBone rows={2} wide="70%" />
              <CardBone rows={3} wide="60%" />
            </div>
          </div>
        </div>
      </div>
    </DeskPage>
  );
}

/**
 * «Сегодня» (D-154) — the director's home on the desk: what the moment is about and the move it
 * asks for as one total, then the work — the decisions waiting with their buttons at hand, the
 * late tasks with «Напомнить», the team now with the trouble first — and on the right the day
 * around it: the meetings, the reception, the company's last moves, the day's reports. J/K walk the
 * decisions and the late ones in the order they stand on the sheet. Every number is the
 * phone's own query; a task and a person open as windows over the page (D-252). A failed load is
 * said for what it is: no tasks — the screen's failure with «Повторить», never a green «всё
 * закрыто»; no queue — the same in the hero's and the decisions' place; any other block — a quiet
 * line in that block; a copy that could not be refreshed stays with the time it missed.
 */
export function TodayScreen() {
  useNamesKey();
  const me = useMe();
  const tasks = useSentTasks(me.data?.userId);
  // the company's board for the circles; `own` — what may count and alarm (CONTRACT §4), a vacant
  // branch's hand-in included (`useDeskOwnBoard`, D-224)
  const { board, own, vacant } = useDeskOwnBoard(me.data);
  const { pointsEnabled } = useDeskScope();
  const taskLoad = loadStateOf(tasks);
  const boardLoad = loadStateOf(board);
  const load = worstLoad([taskLoad, boardLoad]);
  const retry = () => {
    void tasks.refetch();
    void board.refetch();
  };
  const busy = tasks.isFetching || board.isFetching;
  // a start with no network pauses the queries before this boundary hydrates: the first render stays the server's skeleton
  const hydrated = useHydrated();
  if (!hydrated || me.isPending || !me.data || load.kind === "loading") return <TodaySkeleton />;
  if (taskLoad.kind === "failed") return <FailedScreen title="Сегодня" what="задачи" offline={taskLoad.offline} busy={busy} onRetry={retry} />;
  const view = (orders: OrdersQuery | null) => (
    <TodayView me={me.data as Me} all={tasks.data ?? []} board={board.data ?? []} own={own ?? NO_BOARD} vacant={vacant} load={load} boardLoad={boardLoad} busy={busy} onRetry={retry} orders={orders} />
  );
  // orders are read only where the points game is on: `useOrders` knows no switch of its own
  return pointsEnabled ? <WithOrders>{view}</WithOrders> : view(null);
}

type OrdersQuery = ReturnType<typeof useOrders>;

const NO_BOARD: BoardTask[] = [];
const NO_EVENTS: CalendarEvent[] = [];
const NO_FEED: TvEvent[] = [];

function WithOrders({ children }: { children: (orders: OrdersQuery) => ReactNode }) {
  return children(useOrders());
}

function TodayView({
  me,
  all,
  board,
  own,
  vacant,
  load,
  boardLoad,
  busy,
  onRetry,
  orders,
}: {
  me: Me;
  all: readonly TaskWithPeople[];
  /** the company's board: the circles show all of a person's work */
  board: readonly BoardTask[];
  /** the board as the director hears it — his own lane (`useDeskOwnBoard`, CONTRACT §4) */
  own: readonly BoardTask[];
  /** a department's hand-in with no head all the way up: it waits for him like his own (D-224) */
  vacant: readonly BoardTask[];
  /** the tasks and the queue together: the note over the screen */
  load: LoadState;
  boardLoad: LoadState;
  busy: boolean;
  onRetry: () => void;
  /** null — the points game is off in this company */
  orders: OrdersQuery | null;
}) {
  const router = useRouter();
  const params = useDeskParams();
  const now = useNow();
  const actions = useTaskActions(me);
  const { pointsEnabled } = useDeskScope();
  const people = usePeople();
  const loads = useTeamLoads();
  const teamWork = useTeamWork();
  const health = usePushHealth();
  const today = todayYmd(now);
  const reports = useTeamDailyReportDay(today, me.companyId);
  const calendar = useCalendar();
  const visits = useVisits();
  // the whole day of the company, not the wall's last few (D-235)
  const feed = useTvDay(aqtobeDay(now));
  const air = useDayEther(now);
  const answerVisit = useAnswerVisit();
  const disputes = useOpenDisputes(pointsEnabled);
  const resolve = useResolveDispute();
  const setOrderStatus = useSetOrderStatus();
  const drafts = useDraftTasks(me.userId);
  // a company nobody has worked in yet sees what to do next, not an empty «всё закрыто» (И-77)
  const launch = useLaunchGate(me.companyId, all);
  const launching = launch.state !== "off";

  const openId = params.get("id");
  // the person open (`?p=`): the phone's circle of people opened on the home — their card is a window
  // over the page (D-164, D-252); a task opened from it (`?id=`, `?p=` kept) opens over it and,
  // closed, gives the card back
  const personId = params.get("p");
  const [focus, setFocus] = useState<string | null>(null);
  // E or «Изменить…» on a row: the task's panel opens in its form (D-203)
  const [editFor, setEditFor] = useState<string | null>(null);
  // the panel shows another task or person in place (D-184)
  const openTask = useCallback((id: string) => writeParams({ id }, { type: "desk-pick" }), []);
  const closeTask = useCallback(() => writeParams({ id: null }), []);
  const openPerson = useCallback((id: string) => writeParams({ p: id, id: null }, { type: "desk-pick" }), []);
  const closePerson = useCallback(() => writeParams({ p: null }), []);

  /* ---- the moment: the same numbers as «Задачи» ---- */
  // his own, and a vacant branch's hand-in that waits for him: the moment counts both (D-224)
  const hears = useMemo(() => (vacant.length > 0 ? [...all, ...vacant.filter((task) => !all.some((one) => one.id === task.id))] : all), [all, vacant]);
  const { boardById, reasons } = useDirectorBoard(board, hears, me.userId, now);
  // one verdict for every screen of the director (lib/tasks/attention.ts, D-194): an order lying
  // untaken, a holder whose pushes do not reach — the moment says it, never «по плану»
  const noPush = useMemo(() => noPushIds(health.data), [health.data]);
  const reach = useCallFirst();
  const screen = useMemo(() => directorScreen(hears, reasons, now, { noPush }), [hears, reasons, now, noPush]);
  // what needs him besides the decisions and the late ones: they have blocks of their own
  const watch = useMemo(
    () =>
      (screen.attention?.items ?? []).flatMap((item) => {
        if (!WATCHED.has(item.reason)) return [];
        const task = boardById.get(item.id);
        return task ? [{ task, reason: item.reason }] : [];
      }),
    [screen.attention, boardById],
  );
  const open = useMemo(() => all.filter((task) => directorTabOf(task, reasons.get(task.id) ?? null) !== "closed"), [all, reasons]);
  const dueToday = useMemo(() => open.filter((task) => matchesDue(task, "today", now)), [open, now]);
  const counts = {
    // taken work only: an order nobody has accepted is no «в работе», and never green (D-194)
    working: open.filter((task) => !reasons.has(task.id) && task.status !== "sent" && task.status !== HELD_STATUS).length,
    untaken: open.filter((task) => !reasons.has(task.id) && task.status === "sent").length,
    today: dueToday.length,
    overdue: open.filter((task) => isOverdue(task, now)).length,
    held: all.filter((task) => task.status === HELD_STATUS).length,
  };
  const todayTab = dueToday.some((task) => reasons.has(task.id)) ? "yours" : "working";
  // «В работе» (D-251): the same tasks the counter counts — taken, not waiting for him, not held —
  // the nearest deadline first, the undated last
  const working = useMemo(() => {
    const sorted = sortByUrgency(open.filter((task) => !reasons.has(task.id) && task.status !== "sent" && task.status !== HELD_STATUS), now);
    // «срочно» without a deadline stands first: the undated end of the row may be cut
    const urgent = (task: TaskWithPeople) => !task.deadline && task.priority === "high";
    return [...sorted.filter(urgent), ...sorted.filter((task) => !urgent(task))];
  }, [open, reasons, now]);
  const counters: MomentCounter[] = [
    { key: "working", label: "В работе", value: counts.working, href: "/desk/tasks?tab=working" },
    ...(counts.untaken > 0 ? [{ key: "untaken", label: "Не приняты", value: counts.untaken, href: "/desk/tasks?tab=working&status=sent" }] : []),
    { key: "today", label: "Сегодня", value: counts.today, href: `/desk/tasks?tab=${todayTab}&due=today` },
    { key: "overdue", label: "Просрочено", value: counts.overdue, href: "/desk/tasks?tab=yours&due=overdue" },
    { key: "held", label: "Отложены", value: counts.held, href: `/desk/tasks?tab=working&status=${HELD_STATUS}` },
  ];

  /* ---- the queue: the decisions, and the late ones apart ---- */
  // the board holds the company; what waits on the director is his own lane (CONTRACT §4): a
  // department's hand-in, refusal or late task is its head's, seen in «Задачи → Отделы»
  const queue = useMemo(() => queueOf(own, now), [own, now]);
  // the one exception to the quiet: a department's task late past the company's threshold (D-224)
  const departments = useDeskDepartments();
  const decisions = useMemo(() => queue.filter((item) => item.reason !== "overdue"), [queue]);
  const late = useMemo(() => queue.filter((item) => item.reason === "overdue"), [queue]);
  const ids = useMemo(() => [...decisions.slice(0, DECISIONS_SHOWN), ...late].map((item) => item.task.id), [decisions, late]);
  const flow = usePanelFlow(ids, openId, openTask);

  const reply = (task: { id: string }) => {
    setFocus(task.id);
    openTask(task.id);
  };
  const acts = useRowActs({
    actions,
    mark: flow.mark,
    tasks: board,
    rowOf: (id) => boardById.get(id),
    now,
    companyId: me.companyId,
    openId,
    openTask,
    closeTask,
    onReply: reply,
    onEdit: (task) => {
      setEditFor(task.id);
      openTask(task.id);
    },
  });
  const context = useContextMenu();
  const menuOf = (item: DeskItem) => acts.menu(item.task, { onOpenRow: () => openTask(item.task.id) });

  /* ---- the keyboard's cursor over the decisions and the late ones (J/K), the panel following it when open ---- */
  const [cursorRaw, setCursor] = useState<string | null>(null);
  const cursor = openId && ids.includes(openId) ? openId : cursorRaw && ids.includes(cursorRaw) ? cursorRaw : null;
  const itemOf = (id: string | null) => (id ? [...decisions, ...late].find((item) => item.task.id === id) : undefined);

  // the row's moves: the letters show on the row under the cursor; the hint names them all
  const movesOf = (item: DeskItem): Move[] =>
    rowMoves(item.task, item.reason, { request: item.task.time_request, suggestion: item.task.suggestion, nudgedAt: item.task.nudged_at }, now);
  const onMove = (move: Move, item: DeskItem, target?: HTMLElement) => {
    if (move.held) return;
    setCursor(item.task.id);
    acts.press(move.action, item.task, target ? { at: target } : undefined);
  };
  // a decision or a late one opened, or its menu asked for: the cursor comes to its row
  const openRow = (id: string) => {
    setCursor(id);
    openTask(id);
  };
  const onRowMenu = (item: DeskItem, event: MouseEvent) => {
    setCursor(item.task.id);
    context.open(event, menuOf(item));
  };

  /* ---- what the secondary blocks know: a stale copy of everything is said once, over the screen ---- */
  const blockLoad = (query: QueryView): LoadState => {
    const state = loadStateOf(query);
    return state.kind === "stale" && load.kind === "stale" ? { kind: "ready" } : state;
  };
  const noteOf = (state: LoadState, failed: string, refetch: () => void) => <LoadNote state={state} failed={failed} now={now} onRetry={refetch} />;
  const peopleLoad = blockLoad(people);
  // the read behind the loads (one cached list, `teamWorkKey`): its own state says loading, failed, stale
  const teamLoad = worstLoad([peopleLoad, blockLoad(teamWork)]);
  const loadsMissing = loadStateOf(teamWork).kind === "failed";
  const calendarLoad = blockLoad(calendar);
  const feedLoad = blockLoad(feed);
  const airLoad = blockLoad(air.query);
  const reportsLoad = blockLoad(reports);
  const receptionLoad = blockLoad(visits);

  /* ---- besides tasks: disputes and orders, the same two lists as «Очки и магазин» (D-133) ---- */
  const openOrders = useMemo(
    () =>
      ordersWaiting(orders?.data ?? [], me.userId).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [orders?.data, me.userId],
  );
  const openDisputes = pointsEnabled ? (disputes.data ?? []) : [];
  const extras: ExtraDecision[] = [
    ...openDisputes.map((dispute): ExtraDecision => {
      const { title, line, refund } = disputeLines(dispute, now);
      const busyHere = resolve.isPending && resolve.variables?.id === dispute.id;
      return {
        key: `dispute:${dispute.id}`,
        kind: "dispute",
        name: dispute.user?.full_name,
        title,
        line,
        href: DISPUTES_HREF,
        moves: [
          { key: "refund", label: refund ? `Вернуть ${formatNum(refund)}` : "Вернуть", main: true, busy: busyHere, onPress: () => resolve.mutate({ id: dispute.id, refund: true }) },
          { key: "keep", label: "Оставить", main: false, busy: busyHere, onPress: () => resolve.mutate({ id: dispute.id, refund: false }) },
        ],
      };
    }),
    ...openOrders.map((order): ExtraDecision => {
      const { title, line } = orderLines(order, now);
      return {
        key: `order:${order.id}`,
        kind: "order",
        name: order.user?.full_name,
        title,
        line,
        href: ORDERS_HREF,
        moves: [
          {
            key: "deliver",
            label: "Выдал",
            main: true,
            busy: setOrderStatus.isPending && setOrderStatus.variables?.order.id === order.id,
            onPress: () => setOrderStatus.mutate({ order, status: "delivered" }),
          },
        ],
      };
    }),
  ];
  const extrasLoad = pointsEnabled ? worstLoad([blockLoad(disputes), ...(orders ? [blockLoad(orders)] : [])]) : ({ kind: "ready" } as const);
  const retryExtras = () => {
    void disputes.refetch();
    void orders?.refetch();
  };

  /* ---- the people: the phone's circles — those with work, and the free (D-164, D-168) ---- */
  // each person's tasks as the phone's waiting screen reads them off the same board: the circle's
  // colour, ring and badge (lib/idle/look.ts); a task just accepted has no moment of gold here
  const crew = useMemo(
    () =>
      tasksOf(
        board.map((task) => ({
          id: task.id,
          assignee_id: task.assignee_id,
          status: task.status,
          deadline: task.deadline,
          title: task.title,
          question: task.question,
          request: task.time_request && task.time_request.senderId !== me.userId ? task.time_request.proposed : null,
          decline_reason: task.decline_reason,
          unread: hasUnread(task, me.userId),
          scheduled_send_at: task.scheduled_send_at,
          // a department's task keeps the person busy, its alarms are its head's (D-224, lib/idle/look.ts)
          department: isDepartmentTask(task),
          from: task.author?.full_name ?? null,
        })),
        now.getTime(),
      ),
    [board, me.userId, now],
  );
  const byPerson = useMemo(() => {
    const map = new Map<string, TaskWithPeople[]>();
    for (const task of open) {
      const list = map.get(task.assignee_id);
      if (list) list.push(task);
      else map.set(task.assignee_id, [task]);
    }
    return map;
  }, [open]);
  // the person's work from their department (D-222): the board holds the company — shown under the
  // director's own on the person's card, quietly, never counted as his
  const theirsByPerson = useMemo(() => {
    const map = new Map<string, TaskWithPeople[]>();
    for (const task of board) {
      if (!isDepartmentTask(task) || task.status === "done" || task.status === "revoked") continue;
      const list = map.get(task.assignee_id);
      if (list) list.push(task);
      else map.set(task.assignee_id, [task]);
    }
    return map;
  }, [board]);
  const teamRows = useMemo(() => {
    const reportRows = new Map((reports.data?.rows ?? []).map((row) => [row.user_id, row]));
    const staff = (people.data ?? []).filter(isTeamMember);
    return staff.map((person): PersonRow => {
      // the alarm is the director's own (R17, D-224): late, handed in and the nearest deadline count
      // his lane only; how much the person holds is all their work — a department's late task keeps
      // the circle busy, never red
      const load = alarmLoad(loads.data?.[person.id]);
      const color = loadColor(load, person.availability === "active", now.getTime());
      const mine = byPerson.get(person.id) ?? [];
      // no loads to read: the person is unknown, not «дел нет»
      const state = loadsMissing ? { ring: null, line: "—", rank: 4 } : personNow(person, load, color, mine, reasons, now);
      const channel = health.data?.get(person.id);
      return {
        id: person.id,
        name: person.full_name,
        ring: state.ring,
        line: state.line,
        active: Math.max(load?.active ?? 0, mine.length),
        report: reportWord(reportRows.get(person.id), now),
        push: channel && (channel.state === "off" || channel.state === "broken") ? (channel.state === "off" ? "уведомления не включены" : "пуш не прошёл") : null,
        // «на месте» is the team's one definition (lib/people/team.ts): «отошёл до …» is away too
        away: absenceOf(person, now.getTime()) !== null,
        // «не на месте до 15:00»: the hint under the cursor says until when
        until: absenceOf(person, now.getTime()) === "out" && person.away_until ? untilLine(person.away_until) : null,
        look: lookOf((crew[person.id] ?? []).filter((task) => task.status !== "done")),
      };
    });
  }, [people.data, loads.data, loadsMissing, health.data, reports.data, byPerson, reasons, crew, now]);
  const personOf = (id: string | null): Person | null => (id ? ((people.data ?? []).find((p) => p.id === id) ?? null) : null);
  const opened = personOf(personId);
  // whose window stands: while the people are on their way too — drawn in the same commit as a task's
  // opened with it (`?p=…&id=…`), it lies under that task's, not over it
  const personShown = personId !== null && (opened !== null || peopleLoad.kind === "loading") ? personId : null;
  const give = useCallback((person: Person) => useComposeStore.getState().request("", { id: person.id, name: shortName(person.full_name), address: addressOf(person) }), []);
  // from the person's window: the order line stands under the veil, so the window goes back into its
  // circle and the caret lands in the line with the person in it (the shell's Ctrl+K does the same)
  const panel = useDeskPanel();
  const giveFromWindow = (person: Person) => {
    panel.close();
    give(person);
  };
  const givable = (person: Person | null): person is Person => Boolean(person && person.is_active && person.role !== "director" && person.role !== "tv" && person.id !== me.userId);
  // a person on the desk has one set of moves in one order, wherever they are opened (D-194)
  const personMoves = usePersonMoves("today");
  const personMenu = (person: Person): MenuItem[] => [
    { key: "peek", label: "Открыть карточку", onSelect: () => openPerson(person.id) },
    ...personMoves.menu(person, givable(person) ? { give: () => give(person) } : undefined),
  ];
  const onPersonMenu = (id: string, event: MouseEvent) => {
    const person = personOf(id);
    if (!person) return;
    event.preventDefault();
    context.open(event, personMenu(person));
  };
  const taskMenu = (task: TaskWithPeople) => acts.menu(task, { onOpenRow: () => openTask(task.id) });

  /* ---- what the director has just given: found again on the home ---- */
  const justSent = useMemo(
    () =>
      all
        .filter((task) => task.author_id === me.userId && now.getTime() - new Date(task.created_at).getTime() < JUST_SENT_MS && task.status !== "revoked")
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, JUST_SENT_SHOWN),
    [all, me.userId, now],
  );

  /* ---- the feed's line about a task: found among the director's own by its title ---- */
  const byTitle = useMemo(() => {
    const map = new Map<string, string>();
    for (const task of [...all].sort((a, b) => a.created_at.localeCompare(b.created_at))) map.set(task.title.trim().toLowerCase(), task.id);
    return map;
  }, [all]);
  const taskOfTitle = (title: string | null) => (title ? (byTitle.get(title.trim().toLowerCase()) ?? null) : null);
  // the wall knows a name, not an id: a unique name still finds its photo
  const idByName = useMemo(() => {
    const ids = new Map<string, string | null>();
    for (const person of people.data ?? []) ids.set(person.full_name, ids.has(person.full_name) ? null : person.id);
    return ids;
  }, [people.data]);
  const announce = useCallback(() => useComposeStore.getState().request("Всем: "), []);
  // a click on «Линия дня» ahead of now: the order line opens with the hour already said (D-251)
  // — and what he has already typed there stays: the hour is added to his words, not put over them
  const ask = useCallback((text: string) => {
    const typed = document.querySelector<HTMLInputElement>("[data-testid='command-line']")?.value.trim() ?? "";
    useComposeStore.getState().request(typed ? `${typed} ${text.charAt(0).toLowerCase()}${text.slice(1)}` : text);
  }, []);
  const dueList = useMemo(() => [...dueToday].sort((a, b) => (a.deadline ?? "").localeCompare(b.deadline ?? "")), [dueToday]);
  // «Напомню сегодня · N» (D-177): the director's own reminders, the same small read as the desk's ring
  const reminders = useRemindersToday(me.userId, now);

  /* ---- who is at the door ---- */
  const visitRows = visits.data ?? [];
  const visitors = awaitingDirector(visitRows);
  const messages = unreadMessages(visitRows);
  const answer = (visit: Visit, value: VisitAnswer) => answerVisit.mutate({ id: visit.id, answer: value });

  /* ---- the keys of the screen: J/K the cursor, Enter opens it (or the stack), the row's letters ---- */
  const toGive = givable(opened) ? opened : null;
  useScreenKeys((event) => {
    if (event.shiftKey) return false;
    const target = event.target as HTMLElement | null;
    // the panel's own keys are its own; the screen answers from itself or from nowhere
    if (target && target !== document.body && !target.closest("#desk-main, .desk-popup")) return false;
    // T with a person's window open: the order line knows whom (the phone's circle, then hold)
    if (event.code === "KeyT" && toGive && !openId) {
      giveFromWindow(toGive);
      return true;
    }
    // the rows under a person's window are under the veil: no cursor walks them, no letter acts on
    // them; Esc is the shell's, which closes the window
    if (personShown !== null && !openId) return false;
    const step = event.code === "KeyJ" ? 1 : event.code === "KeyK" ? -1 : 0;
    if (step !== 0) {
      const next = cursorStep(ids, cursor, step);
      if (!next) return false;
      setCursor(next);
      if (openId) openTask(next);
      document.querySelector(`#desk-main [data-row-key="${CSS.escape(next)}"]`)?.scrollIntoView({ block: "nearest" });
      return true;
    }
    if (event.code === "Enter" || event.code === "NumpadEnter") {
      // a focused button or link takes its own Enter
      if (target?.closest?.("button, a, [role=button], [role=grid]")) return false;
      if (cursor && cursor !== openId) {
        openTask(cursor);
        return true;
      }
      if (openId || queue.length === 0) return false;
      router.push("/desk/inbox");
      return true;
    }
    if (event.code === "Escape" && cursor && !openId) {
      setCursor(null);
      return true;
    }
    const item = itemOf(cursor);
    if (!item) return false;
    return pressTaskKey(event.code, item.task, {
      root: document.getElementById("desk-main"),
      letters: rowKeys(item.task, { request: Boolean(item.task.time_request) }),
      onLetter: (action) => (action === "reply" ? reply(item.task) : acts.press(action, item.task)),
    });
  });

  useShortcuts("Сегодня", [
    { keys: ["J", "K"], label: "По решениям и просрочкам — вниз, вверх" },
    { keys: ["Enter"], label: "Открыть строку в панели (без строки — «Разобрать по одной»)" },
    { keys: ["A"], label: "Принять сданную" },
    { keys: ["R"], label: "На доработку" },
    { keys: ["O"], label: "Ответить" },
    { keys: ["N"], label: "Напомнить" },
    { keys: ["D"], label: "Срок" },
    { keys: ["T"], label: "Передать (в окне человека — дать ему задачу)" },
    { keys: ["E"], label: "Изменить задачу — текст, срок, человек" },
    { keys: ["."], label: "Все действия строки (или правый клик)" },
    { keys: ["Esc"], label: "Закрыть окно задачи или человека, убрать курсор" },
  ]);

  const calm = screen.value === null && screen.closedToday === 0;
  const reportDay = reports.data && reports.data.rows.some((row) => row.state !== "off") ? reports.data : null;
  const boardDown = boardLoad.kind === "failed";
  // with no task waiting, the hero's «всё закрыто» would stand over the disputes below it
  const extrasLine = queue.length === 0 ? extrasWord(openDisputes.length, openOrders.length) : null;
  const moment = extrasLine ? { ...screen, eyebrow: "Ваш ход", tone: "warn" as const } : screen;
  // the phone's first words under the face: a greeting, and the quiet day said in one sentence
  const firstName = me.fullName.trim().split(/\s+/)[0] ?? "";
  const brief = calm
    ? quietLine(
        open.map((task) => ({
          id: task.id,
          title: task.title,
          deadline: task.deadline,
          assignee: shortName(task.assignee?.full_name ?? "") || null,
          assigneeId: task.assignee_id,
          // an order nobody has taken is not «в работе»
          taken: task.status !== "sent",
        })),
        now,
      )
    : null;

  /* ---- the day around the director (D-250): the band, and what stands in each column ---- */
  const events = calendar.data ?? NO_EVENTS;
  const calendarFailed = calendarLoad.kind === "failed";
  const calendarKnown = calendarLoad.kind !== "loading" && !calendarFailed;
  // the meeting of the moment stands in «Дальше»; «Встречи и сроки» keeps the rest of the day
  const meeting = calendarFailed ? null : meetingNow(events, now);
  // «Дальше»: the nearest hours ahead — a meeting, or a deadline of a task still in work
  const upcoming = useMemo(() => nextUp(calendarKnown ? events : [], open, now, meeting), [calendarKnown, events, open, now, meeting]);
  // the words of the director's tasks: questions and requests for time are «Ждут вас»'s on the left
  const words = useMemo(() => messagesOf(own, me.userId, now).filter((message) => message.kind === "word"), [own, me.userId, now]);
  const secretaries = useSecretaries();
  const rating = useRating("week", pointsEnabled);
  const leaders = useMemo(() => topOf(rating.data ?? []), [rating.data]);
  const ratingLoad = blockLoad(rating);
  // the thing that stands large in «Дальше» is not said again in «Встречи и сроки» (D-253) — once
  // the meetings and the door are read: half a day would take out a tile the cell then gives back
  const doorHeld = doorHolds(visitors.length, messages.length, receptionLoad.kind === "failed");
  const cellSettled = calendarLoad.kind !== "loading" && receptionLoad.kind !== "loading";
  const agenda = useMemo(
    () => restOfDay(calendarKnown ? agendaOf(events, now, meeting) : [], dueList, cellSettled ? standingNext(doorHeld, meeting, upcoming) : null),
    [calendarKnown, events, now, meeting, dueList, cellSettled, doorHeld, upcoming],
  );
  const agendaEmpty = agenda.events.length === 0 && agenda.due.length === 0 && reminders.count === 0;
  const airKnown = airLoad.kind !== "loading" && airLoad.kind !== "failed";
  const noSecretary = secretaries.data !== undefined && secretaries.data.length === 0;

  // «Линия дня»: the company's events over the axis, the director's own hours under it — every
  // meeting of today, the one on now too
  const todaysEvents = useMemo(() => (calendarKnown ? events.filter((event) => ymdOfEvent(event) === today || (ymdOfEvent(event) < today && !isOver(event, now))) : NO_EVENTS), [calendarKnown, events, today, now]);
  const line = <DayLine feed={feed.data ?? NO_FEED} events={todaysEvents} due={dueList} now={now} onOpenTask={openTask} onAsk={ask} loading={feedLoad.kind === "loading" || calendarLoad.kind === "loading"} />;
  const next = (
    <DayNext
      visitors={visitors}
      messages={messages}
      onAnswer={answer}
      busyId={answerVisit.isPending ? (answerVisit.variables?.id ?? null) : null}
      doorNote={receptionLoad.kind === "ready" ? null : noteOf(receptionLoad, "Посетители не загрузились", () => void visits.refetch())}
      doorFailed={receptionLoad.kind === "failed"}
      meeting={meeting}
      upcoming={upcoming}
      calendarNote={calendarLoad.kind === "loading" ? <RowsBone rows={2} /> : calendarLoad.kind === "ready" ? null : noteOf(calendarLoad, "Встречи не загрузились", () => void calendar.refetch())}
      now={now}
      onOpenTask={openTask}
    />
  );

  /* the work: his own lists as carousels and the words to him. A list with nothing
     in it is not drawn; «Ждут вас» and «Сообщения» keep their places as one line (D-250). */
  const work: DaySlot[] = [
    {
      key: "decisions",
      node: (
        <Decisions
          items={decisions}
          limit={DECISIONS_SHOWN}
          openId={openId}
          cursorId={cursor}
          movesOf={movesOf}
          onMove={onMove}
          onOpen={openRow}
          menuOf={menuOf}
          onMenu={onRowMenu}
          compact={Boolean(openId)}
          now={now}
          drafts={drafts}
          extras={extras}
          // while the launch stands, an empty block would only repeat it: the same «nothing to say» as a failed queue
          failed={boardDown || launching}
          extrasNote={noteOf(extrasLoad, "Споры и заказы не загрузились", retryExtras)}
          extrasUnknown={extrasLoad.kind === "failed"}
          // an order lying untaken is no «nothing waits»: «Требует внимания» below says what does
          watching={watch.length > 0}
        />
      ),
    },
  ];
  if (watch.length > 0 || departments.stale) {
    work.push({
      key: "attention",
      node: (
        <Attention
          items={watch}
          departments={departments.stale ? { text: departments.stale, href: STALE_HREF } : null}
          openId={openId}
          // a push that will not reach: «Позвонить» with the number, or «Напомнить» saying the push will not come
          telOf={(item) => (item.reason === "no_push" ? reach.phoneOf(item.task.assignee_id) : null)}
          moveOf={(item) => {
            const move = rowMoves(item.task, null, { nudgedAt: item.task.nudged_at }, now)[0] ?? null;
            return move && item.reason === "no_push" && move.action === "nudge" ? { ...move, title: BLIND_NUDGE_HINT } : move;
          }}
          onMove={(move, task, target) => {
            if (move.held) return;
            acts.press(move.action, task, target ? { at: target } : undefined);
          }}
          onOpen={openRow}
          menuOf={(task) => acts.menu(task, { onOpenRow: () => openTask(task.id) })}
          onMenu={(task, event) => context.open(event, acts.menu(task, { onOpenRow: () => openTask(task.id) }))}
          now={now}
        />
      ),
    });
  }
  if (late.length > 0) {
    work.push({
      key: "overdue",
      node: <Overdue items={late} openId={openId} cursorId={cursor} movesOf={movesOf} onMove={onMove} onOpen={openRow} menuOf={menuOf} onMenu={onRowMenu} now={now} drafts={drafts} />,
    });
  }
  // what he has just given stands under what waits for him: a new order never moves the decisions
  if (justSent.length > 0) work.push({ key: "sent", node: <JustSent tasks={justSent} now={now} onOpen={openTask} openId={openId} /> });
  if (words.length > 0) work.push({ key: "messages", node: <DayMessages me={me} messages={words} now={now} onOpenTask={openTask} index={0} /> });
  // never «всё прочитано» over a queue that did not load (D-194)
  else if (!boardDown) work.push({ key: "messages", node: <Folded icon={MessageSquareText} sign="messages" title="Сообщения" words="всё прочитано" testId="today-quiet-messages" /> });
  // what goes without him: the team's work by its hours — the column says something on a quiet day too
  if (working.length > 0) {
    work.push({
      key: "working",
      node: (
        <Working
          tasks={working.slice(0, WORKING_SHOWN)}
          total={working.length}
          openId={openId}
          onOpen={openTask}
          menuOf={taskMenu}
          onMenu={(task, event) => {
            event.preventDefault();
            context.open(event, taskMenu(task));
          }}
          now={now}
        />
      ),
    });
  }

  // «Лента дня»: the company's day — a place of the grid of its own (under the people on a wide page)
  const feedCard = (
    <DayFeed
      events={feed.data ?? []}
      loading={feedLoad.kind === "loading"}
      failed={feedLoad.kind === "failed"}
      note={noteOf(feedLoad, "Лента не загрузилась", () => void feed.refetch())}
      now={now}
      idOf={(name) => idByName.get(name) ?? null}
      taskOf={taskOfTitle}
      onOpenTask={openTask}
      etherHrefOf={(line) => {
        const said = announcementOfLine(line, air.query.data ?? []);
        return said ? `/desk/ether?id=${encodeURIComponent(said.id)}` : "/desk/ether";
      }}
      index={0}
    />
  );

  /* the people, and under them what was said to them all: who has not read it is about the people */
  const crewSlots: DaySlot[] = [
    {
      key: "people",
      node: (
        <PeopleNow
          rows={teamRows}
          loading={peopleLoad.kind === "loading"}
          chosenId={personShown}
          // the open one's circle is under the veil: a key on it opens nothing anew
          onOpen={(id) => {
            if (id !== personShown) openPerson(id);
          }}
          onMenu={onPersonMenu}
          note={noteOf(teamLoad, "Команда не загрузилась", () => {
            void people.refetch();
            void loads.refetch();
          })}
          failed={peopleLoad.kind === "failed"}
        />
      ),
    },
    {
      key: "ether",
      // a day with no announcement: one line, and the director starts one from it (D-235)
      node:
        airKnown && !air.pin ? (
          <Folded icon={Megaphone} sign="ether" title="Эфир" href="/desk/ether" words="объявлений сегодня нет" testId="today-quiet-ether">
            {air.director ? (
              <Ghost icon={Megaphone} pen onPress={announce} title="Строка поручения начнётся со слова «всем» — объявление получит вся команда" testId="today-quiet-ether-announce">
                Объявить
              </Ghost>
            ) : null}
          </Folded>
        ) : (
          <DayEther
            pin={air.pin}
            more={air.more}
            team={air.team}
            director={air.director}
            loading={airLoad.kind === "loading"}
            note={noteOf(airLoad, "Эфир не загрузился", () => void air.query.refetch())}
            now={now}
            onAnnounce={announce}
            index={0}
          />
        ),
    },
  ];

  /* the day by the clock and its figures */
  const daySlots: DaySlot[] = [];
  if (!calendarKnown || !agendaEmpty) {
    daySlots.push({
      key: "agenda",
      node: (
        <DayAgenda
          events={agenda.events}
          due={agenda.due}
          reminders={reminders}
          onOpenTask={openTask}
          now={now}
          note={calendarLoad.kind === "loading" ? <RowsBone rows={2} /> : noteOf(calendarLoad, "Встречи не загрузились", () => void calendar.refetch())}
          index={0}
        />
      ),
    });
  } else {
    const later = nextEvent(events.filter((event) => ymdOfEvent(event) > today), now);
    const none = meeting || agenda.took ? "больше сегодня нет" : "сегодня нет";
    daySlots.push({
      key: "agenda",
      node: (
        <Folded
          icon={CalendarClock}
          sign="calendar"
          title="Встречи и сроки"
          href="/desk/calendar"
          words={later ? `${none} · ближайшая ${humanAqtobe(new Date(later.starts_at), now)} — «${later.title}»` : none}
          testId="today-quiet-agenda"
        />
      ),
    });
  }
  if (reportsLoad.kind === "failed") daySlots.push({ key: "reports", node: <ReportsFailedTile note={noteOf(reportsLoad, "Отчёты не загрузились", () => void reports.refetch())} index={0} /> });
  else if (reportDay) daySlots.push({ key: "reports", node: <ReportsTile day={reportDay} index={0} remind={me} now={now} /> });
  if (pointsEnabled && (ratingLoad.kind === "failed" || rating.isPending)) {
    daySlots.push({
      key: "rating",
      node: (
        <Card ink="gold" index={1} testId="home-rating">
          <Head icon={Trophy} sign="rating" title="Неделя" href="/desk/rating" />
          {rating.isPending ? <RowsBone rows={3} wide="64%" /> : noteOf(ratingLoad, "Рейтинг не загрузился", () => void rating.refetch())}
        </Card>
      ),
    });
  } else if (pointsEnabled && leaders.length > 0) daySlots.push({ key: "rating", node: <WeekTile rows={rating.data ?? []} index={1} /> });
  else if (pointsEnabled && rating.data) {
    daySlots.push({
      key: "rating",
      node: <Folded icon={Trophy} sign="rating" title="Неделя" href="/desk/rating" words="очков за неделю пока нет" wordsTitle="Начислите строкой поручения: «Марату 50 очков за объект»" testId="today-quiet-rating" />,
    });
  }

  // no secretary in the company: the keypad's cell says so and leads to where one is added
  const pult = noSecretary ? (
    <Card ink="muted" testId="today-quiet-secretary">
      <Head icon={ConciergeBell} sign="errands" title="Заявки" />
      <p className="py-2 text-[13px] leading-5 day-muted">
        Секретаря нет — просьбы некому принять.{" "}
        <BlockLink href="/desk/team">Добавить в «Команде»</BlockLink>
      </p>
    </Card>
  ) : (
    <DayPult me={me} index={0} />
  );

  // the band's first cell: the moment — or, in its place, the launch or the queue's failure as a card
  const head = boardDown ? (
    <div className="day-card">
      <LoadFailure what="очередь решений" offline={boardLoad.offline} busy={busy} onRetry={onRetry} />
    </div>
  ) : launch.state === "on" ? (
    <div className="day-card">
      <LaunchChecklist people={people.data ?? []} health={health.data} healthKnown={!health.isPending} onHide={launch.hide} />
    </div>
  ) : launch.state === "checking" ? (
    <div className="day-card">
      <LaunchBone />
    </div>
  ) : (
    <DayMoment
      screen={moment}
      detail={extrasLine ?? (calm ? (brief ?? DESK_NEW_TASK) : undefined)}
      counters={counters}
      queue={queue.length}
      act={momentAct(screen, screen.focus ? boardById.get(screen.focus) : undefined, now, {
        press: (action, task) => acts.press(action, task),
        open: openRow,
      }, screen.focus ? reach.phoneOf(boardById.get(screen.focus)?.assignee_id ?? "") : null)}
    />
  );

  return (
    <DeskPage width="full">
      <div className={COLUMN}>
        <PageTitle
          title="Сегодня"
          state={{ text: `${dateLine(now)} · ${greeting(now, firstName)}` }}
          actions={load.kind === "stale" ? <LoadNote state={load} failed="" now={now} onRetry={onRetry} /> : undefined}
        />
        <div className="@container">
          <DayColumn
            line={line}
            moment={head}
            pult={pult}
            next={next}
            work={work}
            feed={feedCard}
            people={crewSlots}
            day={daySlots}
          />
        </div>
      </div>

      {acts.node}
      {context.node}
      {personMoves.node}

      {/* the person's window first, a task's after it: a task opened from the card stands over it */}
      {personShown !== null ? (
        <PersonWindow id={personShown} onClose={closePerson}>
          {opened ? (
            <PersonHome
              person={opened}
              row={teamRows.find((row) => row.id === opened.id) ?? null}
              tasks={byPerson.get(opened.id) ?? []}
              theirs={theirsByPerson.get(opened.id) ?? []}
              now={now}
              onGive={givable(opened) ? () => giveFromWindow(opened) : null}
              onOpenTask={openTask}
              menuOf={taskMenu}
              onMenu={(task, event) => {
                event.preventDefault();
                context.open(event, taskMenu(task));
              }}
            />
          ) : null}
        </PersonWindow>
      ) : null}
      {openId ? (
        <InPanel panelKey={`task:${openId}`} onClose={closeTask} size="wide">
          <TaskPanel
            key={openId}
            wide
            taskId={openId}
            me={me}
            row={boardById.get(openId)}
            base={taggedActions(actions, flow.mark)}
            now={now}
            pointsEnabled={pointsEnabled}
            onOpenTask={openTask}
            onClose={closeTask}
            next={flow.next}
            focusToken={focus === openId ? 1 : 0}
            onFocused={() => setFocus(null)}
            editToken={editFor === openId ? 1 : 0}
            onEditing={() => setEditFor(null)}
            bodyKeys={false}
          />
        </InPanel>
      ) : null}
    </DeskPage>
  );
}

const DATE = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Aqtobe" });

/** «вторник, 3 ноября» — the head's quiet line. */
function dateLine(now: Date): string {
  return DATE.format(now);
}
