"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { EtherNews } from "@/components/home/employee/EtherNews";
import { DayCalls, MyDay } from "@/components/home/employee/MyDay";
import { MyWork } from "@/components/home/employee/MyWork";
import { useNotifications } from "@/components/home/employee/useNotifications";
import { ActionButton, Badge, FoldRow, Follow, GlideGroup, HomeIcon, LineRow, NEWS_MS, Rise, ToneCard, useOpen, useStand, type VerdictNews } from "@/components/home/kit";
import { decisionNewsTouch, remindSound } from "@/components/home/kit/feel";
import { HOME_LOOK, LOOK_CLASS, LookProvider, type HomeLook } from "@/components/home/kit/look";
import { SetupEntry } from "@/components/setup/SetupEntry";
import { GiveSheet, type GiveWho } from "@/components/tasks/give/GiveSheet";
import { useDirectorControls } from "@/components/tasks/list/useDirectorControls";
import { useEmployeeControls } from "@/components/tasks/list/useEmployeeControls";
import { useRemindDailyReport } from "@/lib/daily-report/actions";
import { reportsHand } from "@/lib/daily-report/hand";
import { useTeamDailyReportDay } from "@/lib/daily-report/queries";
import type { TeamDay } from "@/lib/daily-report/types";
import { todayYmd } from "@/lib/datetime/calendar";
import { useBranchPushReach, useBranchRating } from "@/lib/desk/head-today-queries";
import { cameBackAsItWas, leftMarks } from "@/lib/home/news";
import { standInNotice, teamDesk, teamVerdict } from "@/lib/home/team/figures";
import { homeWaits, ownHint, ownQuiet, teamHello } from "@/lib/home/team/folds";
import { giveHints, peopleLanes, teamLoad, teamPeople } from "@/lib/home/team/people";
import { burningFigure, nudgeTargets, ratingFigure, reachFigure, remindGap, remindGapWords, reportDebtors, reportsFigure } from "@/lib/home/team/signals";
import { useNamesKey } from "@/lib/people/names";
import type { Department } from "@/lib/people/org";
import { useDepartments, useMyBranch } from "@/lib/people/org-queries";
import { usePeople, type Person } from "@/lib/people/queries";
import { usePointsEnabled, type RatingRow } from "@/lib/points/queries";
import type { BoardTask } from "@/lib/pulse/board";
import { arrivedDecisions, describeDecisions } from "@/lib/pulse/head";
import { useDelegatingStore } from "@/lib/tasks/delegating";
import { canDelegate, doerBelow, type HeadTree, type Reach } from "@/lib/tasks/department";
import { useBossWords, useHeadTasks, useHeadTree } from "@/lib/tasks/department-queries";
import { GIVE_LIMITS } from "@/lib/tasks/give";
import { standInsOf } from "@/lib/tasks/head-view";
import { usePatience } from "@/lib/tasks/load-state";
import { useTaskActions, type TaskActions } from "@/lib/tasks/mutations";
import { usePulseBoard, type Me, type TaskWithPeople } from "@/lib/tasks/queries";
import { useNow } from "@/lib/useNow";

import { Decisions, type DecisionControls } from "./Decisions";
import styles from "./head.module.css";
import { HeadActions } from "./HeadActions";
import { HeadHomeSkeleton } from "./HeadHomeSkeleton";
import { HeadRelay } from "./HeadRelay";
import { HeadVerdict } from "./HeadVerdict";
import { TeamPeople } from "./TeamPeople";
import { TeamBurning, TeamNudges, TeamReports, TeamWeek, type ReportsSignal } from "./TeamSignals";
import { SliceSheet, type SliceKey } from "./TeamSlices";
import { TeamTiles } from "./TeamTiles";

const DEPARTMENT_HREF = "/tasks?view=department";
const REPORTS_HREF = "/reports";
const RATING_HREF = "/rating";
const OWN_HREF = "/tasks";
/** The route takes at most this many people a call (`/api/reports/remind`). */
const REMIND_AT_ONCE = 100;

const NO_ROWS: BoardTask[] = [];
const NO_OWN: TaskWithPeople[] = [];
const NO_PEOPLE: Person[] = [];

/**
 * The home of a head of a department (D-264): the dashboard of his team with his own moves on it,
 * and his own work and day under it (the employee's blocks, as they are). This part reads — the
 * department's work, the people, the branch's own reads of D-245 (reports, push reach, the week of
 * points) — through the hooks the «Отдел» tab and the computer's «Сегодня» read, nothing of its own;
 * `HeadHomeView` draws.
 */
