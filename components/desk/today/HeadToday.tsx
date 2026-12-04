"use client";

import { CalendarClock, Megaphone, Trophy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, type MouseEvent } from "react";

import { useDeskParams } from "@/components/desk/DeskAddress";
import { useDeskScope } from "@/components/desk/DeskScope";
import { taggedActions, usePanelFlow, writeParams } from "@/components/desk/tasks/flow";
import { FailedScreen, LoadFailure, LoadNote } from "@/components/desk/tasks/LoadState";
import type { MomentAct, MomentCounter } from "@/components/desk/tasks/MomentBar";
import { NewTaskDialog } from "@/components/desk/tasks/NewTaskDialog";
import { TaskPanel } from "@/components/desk/tasks/TaskPanel";
import { useRowActs } from "@/components/desk/tasks/useRowActs";
import { useScreenKeys } from "@/components/desk/team/keys";
import { InPanel } from "@/components/desk/ui/DeskPanel";
import { EmptyState } from "@/components/desk/ui/EmptyState";
import { useContextMenu, type MenuItem } from "@/components/desk/ui/Menu";
import { DeskPage, PageTitle } from "@/components/desk/ui/PageTitle";
import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { aqtobeDay, humanAqtobe } from "@/lib/ai/time";
import { isOver, nextEvent, ymdOfEvent } from "@/lib/calendar/agenda";
import { useCalendar, type CalendarEvent } from "@/lib/calendar/queries";
import { useTeamDailyReportDay } from "@/lib/daily-report/queries";
import { todayYmd } from "@/lib/datetime/calendar";
import { deadlineCap, grantBlocked } from "@/lib/desk/deadline-cap";
import { headReasons, suggestionFit } from "@/lib/desk/head";
import { branchAudience, branchDepartments, branchRead, headDueToday, headMoment, headTodayTitle, headWork, HEAD_TODAY_NONE, unreachedWords } from "@/lib/desk/head-today";
import { MissingRead, useBranchDay, useBranchPushReach, useBranchRating } from "@/lib/desk/head-today-queries";
import { loadStateOf, personNow, rowMoves, worstLoad, type LoadState, type Move, type QueryView } from "@/lib/desk/tasks";
import { lookOf } from "@/lib/idle/look";
import { tasksOf } from "@/lib/idle/people";
import { shortName, useNamesKey } from "@/lib/people/names";
import { alarmLoad, loadColor, useTeamLoads, useTeamWork } from "@/lib/people/loads";
import { departmentBranch, type Department } from "@/lib/people/org";
import { useDepartments, useMyBranch } from "@/lib/people/org-queries";
import { isTeamMember, usePeople, type Person } from "@/lib/people/queries";
import { absenceOf } from "@/lib/people/team";
import type { BoardTask } from "@/lib/pulse/board";
import { hasUnread } from "@/lib/pulse/board";
import { greeting } from "@/lib/pulse/briefing";
import type { Reach } from "@/lib/tasks/department";
import { useBossWords, useHeadTasks, useHeadTree } from "@/lib/tasks/department-queries";
import type { DeskItem } from "@/lib/tasks/desk";
import { awayNotice, departmentLane } from "@/lib/tasks/head-view";
import { useTaskActions } from "@/lib/tasks/mutations";
import { statusWord } from "@/lib/tasks/overview";
import { useMe, useMyTasks, type Me, type TaskWithPeople } from "@/lib/tasks/queries";
import { deadlineLabel, isOverdue } from "@/lib/tasks/status-text";
import { useHydrated } from "@/lib/useHydrated";
import { untilLine } from "@/lib/errands/scene";
import type { TvEvent } from "@/lib/tv/feed";
import { useNow } from "@/lib/useNow";
import type { Visit } from "@/lib/visits/queries";

import { DayAgenda, agendaOf } from "./day/DayAgenda";
import { DayColumn, type DaySlot } from "./day/DayColumn";
import { DayEther, useDayEther } from "./day/DayEther";
import { DayFeed } from "./day/DayFeed";
import { DayLine } from "./day/DayLine";
import { ReportsFailedTile, ReportsTile, WeekTile } from "./day/DayFigures";
import { Card, Folded, Head } from "./day/kit";
import { DayMoment } from "./day/DayMoment";
import { DayNext, nextUp, restOfDay, standingNext } from "./day/DayNext";
import { meetingNow } from "./day/NowBand";
import { RowsBone } from "./home/parts";
import { PeopleNowView, PersonHome, PersonWindow, type PersonRow } from "./PeopleNow";
import { TodaySkeleton } from "./TodayScreen";
import { Decisions, Overdue, reportWord, type ExtraDecision, type WorkLinks } from "./TodayParts";