export function HeadHome({ me }: { me: Me }) {
  // a namesake on screen gets the surname's initial once the roster has come (D-146)
  useNamesKey();
  const { department, branch, reach } = useMyBranch(me.userId, true);
  const rows = useHeadTasks(me.userId, reach, true);
  // who the nearest head of each task is (D-224), who is away (D-236)
  const tree = useHeadTree(true);
  // «у руководителя» or «у директора» follows the department tree (D-222)
  useBossWords(true);
  // his own orders as his work block reads them — the board of his rows, patched from the socket's
  // payload: the line on top and the cards under it change in one frame, never one before the other
  const own = usePulseBoard(me);
  const people = usePeople();
  const departments = useDepartments();
  const actions = useTaskActions(me);
  const now = useNow();
  const pointsOn = usePointsEnabled().data === true;
  const rating = useBranchRating(pointsOn);
  const unreached = useBranchPushReach(true);
  const reports = useTeamDailyReportDay(todayYmd(now), me.companyId, true);
  const remind = useRemindDailyReport();
  // a base that keeps silent past the patience is, to the person, a base that failed (D-266)
  const patience = usePatience(!rows.data && !rows.isError);

  // a read that failed, keeps silent or waits for the network with nothing kept (D-127): the screen does
  // not hang on its skeleton — it says so and stands on his own work, as «Дела» does
  if (!rows.data && (rows.isError || rows.fetchStatus === "paused" || patience.late)) {
    return (
      <main className="flex flex-1 flex-col gap-3 px-4 pb-[var(--tabbar-space)] pt-3" data-testid="home-head" data-verdict="failed">
        <ToneCard tone="muted" weight="quiet" className="flex flex-col items-center gap-3 px-4 py-6 text-center" testId="head-failed">
          <Badge icon="bellOff" tone="muted" look="still" size={44} />
          <p className="font-display text-[17px] font-bold leading-[22px] text-text">Не получилось загрузить дела отдела</p>
          <ActionButton
            size="md"
            variant="secondary"
            block={false}
            onClick={() => {
              patience.restart();
              void rows.refetch();
            }}
          >
            Повторить
          </ActionButton>
        </ToneCard>
        <MyWork me={me} compact />
        <MyDay me={me} />
      </main>
    );
  }
  if (!rows.data) return <HeadHomeSkeleton />;
  return (
    <HeadHomeView
      me={me}
      department={department}
      branch={branch}
      reach={reach}
      tree={tree}
      rows={rows.data}
      own={own.data ?? NO_OWN}
      ownReady={own.data !== undefined}
      staff={people.data ?? NO_PEOPLE}
      departments={departments.data}
      actions={actions}
      now={now}
      unreached={unreached.data}
      rating={pointsOn ? rating.data : undefined}
      reportsDay={reports.data}
      onRemindReports={(userIds) => remind.mutate({ userIds })}
      remindPending={remind.isPending}
      side={ownOf(me)}
    />
  );
}

/**
 * The head's own side of the home — the employee's blocks, as they are — by the places the view
 * gives them: «Эфир» first (compact while something waits for his tap, one line while two kinds of
 * it do), his orders that call him among his moves (`lift`), the evening's report of his day as a row
 * under them (`reportLift`), what else waits for his answer, then — under the row «Ваши дела» — his
 * orders in his own hands that do not call, and nothing else (what he passed down or handed in is
 * the view's own block, `apart`); the rest of his day closes the screen.
 */
export type OwnSide = {
  ether: (compact: boolean | "tight") => ReactNode;
  /**
   * his orders; `lift` — the node every order of his own that calls is drawn into (a new one, one
   * sent back, one late, one with its deadline hours away), `reportLift` — the node the evening's
   * report of his day is drawn into as a row; `rest` — «Ваши дела» is open: the orders that do not
   * call are drawn in place as cards of their groups, with no «Главное сейчас» among them (`plain`);
   * folded, the block still lives — it draws into the nodes and holds the sheets; `apart` — his orders
   * the view draws as a block of its own («Делегировано», «Сдано директору»): not drawn here at all
   */
  work: (lift: HTMLElement | null, reportLift: HTMLElement | null, rest: boolean, apart: ReadonlySet<string>) => ReactNode;
  /** the unread word, an invitation waiting for «Буду / Не смогу» */
  calls: ReactNode;
  /** the rest of his day, at the foot of the screen; `setup` — the phone's own line is drawn there (it is not on top) */
  day: (setup: boolean) => ReactNode;
};

export function ownOf(me: Me): OwnSide {
  return {
    // «Эфир» first, only while there is an announcement he has not acknowledged (the employee's own card)
    ether: (compact) => <EtherNews me={me} compact={compact} />,
    // his own orders: what calls him — among his moves on top, the rest under the department's — the cards
    // and their keys, without the day's ring: the department's numbers are the numbers of this screen
    work: (lift, reportLift, rest, apart) => <MyWork me={me} compact plain lift={lift} liftAll reportLift={reportLift} rest={rest} apart={apart} />,
    calls: <DayCalls me={me} />,
    // the meetings with no invitation among them are one row here («Встречи · N»), opened in place
    day: (setup) => <MyDay me={me} part="rest" setup={setup} fold="head" />,
  };
}

// news of a decision brings the cards of the decisions under the thumb — past the late ones, which stand over them
const toDecisions = () => (document.getElementById("head-moves-decisions") ?? document.getElementById("head-decisions"))?.scrollIntoView({ behavior: "smooth", block: "start" });

/**
 * The head's home drawn from what was read: everything that is counted is folded by `lib/home/team`
 * over the rules of «Отдел», so a number here, on the «Дела» tab and in «Отдел» is one number. Top to
 * bottom by what asks for him first: news of «Эфир», the state in one line (his own orders that call
 * are in it, before the department's) — under it, quietly, whose decisions he makes while that head
 * is away (D-236) and the phone's own line while no push reaches this phone — his own moves (always
 * in one place), his own orders that call
 * — a new one, one sent back, one late, one with its deadline hours away — as their cards with
 * their keys (the director waits for «Принял»: nothing of his own is first heard of three screens
 * down), what is late and what waits for his decision (decided right here), the evening's report of
 * his own day as a row, what else waits for his answer (the unread word, an invitation), his own
 * orders out of his hands (`HeadRelay`, D-269) — passed down to his people, each with its stage
 * «Делегирована», the step of the work below and its deadline, and handed in to whoever checks them
 * — so an order he passed down never leaves his home while it is open, the numbers
 * in one row of four — a tile opens the list of what it counts — the orders nobody takes («Напомнить») and the
 * deadlines near. Everything that does not wait for his tap is folded into rows with a number, opened
 * in place and remembered (`lib/home/team/folds`, the homes' one memory): today's reports, the people
 * — open by themselves on a day when nothing waits — his own orders that do not call («Ваши дела»:
 * those cards and nothing else) and the week of points: good to know, never urgent. The foot of the
 * screen is the rest of his own day — the meetings, the report, his points — and the plain ways
 * further: «Эфир», «Все дела». One base for every number of people: the department without himself;
 * who is not at work is said in words beside it. A heavy day is about two screens long, and back
 * from a task's screen the home stands as it was left. The blocks are memoised and get stable
 * handlers: a tap redraws what it changed, not the screen. The sandbox draws this very view from fixtures.
 */