const NO_TASKS: TaskWithPeople[] = [];
const NO_ROWS: BoardTask[] = [];
const NONE: ReadonlySet<string> = new Set();
const NO_PEOPLE: Person[] = [];
const NO_VISITS: Visit[] = [];
const NO_EVENTS: CalendarEvent[] = [];
const NO_FEED: TvEvent[] = [];
/** A head deletes nothing (D-229): the row's menu never offers «Удалить». */
const NO_LIMIT_ACTIONS = ["remove"] as const;
/** How many decisions stand on the screen before «…ещё N — в «Задачах»». */
const DECISIONS_SHOWN = 6;

/** Where a head's day leads (D-245): his «Задачи», never the director's «Ждут вас» screen. */
const HEAD_LINKS: WorkLinks = {
  inbox: null,
  all: "/desk/tasks?view=department&tab=yours",
  overdue: "/desk/tasks?view=department&tab=yours",
  extras: "/desk/tasks?view=mine",
  extrasWords: "в «Моих делах»",
};

const mineHref = (id: string) => `/desk/tasks?view=mine&id=${encodeURIComponent(id)}`;

/**
 * «Сегодня» of a head of a department (D-245) — the director's home on the desk (D-164, D-196) told
 * about his branch only: the moment with one number, what waits for him (the very number of «Ждут
 * меня»: his department's hand-ins, questions, requests for time and refusals where he is the nearest
 * head, and his own orders waiting for his move), the late tasks he runs, his meetings and the
 * deadlines of his work, the branch's reports, «Эфир» to read, and his people by department. No order
 * line, no microphone, no «Заявки», no «Объявить»: a head gives work with «Новая задача».
 */
export function HeadTodayScreen() {
  useNamesKey();
  const me = useMe();
  const own = useMyTasks(me.data?.userId);
  const { department, branch, reach } = useMyBranch(me.data?.userId, true);
  // the branch is told from these two reads (`useMyBranch`): failed, they are no «отдела нет»
  const people = usePeople();
  const departments = useDepartments();
  const read = branchRead([loadStateOf(people), loadStateOf(departments)], department);
  const rows = useHeadTasks(me.data?.userId, reach, Boolean(department));
  // «у руководителя» or «у директора» follows the department tree on every word of a card (D-222)
  useBossWords(true);
  const hydrated = useHydrated();
  const rowsLoad = loadStateOf(rows);
  if (!hydrated || !me.data || me.isPending || read === "loading" || (own.isPending && !own.isError) || (department && rowsLoad.kind === "loading")) return <TodaySkeleton pult={false} />;
  const ownLoad = loadStateOf(own);
  if (ownLoad.kind === "failed") return <FailedScreen title="Сегодня" what="задачи" offline={ownLoad.offline} busy={own.isFetching} onRetry={() => void own.refetch()} />;
  if (read === "failed") {
    const failed = worstLoad([loadStateOf(people), loadStateOf(departments)]);
    return (
      <FailedScreen
        title="Сегодня"
        what="отделы и людей"
        offline={failed.kind === "failed" && failed.offline}
        busy={people.isFetching || departments.isFetching}
        onRetry={() => {
          void people.refetch();
          void departments.refetch();
        }}
      />
    );
  }
  return (
    <HeadTodayView
      me={me.data}
      own={own.data ?? NO_TASKS}
      rows={department ? rows.data : NO_ROWS}
      rowsLoad={department ? rowsLoad : { kind: "ready" }}
      onRetry={() => {
        void own.refetch();
        void rows.refetch();
      }}
      department={department}
      branch={branch}
      reach={reach}
    />
  );
}