export function HeadHomeView({
  me,
  department,
  branch,
  reach,
  tree,
  rows,
  own,
  ownReady = true,
  staff,
  departments,
  actions,
  now,
  unreached,
  rating,
  reportsDay,
  onRemindReports,
  remindPending = false,
  side = null,
  look = HOME_LOOK,
}: {
  me: Me;
  department: Department | null;
  /** the people under him: whom he may give work to */
  branch: ReadonlySet<string>;
  reach: Reach;
  tree: HeadTree | undefined;
  /** the department's work (`useHeadTasks`) */
  rows: readonly BoardTask[];
  /** his own orders (`useMyTasks`) */
  own: readonly TaskWithPeople[];
  /** his own orders are read: until then nobody knows whether the day is calm */
  ownReady?: boolean;
  staff: readonly Person[];
  departments: readonly Department[] | undefined;
  actions: TaskActions;
  now: Date;
  /** whom pushes do not reach (`useBranchPushReach`); undefined — the read is not there */
  unreached: ReadonlySet<string> | undefined;
  /** the branch's week of points; undefined — the company does not play, or the read is not there */
  rating: readonly RatingRow[] | undefined;
  /** today's reports of the branch; undefined — not read */
  reportsDay: TeamDay | undefined;
  onRemindReports: (userIds: string[]) => void;
  remindPending?: boolean;
  /** his own side: «Эфир», his orders, what waits for his answer, his day — the employee's blocks */
  side?: OwnSide | null;
  /** how the screen is dressed (`kit/look`); the sandbox shows both */
  look?: HomeLook;
}) {
  const who = useMemo(() => ({ userId: me.userId, role: me.role }), [me.userId, me.role]);
  // «Делегировать» tapped and on its way: the order is passed down from the tap on (D-269), not when the server has made the subtask
  const passing = useDelegatingStore((state) => state.byTask);
  const desk = useMemo(() => teamDesk(rows.length > 0 ? rows : NO_ROWS, own, who, reach, tree, now, { noPush: unreached, passing }), [rows, own, who, reach, tree, now, unreached, passing]);
  const verdict = useMemo(() => teamVerdict(desk), [desk]);
  const people = useMemo(() => teamPeople(staff, desk, who, branch, departments, tree, now, { unreached }), [staff, desk, who, branch, departments, tree, now, unreached]);
  const lanes = useMemo(() => peopleLanes(people, staff, departments, department?.id), [people, staff, departments, department?.id]);
  const load = useMemo(() => teamLoad(people), [people]);
  const burning = useMemo(() => burningFigure(desk.listed, now), [desk.listed, now]);
  const standIns = useMemo(() => standInsOf(desk.all, who, tree), [desk.all, who, tree]);
  // «Напомнить»: the untaken orders he runs, one a person; away himself, nothing calls him (D-236)
  const untaken = useMemo(() => (desk.away ? [] : nudgeTargets(desk.listed, desk.stale)), [desk.away, desk.listed, desk.stale]);
  const reports = reportsFigure(reportsDay);
  const debtors = useMemo(() => reportDebtors(reportsDay), [reportsDay]);
  const reachSaid = reachFigure(people, unreached);
  const week = useMemo(() => ratingFigure(rating), [rating]);
  const delegable = useMemo(() => own.filter((task) => canDelegate(task, who, branch.size > 0, desk.passedDown(task.id))), [own, who, branch, desk]);
  // «Новая задача» knows what this screen shows: the word under each circle, the free first, «Весь отдел»
  const giveWho = useMemo<GiveWho>(() => {
    const hints = giveHints(people, lanes, GIVE_LIMITS.people);
    return { group: hints.group ?? undefined, notes: hints.notes, firstIds: hints.firstIds };
  }, [people, lanes]);

  /* ---- the keys: the very controls of «Отдел», in the head's words ---- */
  const byId = useMemo(() => new Map(desk.all.map((task) => [task.id, task])), [desk.all]);
  // «Напомнить» is heard as something sent, whichever way it is pressed — its row, a decision's key,
  // «Ещё» (`kit/feel`); every other move keeps the sound of the one place that writes it
  const heard: TaskActions = {
    ...actions,
    nudge: (input) => {
      remindSound();
      actions.nudge(input);
    },
  };
  const controls = useDirectorControls({
    base: heard,
    companyId: me.companyId,
    tasks: desk.all,
    questionOf: (id) => byId.get(id)?.question ?? null,
    requestOf: (id) => byId.get(id)?.time_request ?? null,
    suggestionOf: (id) => byId.get(id)?.suggestion ?? null,
    now,
    viewer: who,
    onlyIds: branch,
    doerOf: (id) => doerBelow(desk.all, id)?.assignee?.full_name,
  });
  // «Делегировать» of his own order: the holder's control, «Кому делегировать?» of D-223
  const holder = useEmployeeControls({ actions, companyId: me.companyId, tasks: own, branch, me: who });
  // «Новая задача» open, with the person it was opened for
  const [giving, setGiving] = useState<{ preset: string | null } | null>(null);
  // where his own orders that call him are drawn (`MyWork lift`), and the evening's report of his day (`reportLift`)
  const [ownSlot, setOwnSlot] = useState<HTMLDivElement | null>(null);
  const [reportSlot, setReportSlot] = useState<HTMLDivElement | null>(null);
  // the list of a tile's own tasks, open
  const [slice, setSlice] = useState<SliceKey | null>(null);

  /* ---- what stands folded: everything that does not wait for his own tap (`lib/home/team/folds`) ---- */
  // a calm day is its people: they stand open. Decided once a visit, when his own orders are read too —
  // news that comes while he looks folds nothing under his thumb; his own hand stands over the rule
  const waits = homeWaits(desk.figures, untaken.length);
  const [calm, setCalm] = useState<boolean | null>(ownReady ? !waits : null);
  if (calm === null && ownReady) setCalm(!waits);
  // «Сдано директору» opens by itself once nothing on the screen calls him — and is not folded again
  // under his thumb by what comes after: his «Принять» of the last decision shows where the order went
  const [quietSeen, setQuietSeen] = useState(ownReady && !waits);
  if (!quietSeen && ownReady && !waits) setQuietSeen(true);
  // what his work block leaves to the block of its own — one identity while the same orders are in it:
  // the minute clock does not redraw «Ваши дела»
  const apartKey = [...desk.chain.apart].sort().join(",");
  const apart = useMemo<ReadonlySet<string>>(() => new Set(apartKey ? apartKey.split(",") : []), [apartKey]);
  // «Ваши дела»: his orders in his own hands that do not call — the row's number is the number of cards under it
  const ownRest = useMemo(() => ownQuiet(own, now, desk.passedDown, apart), [own, now, desk, apart]);
  const [ownOpen, setOwnOpen] = useOpen("head:own", false);
  // how many kinds of what waits for his tap stand on top, one under another
  const stacked = Number(desk.figures.ownCalls > 0) + Number(desk.figures.late > 0) + Number(desk.queue.length > desk.figures.late);
  // no push reaches this phone: the line about it stands right under the state, as on the employee's
  // home — and steps under the cards on a day when two kinds of them stand on top, so the first key of
  // the last of them is still on the first screen
  const notifications = useNotifications();
  const setupTop = notifications === "off";
  const setupLine = setupTop ? (
    <Follow className="-my-1 empty:hidden" testId="home-setup-top">
      <SetupEntry from="feed" roomy />
    </Follow>
  ) : null;
  // whose decisions he makes while that head is away (D-236)
  const standsFor = standInNotice(desk.standsFor);

  /* ---- a decision that has just come is news: said where the state is said, its card flashes ---- */
  const decisions = useMemo(() => desk.queue.filter((item) => item.reason !== "overdue").map((item) => item.task), [desk.queue]);
  const [seen, setSeen] = useState(decisions);
  const [news, setNews] = useState<(VerdictNews & { quote?: string }) | null>(null);
  const [arrived, setArrived] = useState<ReadonlySet<string>>(() => new Set());
  const [newsKey, setNewsKey] = useState(0);
  // the decisions his own move took away, as they left: one that comes back as it was is his
  // «Отменить» (or a write the server refused), not work somebody has just sent
  const [left, setLeft] = useState<ReadonlyMap<string, string>>(() => new Map());
  if (seen !== decisions) {
    setSeen(decisions);
    setLeft(leftMarks(seen, decisions, left));
    const fresh = decisions.filter((task) => !cameBackAsItWas(task, left));
    const came = arrivedDecisions(seen, fresh);
    const said = describeDecisions(seen, fresh);
    const last = said[said.length - 1];
    if (came.length > 0 && last) {
      setNewsKey(newsKey + 1);
      setArrived(new Set(came));
      // «На приёмку · Стас: «Обновить прайс»» — who and what in the line, the task quietly under it
      const cut = last.text.indexOf(": ");
      setNews({ id: `head:${newsKey + 1}`, text: cut > 0 ? last.text.slice(0, cut) : last.text, quote: cut > 0 ? last.text.slice(cut + 2) : undefined, tone: last.tone });
    }
  }
  useEffect(() => {
    if (!news) return;
    const timer = setTimeout(() => setNews(null), NEWS_MS);
    return () => clearTimeout(timer);
  }, [news]);
  // felt once, the way a new order of his own is (`kit/feel`): several at once, or one after another
  // within a moment, are one touch
  const touched = useRef(0);
  useEffect(() => {
    if (newsKey === 0 || touched.current === newsKey) return;
    touched.current = newsKey;
    decisionNewsTouch();
  }, [newsKey]);

  // the blocks are memoised: the handlers they get keep one identity and read the latest controls
  const live = useRef({ controls, holder });
  useEffect(() => {
    live.current = { controls, holder };
  });
  const [steady] = useState(() => {
    const decisions: DecisionControls = {
      press: (action, task) => live.current.controls.press(action, task),
      answer: (task, text, deadlineIso) => live.current.controls.answer(task, text, deadlineIso),
      more: (task, shown) => live.current.controls.more(task, shown),
    };
    return {
      decisions,
      nudge: (task: BoardTask) => live.current.controls.press("nudge", task),
      delegate: (task: TaskWithPeople) => live.current.holder.press("delegate", task),
      give: () => setGiving({ preset: null }),
      giveTo: (personId: string) => setGiving({ preset: personId }),
      slice: (key: SliceKey) => setSlice(key),
      late: () => setSlice("late"),
      closeSlice: () => setSlice(null),
    };
  });

  const count = people.length;
  // the people of the department without himself — the base of every number of people on the screen
  const hello = teamHello(department?.name, load);
  const mayRemind = Boolean(reportsHand(me.role)?.remind);
  const bare = count === 0 && desk.figures.open === 0;
  const askable = useMemo(() => (mayRemind ? debtors.askable.slice(0, REMIND_AT_ONCE).map((row) => row.user_id) : []), [mayRemind, debtors]);
  // why «Напомнить · N» is fewer than those who have not handed in
  const gap = useMemo(() => remindGapWords(remindGap(reportsDay, unreached)), [reportsDay, unreached]);
  const reportsSignal = useMemo<ReportsSignal | null>(
    () =>
      reports
        ? {
            figure: reports,
            waiting: debtors.waiting,
            askable: askable.length,
            gap,
            // the same «Напомнить», to everybody who owes a report: heard the same
            onRemind: () => {
              remindSound();
              onRemindReports(askable);
            },
            pending: remindPending,
          }
        : null,
    // `reports` is a fresh object a render; its numbers are what it says
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reports?.submitted, reports?.due, reports?.off, reports?.done, debtors, askable, gap, onRemindReports, remindPending],
  );
  const reachMissing = reachSaid?.missing.map((one) => one.id).join(",");
  // the same people — the same figure: the signals' card does not redraw for a new object
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reachSignal = useMemo(() => reachSaid, [reachSaid?.ok, reachSaid?.total, reachMissing]);
  // come back to by the history, the home stands as it was left: no cascade a second time
  const stand = useStand();
  let i = 0;

  return (
    <main className={`flex flex-1 flex-col gap-3 px-4 pb-[var(--tabbar-space)] pt-3 ${LOOK_CLASS}`} data-testid="home-head" data-verdict={verdict.kind} data-look={look} {...stand}>
      {/* one group: a decision that leaves or opens moves everything under it in one glide */}
      <LookProvider look={look}>
      <GlideGroup>
      {/* something waits for his own tap: «Эфир» over it is the compact card; two kinds of it stand
          under one another — his own orders, the late, the decisions — and it is one line, so the
          first key of the last of them is still on the first screen */}
      {side?.ether(stacked >= 2 ? "tight" : stacked === 1)}
      <Rise i={i++} className="min-h-[59px] pt-1">
        <HeadVerdict hello={hello} verdict={verdict} news={news} onNews={toDecisions} />
        {/* he decides for a head who is away: said once, under the state, where every decision on the screen reads it */}
        {standsFor ? (
          <p className="mt-2 flex items-start gap-2 rounded-[14px] bg-surface px-3 py-2 text-[13px] leading-[18px] text-text/80 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--border)_80%,transparent)]" data-testid="head-standin">
            <span className="mt-px flex shrink-0 text-warn">
              <HomeIcon name="delegate" size={16} />
            </span>
            {standsFor}
          </p>
        ) : null}
      </Rise>

      {stacked >= 2 ? null : setupLine}

      <Rise i={i++}>
        <HeadActions onGive={steady.give} canGive={branch.size > 0} calm={!waits} delegable={delegable} onDelegate={steady.delegate} now={now} />
      </Rise>

      {/* his own orders that call him — the cards themselves with their keys, drawn here by his work block */}
      {side ? <div ref={setOwnSlot} className={styles.ownSlot} data-testid="head-own-call" /> : null}

      {/* always there: the last decision of the day still stands for its answer after it has left the queue */}
      <Decisions
        queue={desk.queue}
        now={now}
        controls={steady.decisions}
        delegates={desk.delegates}
        standIns={standIns}
        noPush={unreached}
        onlyIds={branch}
        arrived={arrived}
        moreHref={DEPARTMENT_HREF}
        onMoreLate={steady.late}
        leads={desk.figures.ownCalls === 0}
        i={desk.queue.length > 0 ? i++ : i}
      />

      {/* his own report of the day, in the evening — a row drawn here by his work block: after the people who wait for him */}
      {side ? <div ref={setReportSlot} className={styles.reportSlot} data-testid="head-report" /> : null}

      {/* what else waits for his answer: the unread word, an invitation */}
      {side?.calls}

      {stacked >= 2 ? setupLine : null}

      {/* his own orders out of his hands — passed down (three cards, the rest one row), handed in (a folded row): under what waits for him */}
      {side && apart.size > 0 ? (
        <Rise i={i++}>
          <HeadRelay chain={desk.chain} now={now} handedOpen={quietSeen} i={i} />
        </Rise>
      ) : null}

      {/* a department with nobody in it and nothing open has no numbers to show: a sheet of zeros says nothing */}
      {bare ? null : (
        <Rise i={i++}>
          <TeamTiles figures={desk.figures} onSlice={steady.slice} />
        </Rise>
      )}

      {/* an order nobody takes waits for his «Напомнить»: a card of its own, never folded */}
      {!bare && untaken.length > 0 ? (
        <Rise i={i++}>
          <TeamNudges untaken={untaken} onNudge={steady.nudge} noPush={unreached} now={now} />
        </Rise>
      ) : null}

      {/* a deadline that falls today asks for an eye now: the row is always on the screen */}
      {!bare && burning ? (
        <Rise i={i++}>
          <TeamBurning burning={burning} now={now} />
        </Rise>
      ) : null}

      {/* from here down — what does not wait for his tap: rows with a number, opened in place */}
      {bare ? null : (
        <Rise i={i++}>
          <TeamReports reports={reportsSignal} href={REPORTS_HREF} i={i} />
        </Rise>
      )}

      <Rise i={i++}>
        <TeamPeople people={people} lanes={lanes} load={load} reach={reachSignal} tasks={desk.all} quiet={desk.quiet} now={now} onGive={steady.giveTo} moreHref={DEPARTMENT_HREF} openByDefault={calm ?? false} i={i} />
      </Rise>

      {side ? (
        <>
          {/* the screen about himself: the orders he holds that do not call — those cards and nothing else */}
          <Rise i={i++}>
            <FoldRow icon="person" title="Ваши дела" count={ownRest.count > 0 ? ownRest.count : undefined} hint={ownHint(ownRest, desk.figures.ownCalls, { passed: desk.figures.ownPassed, handed: desk.figures.ownHanded })} open={ownOpen} onToggle={() => setOwnOpen(!ownOpen)} testId="head-own-fold" />
          </Rise>
          {/* his work block lives whether the row is open or not: it draws his orders that call into the
              places on top (`lift`) and holds their sheets; folded, it draws nothing here */}
          <div id="head-own-work" className="contents">
            {side.work(ownSlot, reportSlot, ownOpen, apart)}
          </div>
        </>
      ) : null}

      {/* the week's points: good to know, never urgent */}
      {week && !bare ? (
        <Rise i={i++}>
          <TeamWeek figure={week} href={RATING_HREF} i={i} />
        </Rise>
      ) : null}

      {side ? (
        <>
          {/* the foot of the screen: the rest of his own day — the meetings, the report, his points, the way to «Эфир» … */}
          <div id="head-own-day" className="contents">
            {side.day(!setupTop)}
          </div>
          {/* … and to the whole list of his orders: a plain row, as «Эфир» over it */}
          <Rise i={i++} className="flex flex-col">
            <LineRow href={OWN_HREF} icon="checks" look="still" title="Все дела" sub="ваши задачи списком" linkTestId="head-all-tasks" />
          </Rise>
        </>
      ) : null}
      </GlideGroup>

      {controls.sheets}
      {holder.sheets}
      <SliceSheet open={slice} onClose={steady.closeSlice} slices={desk.slices} stale={desk.stale} noPush={unreached} delegates={desk.delegates} now={now} moreHref={DEPARTMENT_HREF} />
      {/* «Новая задача» (D-227): by hand, to the people of the branch */}
      <GiveSheet
        open={giving !== null}
        onClose={() => setGiving(null)}
        branch={branch}
        head={{ id: me.userId, full_name: me.fullName }}
        departmentId={department?.id ?? null}
        companyId={me.companyId}
        preset={giving?.preset ?? null}
        who={giveWho}
      />
      </LookProvider>
    </main>
  );
}