export function HeadTodayView({
  me,
  own,
  rows,
  rowsLoad,
  onRetry,
  department,
  branch,
  reach,
}: {
  me: Me;
  /** the head's own orders (`useMyTasks`) */
  own: readonly TaskWithPeople[];
  /** the department's work as board rows (`useHeadTasks`); undefined — it did not come */
  rows: readonly BoardTask[] | undefined;
  rowsLoad: LoadState;
  onRetry: () => void;
  /** the department he heads; null — none */
  department: Department | null;
  /** the people under him (`branchOf`) */
  branch: ReadonlySet<string>;
  reach: Reach;
}) {
  const router = useRouter();
  const params = useDeskParams();
  const now = useNow();
  const actions = useTaskActions(me);
  const people = usePeople();
  const departments = useDepartments();
  const tree = useHeadTree();
  const loads = useTeamLoads();
  const teamWork = useTeamWork();
  const today = todayYmd(now);
  const reports = useTeamDailyReportDay(today, me.companyId, Boolean(department));
  const calendar = useCalendar();
  const air = useDayEther(now);
  const { pointsEnabled } = useDeskScope();
  // his branch's own reads (S1–S3, `head_desk`): asked only of a head who heads a department
  const rating = useBranchRating(Boolean(department) && pointsEnabled);
  const reach_ = useBranchPushReach(Boolean(department));
  const feed = useBranchDay(aqtobeDay(now), Boolean(department));
  const context = useContextMenu();
  const who = useMemo(() => ({ userId: me.userId, role: me.role }), [me.userId, me.role]);

  /* ---- the work: what waits for him, what is late, his own orders (the rules of «Задачи») ---- */
  const lane = useMemo(() => departmentLane(rows ?? NO_ROWS, who, reach, tree), [rows, who, reach, tree]);
  const reasons = useMemo(() => headReasons(lane.all, who, reach, now, tree), [lane.all, who, reach, now, tree]);
  const work = useMemo(() => headWork(lane.all, lane.quiet, reasons, own, now), [lane.all, lane.quiet, reasons, own, now]);
  const screen = useMemo(() => headMoment(work, lane.all, work.runs, now), [work, lane.all, now]);
  const notice = useMemo(() => awayNotice(who, tree), [who, tree]);
  const byId = useMemo(() => new Map(lane.all.map((task) => [task.id, task])), [lane.all]);
  const ownIds = useMemo(() => new Set(own.map((task) => task.id)), [own]);
  const parents = useMemo(() => new Map<string, TaskWithPeople>([...lane.all, ...own].map((task) => [task.id, task])), [lane.all, own]);

  const openId = params.get("id");
  const personId = params.get("p");
  const [focus, setFocus] = useState<string | null>(null);
  const [editFor, setEditFor] = useState<string | null>(null);
  const [giveTo, setGiveTo] = useState<string | null>(null);
  // his own order opens where its holder's keys are: «Задачи → Мои дела» (`HeadOwnPanel`)
  const openTask = useCallback((id: string) => (ownIds.has(id) && !byId.has(id) ? router.push(mineHref(id)) : writeParams({ id }, { type: "desk-pick" })), [ownIds, byId, router]);
  const closeTask = useCallback(() => writeParams({ id: null }), []);
  const openPerson = useCallback((id: string) => writeParams({ p: id, id: null }, { type: "desk-pick" }), []);
  const closePerson = useCallback(() => writeParams({ p: null }), []);

  const ids = useMemo(() => [...work.decisions.slice(0, DECISIONS_SHOWN), ...work.late].map((item) => item.task.id), [work]);
  const flow = usePanelFlow(ids, openId, openTask);
  const limits = useMemo(() => ({ hide: NO_LIMIT_ACTIONS, people: branch, readOnly: (task: TaskWithPeople) => lane.quiet.has(task.id) }), [branch, lane.quiet]);
  // a subtask's deadline stays under its parent's (D-242)
  const capOf = (task: TaskWithPeople) => deadlineCap(task, task.delegated_from ? parents.get(task.delegated_from) : null, now);
  const acts = useRowActs({
    capOf,
    actions,
    mark: flow.mark,
    tasks: lane.all,
    rowOf: (id) => byId.get(id),
    now,
    companyId: me.companyId,
    openId,
    openTask,
    closeTask,
    onReply: (task) => {
      setFocus(task.id);
      openTask(task.id);
    },
    onEdit: (task) => {
      setEditFor(task.id);
      openTask(task.id);
    },
    limits,
  });
  const movesOf = (item: DeskItem): Move[] => {
    const row = byId.get(item.task.id);
    // the colleague a refusal suggests is one press only inside his branch (B-17): else the press asks whom
    const { inside, outside } = suggestionFit(row?.suggestion, branch);
    const cap = capOf(item.task);
    const capWords = grantBlocked(row?.time_request, cap) ? (cap?.words ?? null) : null;
    return rowMoves(item.task, item.reason, { request: row?.time_request, suggestion: inside ?? (outside ? { ...outside, outside: true } : null), nudgedAt: row?.nudged_at, capWords }, now);
  };
  const onMove = (move: Move, item: DeskItem, target?: HTMLElement) => {
    if (move.held) return;
    acts.press(move.action, item.task, target ? { at: target } : undefined);
  };
  const menuOf = (item: DeskItem): MenuItem[] => acts.menu(item.task, { onOpenRow: () => openTask(item.task.id) });

  // his own orders waiting for his move: their holder's keys are in «Мои дела»; «Принял» is one press here
  const ownRows: ExtraDecision[] = work.own.map((task) => {
    const late = isOverdue(task, now);
    const href = mineHref(task.id);
    return {
      key: `own:${task.id}`,
      kind: "own",
      name: task.author?.full_name ?? null,
      title: task.title,
      line: [`ваше поручение · ${statusWord(task, "employee", now)}`, task.deadline ? deadlineLabel(task, now).text : null].filter(Boolean).join(" · "),
      href,
      glyph: <StatusGlyph status={task.status} overdue={late} size={16} />,
      moves:
        task.status === "sent"
          ? [{ key: "accept", label: "Принял", main: true, busy: false, onPress: () => actions.transition({ taskId: task.id, toStatus: "accepted" }) }]
          : [{ key: "open", label: "Открыть", main: true, busy: false, onPress: () => router.push(href) }],
    };
  });

  /* ---- the moment: the number of «Ждут меня», the department's counts as words that lead there ---- */
  // the deadlines he answers for, as his calendar's «Сроки задач»: an order passed down once, by its subtask
  const dueToday = useMemo(() => headDueToday(own, lane.all, who, reach, now), [own, lane.all, who, reach, now]);
  const counters: MomentCounter[] = department
    ? [
        { key: "working", label: "В работе", value: work.runs.filter((task) => task.status === "accepted" || task.status === "in_progress" || task.status === "rework").length, href: "/desk/tasks?view=department&tab=working" },
        { key: "untaken", label: "Не приняты", value: work.runs.filter((task) => task.status === "sent").length, href: "/desk/tasks?view=department&tab=working" },
        { key: "today", label: "Сегодня", value: dueToday.length, href: "/desk/tasks?view=department&tab=working" },
        { key: "overdue", label: "Просрочено", value: work.late.length, href: HEAD_LINKS.overdue },
      ]
    : [];
  const waiting = work.decisions.length + work.own.length;
  const act: MomentAct | null =
    waiting > 0
      ? {
          label: work.decisions.length > 0 ? "Ждут меня в «Задачах»" : "Мои дела",
          onPress: () => router.push(work.decisions.length > 0 ? HEAD_LINKS.all : HEAD_LINKS.extras),
        }
      : null;

  /* ---- what the secondary blocks know: a stale copy of everything is said once, over the screen ---- */
  const blockLoad = (query: QueryView): LoadState => {
    const state = loadStateOf(query);
    return state.kind === "stale" && rowsLoad.kind === "stale" ? { kind: "ready" } : state;
  };
  const noteOf = (state: LoadState, failed: string, refetch: () => void) => <LoadNote state={state} failed={failed} now={now} onRetry={refetch} />;
  const peopleLoad = blockLoad(people);
  const teamLoad = worstLoad([peopleLoad, blockLoad(teamWork)]);
  const loadsMissing = loadStateOf(teamWork).kind === "failed";
  const calendarLoad = blockLoad(calendar);
  const reportsLoad = blockLoad(reports);
  const airLoad = blockLoad(air.query);
  const departmentsLoad = blockLoad(departments);

  /* ---- his people: the director's lanes of «Люди» on his branch (D-239), his own red (D-234) ---- */
  const branchTree = useMemo(() => {
    if (!department || !departments.data) return null;
    return branchDepartments(departments.data, department.id, departmentBranch(department.id, departments.data));
  }, [department, departments.data]);
  const crew = useMemo(
    () =>
      tasksOf(
        lane.all.map((task) => ({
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
          // what he sees and does not run — the director's orders, a group's own work — keeps the person
          // busy, never his alarm (D-224, D-234)
          department: lane.quiet.has(task.id) || lane.far.has(task.id),
          from: task.author?.full_name ?? null,
        })),
        now.getTime(),
      ),
    [lane, me.userId, now],
  );
  const runsByPerson = useMemo(() => groupBy(work.runs.filter((task) => !lane.far.has(task.id))), [work.runs, lane.far]);
  const quietByPerson = useMemo(() => groupBy(lane.all.filter((task) => lane.quiet.has(task.id) && task.status !== "done" && task.status !== "revoked")), [lane]);
  const staff = useMemo(() => (people.data ?? NO_PEOPLE).filter((person) => branch.has(person.id) && isTeamMember(person)), [people.data, branch]);
  const teamRows = useMemo(() => {
    const reportRows = new Map((reports.data?.rows ?? []).map((row) => [row.user_id, row]));
    return staff.map((person): PersonRow => {
      // his own red (R17, D-234): late, handed in and the nearest deadline count only where he is the nearest head
      const load = alarmLoad(loads.data?.[person.id]);
      const color = loadColor(load, person.availability === "active", now.getTime());
      const mine = runsByPerson.get(person.id) ?? NO_TASKS;
      const state = loadsMissing ? { ring: null, line: "—", rank: 4 } : personNow(person, load, color, mine, reasons, now);
      return {
        id: person.id,
        name: person.full_name,
        ring: state.ring,
        line: state.line,
        active: Math.max(load?.active ?? 0, mine.length),
        report: reportWord(reportRows.get(person.id), now),
        // pushes that do not reach him (S2): said in words, as the director's circles say it
        push: reach_.data?.has(person.id) ? "уведомления не доходят" : null,
        away: absenceOf(person, now.getTime()) !== null,
        // «не на месте до 15:00»: the hint under the cursor says until when
        until: absenceOf(person, now.getTime()) === "out" && person.away_until ? untilLine(person.away_until) : null,
        look: lookOf((crew[person.id] ?? []).filter((task) => task.status !== "done")),
      };
    });
  }, [staff, loads.data, loadsMissing, reports.data, runsByPerson, reasons, crew, now, reach_.data]);
  // «N без уведомлений» of «Команда» (S2), in the block of his people: who will see a task only by opening Pulse
  const unreached = unreachedWords(staff.filter((person) => reach_.data?.has(person.id)).map((person) => shortName(person.full_name)));
  const personOf = (id: string | null): Person | null => (id ? (staff.find((person) => person.id === id) ?? null) : null);
  const opened = personOf(personId);
  const givable = (person: Person | null): person is Person => Boolean(department && person && person.is_active && branch.has(person.id));
  const branchPeople = useMemo(() => staff.filter((person) => person.is_active).map((person) => ({ id: person.id, full_name: person.full_name, position: person.position })), [staff]);

  /* ---- the keys: T gives to the person whose window is open; Esc is the shell's, it closes the window ---- */
  const toGive = givable(opened) ? opened : null;
  useScreenKeys((event) => {
    if (event.shiftKey) return false;
    const target = event.target as HTMLElement | null;
    if (target && target !== document.body && !target.closest("#desk-main, .desk-popup")) return false;
    if (event.code === "KeyT" && toGive && !openId) {
      setGiveTo(toGive.id);
      return true;
    }
    return false;
  });
  useShortcuts("Сегодня", [
    { keys: ["T"], label: "В окне человека — дать ему задачу" },
    { keys: ["Esc"], label: "Закрыть окно задачи или человека" },
  ]);

  /* ---- the day around him: «Сейчас», the quiet strip, meetings and deadlines, the figures, «Эфир» ---- */
  const events = calendar.data ?? NO_EVENTS;
  const calendarFailed = calendarLoad.kind === "failed";
  const calendarKnown = calendarLoad.kind !== "loading" && !calendarFailed;
  const meeting = calendarFailed ? null : meetingNow(events, now);
  // «Дальше»: a head has no door — the meeting of the moment, or the nearest hour of his day
  const upcoming = useMemo(() => nextUp(calendarKnown ? events : [], [...own, ...lane.all], now, meeting), [calendarKnown, events, own, lane.all, now, meeting]);
  // the thing that stands large in «Дальше» is not said again in «Встречи и сроки» (D-253) — once
  // the meetings are read: half a day would take out a tile the cell then gives back
  const cellSettled = calendarLoad.kind !== "loading";
  const agenda = useMemo(
    () => restOfDay(calendarKnown ? agendaOf(events, now, meeting) : [], dueToday, cellSettled ? standingNext(false, meeting, upcoming) : null),
    [calendarKnown, events, now, meeting, dueToday, cellSettled, upcoming],
  );
  const agendaEmpty = agenda.events.length === 0 && agenda.due.length === 0;

  const airKnown = airLoad.kind !== "loading" && airLoad.kind !== "failed";
  const audience = useMemo(() => branchAudience(people.data, branch, me.userId), [people.data, branch, me.userId]);

  /* the day by the clock and its figures: a block with nothing to say keeps its place as one line (D-250) */
  const daySlots: DaySlot[] = [];
  if (!calendarKnown || !agendaEmpty) {
    daySlots.push({
      key: "agenda",
      node: (
        <DayAgenda
          events={agenda.events}
          due={agenda.due}
          reminders={null}
          meId={me.userId}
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
  const reportDay = reports.data && reports.data.rows.some((row) => row.state !== "off") ? reports.data : null;
  if (department && reportsLoad.kind === "failed") daySlots.push({ key: "reports", node: <ReportsFailedTile note={noteOf(reportsLoad, "Отчёты не загрузились", () => void reports.refetch())} index={0} /> });
  else if (department && reportDay) daySlots.push({ key: "reports", node: <ReportsTile day={reportDay} index={0} remind={me} now={now} /> });
  // «Неделя отдела» (S1): where the company plays; a database without the read yet — no card at all
  const ratingAbsent = rating.error instanceof MissingRead;
  const ratingLoad = blockLoad(rating);
  if (department && pointsEnabled && !ratingAbsent) {
    if (rating.isPending || ratingLoad.kind === "failed") {
      daySlots.push({
        key: "rating",
        node: (
          <Card ink="gold" index={1} testId="home-rating">
            <Head icon={Trophy} sign="rating" title="Неделя отдела" />
            {rating.isPending ? <RowsBone rows={3} wide="64%" /> : noteOf(ratingLoad, "Рейтинг отдела не загрузился", () => void rating.refetch())}
          </Card>
        ),
      });
    } else if ((rating.data ?? []).some((row) => row.points > 0)) daySlots.push({ key: "rating", node: <WeekTile rows={rating.data ?? []} index={1} branch /> });
    else daySlots.push({ key: "rating", node: <Folded icon={Trophy} sign="rating" title="Неделя отдела" words="очков за неделю в отделе пока нет" testId="today-quiet-rating" /> });
  }

  // «Лента дня» of his branch (S3): the director's card on his tasks' events; no read yet — no card
  const feedLoad = blockLoad(feed);
  const idByName = useMemo(() => {
    const ids = new Map<string, string | null>();
    for (const person of people.data ?? NO_PEOPLE) ids.set(person.full_name, ids.has(person.full_name) ? null : person.id);
    return ids;
  }, [people.data]);
  const byTitle = useMemo(() => {
    const map = new Map<string, string>();
    for (const task of [...lane.all, ...own].sort((a, b) => a.created_at.localeCompare(b.created_at))) map.set(task.title.trim().toLowerCase(), task.id);
    return map;
  }, [lane.all, own]);
  const feedCard =
    department && !(feed.error instanceof MissingRead) ? (
      <DayFeed
        events={feed.data ?? []}
        loading={feedLoad.kind === "loading"}
        failed={feedLoad.kind === "failed"}
        note={noteOf(feedLoad, "Лента не загрузилась", () => void feed.refetch())}
        now={now}
        idOf={(name) => idByName.get(name) ?? null}
        taskOf={(title) => (title ? (byTitle.get(title.trim().toLowerCase()) ?? null) : null)}
        onOpenTask={openTask}
        etherHrefOf={() => "/desk/ether"}
        emptyWords="Здесь встанет день отдела: кому выдали задачу, кто взял, сдал и чью работу приняли"
        index={0}
      />
    ) : null;

  // «Линия дня» of his branch: its events over the axis, his meetings and his lane's deadlines under it
  const todaysEvents = useMemo(() => (calendarKnown ? events.filter((event) => ymdOfEvent(event) === today || (ymdOfEvent(event) < today && !isOver(event, now))) : NO_EVENTS), [calendarKnown, events, today, now]);
  const line = (
    <DayLine
      feed={department && !(feed.error instanceof MissingRead) ? (feed.data ?? NO_FEED) : NO_FEED}
      events={todaysEvents}
      due={dueToday}
      now={now}
      onOpenTask={openTask}
      loading={(department !== null && feedLoad.kind === "loading") || calendarLoad.kind === "loading"}
    />
  );

  const rowsFailed = rowsLoad.kind === "failed";
  const head = rowsFailed ? (
    <div className="day-card">
      <LoadFailure what="задачи отдела" offline={rowsLoad.offline} busy={false} onRetry={onRetry} />
    </div>
  ) : (
    <DayMoment screen={screen} detail={screen.detail || (department ? "Новая задача — в «Задачах»" : "решений от вас не ждут")} counters={counters} queue={0} act={act} inboxHref={null} />
  );
  const firstName = me.fullName.trim().split(/\s+/)[0] ?? "";

  /* the work of his lane: the decisions and the late ones as carousels (the branch's day stands under them) */
  const workSlots: DaySlot[] = [
    {
      key: "decisions",
      node: (
        <Decisions
          items={work.decisions}
          limit={DECISIONS_SHOWN}
          openId={openId}
          cursorId={null}
          movesOf={movesOf}
          onMove={onMove}
          onOpen={openTask}
          menuOf={menuOf}
          onMenu={(item, event) => context.open(event, menuOf(item))}
          compact={Boolean(openId)}
          now={now}
          drafts={NONE}
          extras={ownRows}
          failed={rowsFailed}
          extrasNote={null}
          extrasUnknown={false}
          links={HEAD_LINKS}
          emptyWords={department ? "Сданная работа отдела, вопросы, просьбы о сроке, отказы и ваши новые поручения встанут сюда" : "Ваши новые поручения встанут сюда"}
        />
      ),
    },
  ];
  if (work.late.length > 0) {
    workSlots.push({
      key: "overdue",
      node: (
        <Overdue
          items={work.late}
          openId={openId}
          cursorId={null}
          movesOf={movesOf}
          onMove={onMove}
          onOpen={openTask}
          menuOf={menuOf}
          onMenu={(item, event) => context.open(event, menuOf(item))}
          now={now}
          drafts={NONE}
          href={HEAD_LINKS.overdue}
        />
      ),
    });
  }

  /* his branch, and what was said to everyone: who of his people has read it */
  const crewSlots: DaySlot[] = [];
  if (department) {
    crewSlots.push({
      key: "people",
      node: (
        <PeopleNowView
          rows={teamRows}
          loading={peopleLoad.kind === "loading" || departmentsLoad.kind === "loading"}
          chosenId={opened ? opened.id : null}
          // the open one's circle is under the veil: a key on it opens nothing anew
          onOpen={(id) => {
            if (id !== opened?.id) openPerson(id);
          }}
          onMenu={(_id, event: MouseEvent) => event.preventDefault()}
          note={
            <>
              {noteOf(teamLoad, "Люди отдела не загрузились", () => {
                void people.refetch();
                void loads.refetch();
              })}
              {unreached ? (
                <p className="text-[13px] leading-[18px] text-muted" title={unreached.title} data-testid="head-today-unreached">
                  <span className="text-warn">{unreached.count}</span>
                  {unreached.rest}
                </p>
              ) : null}
            </>
          }
          failed={peopleLoad.kind === "failed"}
          people={people.data ?? NO_PEOPLE}
          departments={branchTree}
          meId={me.userId}
          empty={<EmptyState title="В отделе пока никого" hint="Людей в отдел добавляет директор или секретарь — в «Команде → Структура»" />}
        />
      ),
    });
  }
  crewSlots.push({
    key: "ether",
    node:
      airKnown && !air.pin ? (
        <Folded icon={Megaphone} sign="ether" title="Эфир" href="/desk/ether" words="объявлений сегодня нет" testId="today-quiet-ether" />
      ) : (
        <DayEther
          pin={air.pin}
          more={air.more}
          // his department's reach (D-245): who of his branch has read it; with no department — the company's
          team={department ? audience : air.team}
          allWords={department ? "в отделе ознакомились все" : undefined}
          director={false}
          loading={airLoad.kind === "loading"}
          note={noteOf(airLoad, "Эфир не загрузился", () => void air.query.refetch())}
          now={now}
          onAnnounce={() => undefined}
          index={0}
        />
      ),
  });

  return (
    <DeskPage width="full">
      <div className="flex w-full min-w-0 flex-col gap-5" data-testid="head-today">
        <PageTitle
          title={headTodayTitle(department)}
          state={{ text: `${dateLine(now)} · ${greeting(now, firstName)}` }}
          actions={rowsLoad.kind === "stale" ? <LoadNote state={rowsLoad} failed="" now={now} onRetry={onRetry} /> : undefined}
        />
        {notice || !department ? (
          <p className="-mt-2 text-[13px] leading-5 text-muted" data-testid={department ? "head-today-away" : "head-today-none"}>
            {notice ?? HEAD_TODAY_NONE}
          </p>
        ) : null}
        <div className="@container">
          <DayColumn
            line={line}
            moment={head}
            pult={null}
            next={
              <DayNext
                visitors={NO_VISITS}
                messages={NO_VISITS}
                onAnswer={() => undefined}
                busyId={null}
                doorNote={null}
                doorFailed={false}
                meeting={meeting}
                upcoming={upcoming}
                calendarNote={calendarLoad.kind === "loading" ? <RowsBone rows={2} /> : calendarLoad.kind === "ready" ? null : noteOf(calendarLoad, "Встречи не загрузились", () => void calendar.refetch())}
                now={now}
                onOpenTask={openTask}
                meId={me.userId}
              />
            }
            work={workSlots}
            feed={feedCard}
            people={crewSlots}
            day={daySlots}
          />
        </div>
      </div>

      {acts.node}
      {context.node}

      {department ? (
        <NewTaskDialog
          open={giveTo !== null}
          onClose={() => setGiveTo(null)}
          people={branchPeople}
          head={{ id: me.userId, full_name: me.fullName }}
          departmentId={department.id}
          companyId={me.companyId}
          preset={giveTo ? [giveTo] : []}
        />
      ) : null}

      {/* the person's window first, a task's after it: a task opened from the card stands over it */}
      {department && opened ? (
        <PersonWindow id={opened.id} onClose={closePerson}>
          <PersonHome
            person={opened}
            branch={branch}
            row={teamRows.find((row) => row.id === opened.id) ?? null}
            tasks={runsByPerson.get(opened.id) ?? NO_TASKS}
            theirs={quietByPerson.get(opened.id) ?? NO_TASKS}
            now={now}
            onGive={givable(opened) ? () => setGiveTo(opened.id) : null}
            onOpenTask={openTask}
            menuOf={(task) => acts.menu(task, { onOpenRow: () => openTask(task.id) })}
            onMenu={(task, event) => {
              event.preventDefault();
              context.open(event, acts.menu(task, { onOpenRow: () => openTask(task.id) }));
            }}
          />
        </PersonWindow>
      ) : null}
      {openId && byId.has(openId) ? (
        <InPanel panelKey={`task:${openId}`} onClose={closeTask} size="wide">
          <TaskPanel
            key={openId}
            wide
            taskId={openId}
            me={me}
            row={byId.get(openId)}
            base={taggedActions(actions, flow.mark)}
            now={now}
            pointsEnabled={false}
            onOpenTask={openTask}
            onClose={closeTask}
            next={flow.next}
            focusToken={focus === openId ? 1 : 0}
            onFocused={() => setFocus(null)}
            editToken={editFor === openId ? 1 : 0}
            onEditing={() => setEditFor(null)}
            bodyKeys={false}
            limits={limits}
          />
        </InPanel>
      ) : null}
    </DeskPage>
  );
}

function groupBy<T extends { assignee_id: string }>(tasks: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const task of tasks) {
    const list = map.get(task.assignee_id);
    if (list) list.push(task);
    else map.set(task.assignee_id, [task]);
  }
  return map;
}

const DATE = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Aqtobe" });

/** «вторник, 3 ноября» — the head's quiet line, as the director's. */
function dateLine(now: Date): string {
  return DATE.format(now);
}
