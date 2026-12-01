"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, ViewTransition, type KeyboardEvent, type MouseEvent } from "react";

import { useDeskParams } from "@/components/desk/DeskAddress";
import { useDeskScope } from "@/components/desk/DeskScope";
import { DataGrid } from "@/components/desk/ui/DataGrid";
import { InPanel, useDeskPanel } from "@/components/desk/ui/DeskPanel";
import { Face, useAvatars } from "@/components/desk/ui/Face";
import { useContextMenu, type MenuItem } from "@/components/desk/ui/Menu";
import { DeskPage, PageTitle } from "@/components/desk/ui/PageTitle";
import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import { RecurrenceSection } from "@/components/recurrence/RecurrenceSection";
import { Button } from "@/components/ui/Button";
import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";
import { toast } from "@/components/ui/Toast";
import { appendPage, inRange, parseRange, rowsLeft, type DayRange } from "@/lib/desk/archive";
import { useDraftTasks } from "@/lib/desk/drafts";
import { readLanes, subscribeFrame, writeLanes } from "@/lib/desk/frame";
import { isPlainKey } from "@/lib/desk/keys";
import { SWITCH_SWAP } from "@/lib/desk/motion";
import { shortName, useNamesKey } from "@/lib/people/names";
import { useGoneIds, usePeople } from "@/lib/people/queries";
import { HELD_STATUS, type BoardTask } from "@/lib/pulse/board";
import { usePushHealth } from "@/lib/push/health-query";
import { useRecurrenceRulesSettled } from "@/lib/recurrence/queries";
import { useHydrated } from "@/lib/useHydrated";
import { useNow } from "@/lib/useNow";
import { noPushIds } from "@/lib/tasks/attention";
import { queueOf } from "@/lib/tasks/desk";
import { usePurgeClosed, useTaskActions } from "@/lib/tasks/mutations";
import { closedAtOf, directorScreen, directorTabOf, matchesQuery, peopleLoad, type DirectorTab, type Section } from "@/lib/tasks/overview";
import { useClosedPages, useMe, useSentTasks, useTaskArchive, useTaskSearch, type Me, type TaskWithPeople } from "@/lib/tasks/queries";
import { delegatesByParent, doerStatus } from "@/lib/tasks/department";
import { useDepartmentClosedPages, useEveryDepartmentTask } from "@/lib/tasks/department-queries";
import {
  departmentFolded,
  departmentGroups,
  departmentLine,
  departmentsReached,
  departmentTone,
  deskTabOf,
  doerWords,
  fitsWhose,
  issuerWord,
  laneByDepartment,
  matchesDepartmentName,
  parseWhose,
  whoseRows,
  type Whose,
} from "@/lib/desk/departments";
import { useTaskReceipts } from "@/lib/tasks/receipts";
import { isOverdue } from "@/lib/tasks/status-text";
import { deadlineCap } from "@/lib/desk/deadline-cap";

import {
  archiveStatusOf,
  groupChoices,
  groupOf,
  loadStateOf,
  matchesDue,
  matchesStatus,
  parseDue,
  parseStatus,
  parseTab,
  receiptIds,
  rowKeys,
  rowMoves,
  TABS,
  tableSections,
  worstLoad,
  type DueFilter,
  type LoadState,
  type Move,
  type StatusFilter,
} from "@/lib/desk/tasks";
import { taggedActions, useDirectorBoard, useWidthBucket, writeParams } from "./flow";
import { FailedScreen, LoadFailure, LoadNote } from "./LoadState";
import { DESK_NEW_TASK, MomentBar, momentAct, type MomentCounter } from "./MomentBar";
import { BulkBar, PurgeDialog, TasksEmpty, TasksToolbar, WhoseSegment } from "./TableParts";
import { TaskCards, type CardGroup } from "./TaskCards";
import { taskColumns } from "./taskColumns";
import { pressTaskKey } from "./taskKeys";
import { TaskPanel } from "./TaskPanel";
import { useCallFirst } from "./RowMoves";
import { useRowActs } from "./useRowActs";
import { rowsOnScreen, useTaskSelection } from "./useTaskSelection";
import { useDeskDepartments, useDeskOwnBoard, type DeskDepartments } from "./useDeskDepartments";

/**
 * The screen's frame while the lists land: the head, the moment (the archive has none), the tool
 * bar, then the open tasks' cards — or the archive's rows (`cards={false}`).
 */
export function TasksSkeleton({ moment = true, cards = moment, lanes: always = false }: { moment?: boolean; cards?: boolean; lanes?: boolean }) {
  // a company with departments has «Мои · Отделы · Все» under the title: the line keeps its room
  // (D-233); a head's screen always has its «Мои дела · Отдел» there (`lanes`, D-240)
  const remembered = useSyncExternalStore(subscribeFrame, readLanes, () => false);
  const lanes = always || remembered;
  return (
    <DeskPage width="full">
      <div className="flex flex-col gap-3">
        <PageTitle title="Задачи" />
        {lanes && cards ? (
          <SkeletonGroup className="flex h-11 items-center">
            <Bone h={38} w={284} />
          </SkeletonGroup>
        ) : null}
      </div>
      <SkeletonGroup className="tasks-skel flex flex-col gap-3.5" grow>
        {/* the moment's own box, so nothing moves when it lands */}
        {moment ? (
          <div className="desk-total">
            <div className="flex h-11 items-center gap-4">
              <Bone h={36} w={32} />
              <Bone h={18} w={240} />
            </div>
          </div>
        ) : null}
        <div className="tasks-skel-bar flex h-8 items-center">
          <Bone h={14} w="56%" />
        </div>
        {cards ? (
          <div className="tasks-skel-cards">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="flex flex-col gap-3">
                <Bone h={14} w="46%" />
                <Bone h={18} w="88%" />
                <Bone h={18} w="62%" />
                <div className="mt-auto">
                  <Bone h={14} w="70%" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="tasks-skel-grid desk-list">
            {Array.from({ length: 10 }, (_, index) => (
              <div key={index} className="flex h-[34px] items-center">
                <Bone h={14} w="72%" />
              </div>
            ))}
          </div>
        )}
      </SkeletonGroup>
    </DeskPage>
  );
}

/**
 * «Задачи» of the desk (tasks/022 A, D-154): the director's dashboard over the same data and
 * actions as the phone's «Задачи» (D-83) — the moment as one total, the three piles as a table
 * grouped by reason, person or deadline, the row's two moves under the hand, filters, and the
 * task in the right-hand panel that goes on to the next one after the director's move. Wave 3:
 * rows of 34 px with columns as wide as their words, a right click for a row's menu, rows marked
 * with Ctrl/Shift and X for a reminder, a new date or a recall in bulk (never «Принять», principle 3).
 * «Закрытые» is the archive, by the server: when each closed and whether in time, a range of days
 * in the address, «Показать ещё» a page at a time, no total of what waits. The search reads the
 * loaded lists at once and the server's titles a moment later: on the two working tabs what it
 * finds there stands in a group of its own, «В архиве».
 */
export function TasksScreen() {
  // a namesake on screen gets the surname's initial once the roster has come (D-146)
  useNamesKey();
  const me = useMe();
  const tasks = useSentTasks(me.data?.userId);
  // the company's board for the rows' words; `own` — what may count and alarm (CONTRACT §4), a
  // vacant branch's hand-in included (`vacant`, D-224)
  const { board, own, vacant, vacantIds } = useDeskOwnBoard(me.data);
  // «Повторы» stand over the table: the screen comes with them, nothing lands later
  const rulesSettled = useRecurrenceRulesSettled();
  const params = useDeskParams();
  const archiveTab = params.get("tab") === "closed";
  // the departments (D-224): a company without them sees the table as it always was
  const departments = useDeskDepartments(me.data?.role === "director");
  const whose = parseWhose(params.get("whose"), departments.has);
  const theirs = useEveryDepartmentTask(departments.has && whose !== "mine");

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
  // a state of the query, not isLoading: one enabled in this very render has not started fetching yet
  // the lanes' switch stands on a line of its own (D-233): the screen comes once it is known whether there is one
  if (!hydrated || me.isPending || !rulesSettled || !me.data || load.kind === "loading" || !departments.settled) return <TasksSkeleton moment={!archiveTab} />;
  if (taskLoad.kind === "failed") return <FailedScreen title="Задачи" what="задачи" offline={taskLoad.offline} busy={busy} onRetry={retry} />;
  return (
    <TasksView
      me={me.data}
      all={tasks.data ?? []}
      board={board.data ?? []}
      own={own ?? NO_BOARD}
      vacant={vacant}
      vacantIds={vacantIds}
      load={load}
      boardLoad={boardLoad}
      busy={busy}
      onRetry={retry}
      departments={departments}
      whose={whose}
      theirs={whose === "mine" ? NO_TASKS : (theirs.data ?? NO_TASKS)}
      theirsLoad={whose === "mine" ? READY : loadStateOf(theirs)}
      onTheirsRetry={() => void theirs.refetch()}
      theirsBusy={theirs.isFetching}
    />
  );
}

const READY: LoadState = { kind: "ready" };
const NO_BOARD: BoardTask[] = [];

type Tile = "yours" | "working" | "untaken" | "today" | "overdue" | "held";

const NO_TASKS: TaskWithPeople[] = [];
const NO_PEOPLE: string[] = [];

/** The screen on its lists (exported for the /dev/desk-tasks sandbox). */
export function TasksView({
  me,
  all,
  board,
  own,
  vacant,
  vacantIds,
  load,
  boardLoad,
  busy,
  onRetry,
  departments,
  whose,
  theirs,
  theirsLoad,
  onTheirsRetry,
  theirsBusy,
}: {
  me: Me;
  all: readonly TaskWithPeople[];
  board: readonly BoardTask[];
  /** the board as the director hears it — his own lane (`useDeskOwnBoard`, CONTRACT §4) */
  own: readonly BoardTask[];
  /** a department's hand-in with no head all the way up: it waits for him like his own (D-224) */
  vacant: readonly BoardTask[];
  vacantIds: ReadonlySet<string>;
  /** the tasks and the board together: the note over the screen */
  load: LoadState;
  /** the board alone: without it the table stands, but no word about questions can be trusted */
  boardLoad: LoadState;
  busy: boolean;
  onRetry: () => void;
  departments: DeskDepartments;
  /** «Мои · Отделы · Все» (D-224) */
  whose: Whose;
  /** every department's tasks — read only for «Отделы» and «Все» */
  theirs: readonly TaskWithPeople[];
  theirsLoad: LoadState;
  onTheirsRetry: () => void;
  theirsBusy: boolean;
}) {
  const actions = useTaskActions(me);
  const purge = usePurgeClosed();
  const pages = useClosedPages(me.userId);
  const theirPages = useDepartmentClosedPages();
  const people = usePeople();
  const goneIds = useGoneIds();
  const avatars = useAvatars();
  const now = useNow();
  const { pointsEnabled } = useDeskScope();
  const panel = useDeskPanel();
  const params = useDeskParams();
  const context = useContextMenu();

  const openId = params.get("id");
  const who = params.get("who");
  const [query, setQueryState] = useState(() => params.get("q") ?? "");
  // the filters live in the address like the tab and the person: a link or a reload keeps them
  const status = parseStatus(params.get("status"));
  const due = parseDue(params.get("due"));
  const setStatus = (value: StatusFilter | null) => writeParams({ status: value });
  const setDue = (value: DueFilter | null) => writeParams({ due: value });
  const rangeFrom = params.get("from");
  const rangeTo = params.get("to");
  const range = useMemo(() => parseRange(rangeFrom, rangeTo), [rangeFrom, rangeTo]);
  const setRange = (value: DayRange | null) => writeParams({ from: value?.from ?? null, to: value?.to ?? null });
  const [purgeAsk, setPurgeAsk] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  // E or «Изменить…» on a row: the task's panel opens in its form (D-203)
  const [editFor, setEditFor] = useState<string | null>(null);
  const gridBox = useRef<HTMLDivElement>(null);
  const bucket = useWidthBucket(gridBox);
  const drafts = useDraftTasks(me.userId);

  const setQuery = (value: string) => {
    setQueryState(value);
    writeParams({ q: value.trim() ? value : null });
  };
  // the panel shows another task in place (D-184)
  const openTask = useCallback((id: string) => writeParams({ id }, { type: "desk-pick" }), []);
  const closeTask = useCallback(() => writeParams({ id: null }), []);
  // the skeleton of the next visit keeps the line of «Мои · Отделы · Все» (D-233)
  useEffect(() => writeLanes(departments.has), [departments.has]);

  // the board holds the company; the table is this director's — only the author's answer closes a question
  // his own list and a vacant branch's hand-in: both wait for him (D-224)
  const mine = useMemo(() => (vacant.length > 0 ? [...all, ...vacant.filter((task) => !all.some((one) => one.id === task.id))] : all), [all, vacant]);
  const { rows, boardById, reasons } = useDirectorBoard(board, mine, me.userId, now);
  // the lane's rows (D-224): the director's own, the departments', or both — the moment and the
  // tab «Ждут вас» stay the director's own whatever the lane (CONTRACT §4)
  // «Отделы» is the work of the departments' people (D-241): his own tasks to them stand there too
  const placeOf = departments.placeOf;
  const lane = useMemo(() => whoseRows(whose, mine, theirs, vacantIds, placeOf), [whose, mine, theirs, vacantIds, placeOf]);
  // «Доставка»: the push receipts of every not yet accepted task — one query, one channel
  // a task just given has a temporary id until the server answers: never sent in the read (D-245)
  const sentIds = useMemo(() => receiptIds(lane), [lane]);
  const receipts = useTaskReceipts(sentIds);
  // a vacant branch's hand-in waits in «Ждут вас»; in the departments' lane (no such tab) it stays with its department
  const tabOf = useCallback(
    (task: TaskWithPeople) => (vacantIds.has(task.id) && whose !== "departments" ? directorTabOf(task, reasons.get(task.id) ?? null) : deskTabOf(task, reasons.get(task.id) ?? null, whose)),
    [reasons, vacantIds, whose],
  );

  const scopedOwn = useMemo(() => (who ? mine.filter((task) => task.assignee_id === who) : mine), [mine, who]);
  const scoped = useMemo(() => (who ? lane.filter((task) => task.assignee_id === who) : lane), [lane, who]);
  // one verdict for every screen of the director (lib/tasks/attention.ts, D-194): an order lying
  // untaken, a holder whose pushes do not reach — never «по плану», «решений не ждут»
  const health = usePushHealth();
  const noPush = useMemo(() => noPushIds(health.data), [health.data]);
  const reach = useCallFirst();
  // his order a head took and passed down is at the stage of the one who does it (D-194, D-223): «не
  // принята» until that person takes it — the moment, the lines and the cards read it alike (`doerStatus`)
  const delegates = useMemo(() => delegatesByParent(board), [board]);
  const statusOf = useCallback((task: TaskWithPeople) => doerStatus(task, delegates.get(task.id)), [delegates]);
  const screen = useMemo(() => directorScreen(scopedOwn, reasons, now, { noPush, doers: delegates }), [scopedOwn, reasons, now, noPush, delegates]);
  // the moment counts the person's piles before the filters of the tool bar — the director's own
  const counts = useMemo(() => {
    const open = scopedOwn.filter((task) => tabOf(task) !== "closed");
    return {
      yours: open.filter((task) => tabOf(task) === "yours").length,
      // taken work only — taken by the one who does it: an order nobody has accepted is no «в работе», and never green (D-194)
      working: open.filter((task) => tabOf(task) === "working" && statusOf(task) !== "sent" && task.status !== HELD_STATUS).length,
      untaken: open.filter((task) => tabOf(task) === "working" && statusOf(task) === "sent").length,
      today: open.filter((task) => matchesDue(task, "today", now)).length,
      overdue: open.filter((task) => isOverdue(task, now)).length,
      held: scopedOwn.filter((task) => task.status === HELD_STATUS).length,
      todayYours: open.some((task) => tabOf(task) === "yours" && matchesDue(task, "today", now)),
    };
  }, [scopedOwn, tabOf, statusOf, now]);
  // the board holds the company: the director's move is his own lane's (CONTRACT §4)
  const queue = useMemo(() => queueOf(own, now).length, [own, now]);

  // a department's task answers to its department's name too (E-4): `?whose=departments&q=Склад`
  const fits = useCallback(
    (task: TaskWithPeople) => matchesQuery(task, query) || matchesDepartmentName(task, query, departments.list, placeOf),
    [query, departments.list, placeOf],
  );
  const found = useMemo(
    () => scoped.filter((task) => fits(task) && matchesStatus(task, status) && matchesDue(task, due, now)),
    [scoped, fits, status, due, now],
  );
  const piles = useMemo(() => {
    const byTab: Record<DirectorTab, TaskWithPeople[]> = { yours: [], working: [], closed: [] };
    for (const task of found) byTab[tabOf(task)].push(task);
    return byTab;
  }, [found, tabOf]);

  // the first look opens where the director's move is; after that the tab is the address's — the
  // departments' lane has no «Ждут вас»: nothing of theirs waits for the director (D-224)
  const [firstTab] = useState<DirectorTab>(() => (counts.yours > 0 ? "yours" : "working"));
  const asked = parseTab(params.get("tab")) ?? firstTab;
  const tab: DirectorTab = whose === "departments" && asked === "yours" ? "working" : asked;
  // the table swaps its rows as one picture (D-184): «desk-switch» on the grid below
  const setTab = (next: DirectorTab) => writeParams({ tab: next }, { type: "desk-switch" });
  const setWhose = (next: Whose) => writeParams({ whose: next === "mine" ? null : next, group: null }, { type: "desk-switch" });
  const group = groupOf(tab, params.get("group"), whose, departments.has);
  const choices = groupChoices(tab, whose, departments.has);

  /* ---- history from the server: the archive on its own tab, the search on the other two ---- */
  const archiveTab = tab === "closed";
  // the deadline filter speaks of work ahead, and a status that never lives here narrows nothing
  const archiveStatus = archiveStatusOf(status);
  // the archive is the director's own (with words typed — the company's, kept to the lane below);
  // the departments' closed pages come with their own list
  // the director's archive is his lane, as his list is (D-224): a closed task of another author stays in «Закрытые»
  const archive = useTaskArchive(me.userId, { range, who, status: archiveStatus, text: query }, archiveTab && whose !== "departments", me.role === "director");
  const search = useTaskSearch({ text: query, assignees: who ? [who] : NO_PEOPLE, closedOnly: true, enabled: !archiveTab });
  const archiveLoad = whose === "departments" ? READY : loadStateOf(archive.query);
  const archiveRows = useMemo(() => (whose === "departments" ? NO_TASKS : archive.rows.filter((task) => fitsWhose(task, whose, placeOf))), [archive.rows, whose, placeOf]);
  const searchRows = useMemo(() => search.rows.filter((task) => fitsWhose(task, whose, placeOf)), [search.rows, whose, placeOf]);

  // the server's pages, and what only this screen knows yet: a task closed a second ago, a search
  // that fits a description or a person's name (the server reads titles)
  const closedRows = useMemo(() => {
    if (!archiveTab) return NO_TASKS;
    const known = scoped.filter((task) => tabOf(task) === "closed" && fits(task) && matchesStatus(task, archiveStatus) && inRange(closedAtOf(task), range));
    return appendPage(archiveRows, known);
  }, [archiveTab, archiveRows, scoped, tabOf, fits, archiveStatus, range]);

  // «В архиве» on the two working tabs: what the search found and neither of them holds
  const archived = useMemo(() => {
    if (archiveTab || !query.trim()) return NO_TASKS;
    const own = new Map(lane.map((task) => [task.id, task]));
    return appendPage(searchRows.filter((task) => matchesStatus(task, status) && matchesDue(task, due, now)), piles.closed)
      .filter((task) => {
        const row = own.get(task.id);
        return !row || tabOf(row) === "closed";
      })
      .sort((a, b) => closedAtOf(b).localeCompare(closedAtOf(a)));
  }, [archiveTab, query, searchRows, status, due, now, piles.closed, lane, tabOf]);
  const archivedIds = useMemo(() => new Set(archived.map((task) => task.id)), [archived]);

  const shown = archiveTab ? closedRows : piles[tab];
  const byDepartment = group === "department";
  const sections: Section<TaskWithPeople>[] = useMemo(() => {
    // by the department (D-224, D-241): a group a department — the work of its people, his own tasks to
    // them in it — folded below; his tasks to people of no department last, «Без отдела»
    const own = byDepartment
      ? departmentGroups(shown, departments.list, { closed: archiveTab, placeOf }).map((one) => ({
          key: one.key,
          title: one.outside ? "Без отдела" : (one.department?.name ?? "Отдел"),
          tone: one.outside ? ("muted" as const) : departmentTone(one.department ? departments.figures.get(one.department.id) : undefined),
          tasks: one.tasks,
        }))
      : tableSections(tab, group, shown, reasons, now);
    return archived.length > 0 ? [...own, { key: "archive", title: "В архиве", tone: "muted", tasks: archived }] : own;
  }, [byDepartment, shown, departments.list, departments.figures, archiveTab, tab, group, archived, reasons, now, placeOf]);
  // his own open tasks to each department's people: the group's line says them too, quietly (D-241)
  const laneFigures = useMemo(() => laneByDepartment(mine.filter((task) => tabOf(task) !== "closed"), placeOf, delegates), [mine, tabOf, placeOf, delegates]);
  const ids = useMemo(() => sections.flatMap((section) => section.tasks.map((task) => task.id)), [sections]);
  // every row a table may show; a loaded list's own copy wins
  const byId = useMemo(() => new Map([...archiveRows, ...searchRows, ...lane].map((task) => [task.id, task])), [archiveRows, searchRows, lane]);
  const known = useMemo(() => [...byId.values()], [byId]);

  /* ---- groups fold away (DataGrid's own folding: ↑/↓ step over a folded group) ---- */
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  // a department's group is the other way round: folded until the director opens it (CONTRACT §0.5)
  const [openedDepartments, setOpenedDepartments] = useState<ReadonlySet<string>>(() => new Set());
  const foldKey = (key: string) => `${tab}:${group}:${key}`;

  /* ---- the row in hand, the marked rows, the row that glows ---- */
  const { selected, setSelected, focusKey, mark, panelNext, picked, marked, plan, unpick, pickOne, pickTo, pickAll, pickStep, glow } = useTaskSelection({
    ids,
    tab,
    openId,
    openTask,
    gridBox,
    byId,
    all: lane,
    // another lane, or the departments' list landing, is no news: nothing glows for it
    glowScope: `${whose}:${theirsLoad.kind}`,
    rows,
    now,
  });

  // the table takes the keys from the first look, and again once the panel is closed
  useEffect(() => {
    if (openId) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    gridBox.current?.querySelector<HTMLElement>('[role="listbox"], [role="grid"]')?.focus({ preventScroll: true });
  }, [openId, tab]);

  /* ---- the director's moves: the desk's own (a popover from the cell, a small dialog), not the phone's sheets ---- */
  const reply = (task: TaskWithPeople) => {
    setSelected(task.id);
    setFocus(task.id);
    openTask(task.id);
  };
  const acts = useRowActs({
    actions,
    mark,
    tasks: known,
    rowOf: (id) => rows.get(id),
    // a subtask's deadline moved here stays under its parent's (D-242) — the parent is in the lists
    capOf: (task) => deadlineCap(task, task.delegated_from ? byId.get(task.delegated_from) : null, now),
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
    reachOf: departments.has ? (list) => departmentsReached(list, departments.list) : undefined,
  });

  const choose = (id: string) => {
    setSelected(id);
    // the panel follows the arrows: a quick hand sees each task at once (D-184)
    if (openId && openId !== id) writeParams({ id }, { type: "desk-pick", burst: true });
  };
  const pressMove = (move: Move, task: TaskWithPeople, target?: HTMLElement) => {
    if (move.held) return;
    setSelected(task.id);
    acts.press(move.action, task, target ? { at: target } : undefined);
  };
  const movesOf = (task: TaskWithPeople) => {
    const row = rows.get(task.id);
    return rowMoves(task, reasons.get(task.id) ?? null, { request: row?.time_request, suggestion: row?.suggestion, nudgedAt: row?.nudged_at }, now);
  };
  const keysOf = (task: TaskWithPeople) => rowKeys(task, { request: Boolean(rows.get(task.id)?.time_request) });
  const rowMenu = (task: TaskWithPeople): MenuItem[] =>
    acts.menu(task, {
      onOpenRow: () => openTask(task.id),
      extra: [{ key: "pick", label: picked.has(task.id) ? "Снять отметку" : "Отметить", hint: "X", onSelect: () => pickOne(task.id) }],
    });

  /* ---- many rows: the bar's moves, and the same as a right click on a marked row ---- */
  const bulkAnchor = (name: string) => gridBox.current?.ownerDocument.querySelector<HTMLElement>(`[data-bulk="${name}"]`) ?? null;
  const bulkItems = (at: { x: number; y: number }): MenuItem[] => [
    { key: "b-nudge", label: `Напомнить · ${plan.nudge.length}`, disabled: plan.nudge.length === 0, onSelect: () => bulkNudge() },
    { key: "b-extend", label: `Перенести срок… · ${plan.extend.length}`, disabled: plan.extend.length === 0, onSelect: () => acts.bulk.extend(plan.extend, at, unpick) },
    "separator",
    { key: "b-revoke", label: `Отозвать… · ${plan.revoke.length}`, danger: true, disabled: plan.revoke.length === 0, onSelect: () => acts.bulk.revoke(plan.revoke, unpick) },
    "separator",
    { key: "b-clear", label: "Снять отметки", hint: "Esc", onSelect: unpick },
  ];
  const bulkNudge = () => {
    acts.bulk.nudge(plan.nudge);
    unpick();
  };
  // the marked rows may hold several departments' tasks: the bar says so before a press (D-224)
  const bulkReach = useMemo(
    () => (departments.has ? departmentsReached(marked.map((id) => byId.get(id)).filter((task): task is TaskWithPeople => Boolean(task)), departments.list) : null),
    [departments.has, departments.list, marked, byId],
  );

  const onKey = (event: KeyboardEvent<HTMLDivElement>, row: TaskWithPeople | null) => {
    // Ctrl/Cmd+A — every row in sight is marked
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === "KeyA") {
      event.preventDefault();
      pickAll();
      return true;
    }
    if (!isPlainKey(event)) return false;
    if (event.code === "Escape" && picked.size > 0) {
      // the marks go first; the panel closes on the next Esc
      event.preventDefault();
      unpick();
      return true;
    }
    const order = rowsOnScreen(gridBox.current);
    // J / K and the arrows with Shift go by the reading order — on the cards ← and → too (D-233)
    const forward = event.code === "ArrowDown" || event.code === "KeyJ" || (!archiveTab && event.code === "ArrowRight");
    const backward = event.code === "ArrowUp" || event.code === "KeyK" || (!archiveTab && event.code === "ArrowLeft");
    const step = forward ? 1 : backward ? -1 : 0;
    if (step !== 0 && (event.shiftKey || event.code === "KeyJ" || event.code === "KeyK")) {
      event.preventDefault();
      const here = row ? order.indexOf(row.id) : -1;
      const next = order[here < 0 ? 0 : Math.min(order.length - 1, Math.max(0, here + step))];
      if (!next) return true;
      // Shift+↑/↓ marks as it goes, from the row in hand
      if (event.shiftKey) pickStep(row?.id ?? null, next);
      choose(next);
      return true;
    }
    if (event.shiftKey) return false;
    if (/^Digit[1-3]$/.test(event.code)) {
      event.preventDefault();
      setTab(TABS[Number(event.code.slice(5)) - 1]);
      return true;
    }
    if (!row) return false;
    if (event.code === "KeyX") {
      event.preventDefault();
      pickOne(row.id);
      return true;
    }
    const taken = pressTaskKey(event.code, row, {
      root: gridBox.current,
      letters: keysOf(row),
      onLetter: (action) => (action === "reply" ? reply(row) : acts.press(action, row)),
    });
    if (taken) event.preventDefault();
    return taken;
  };

  /* ---- the mouse: Ctrl/Shift-click marks, a right click is the row's menu ---- */
  const rowOf = (target: EventTarget) => (target as Element).closest?.<HTMLElement>('[data-testid="desk-row"]') ?? null;
  const onGridMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    // Shift-click marks a range — not a stretch of selected text
    if (event.shiftKey && rowOf(event.target)) event.preventDefault();
  };
  const onGridClick = (event: MouseEvent<HTMLDivElement>) => {
    const el = rowOf(event.target);
    const id = el?.dataset.rowKey;
    if (!id || (event.target as Element).closest("button, a, input, select, textarea, label")) return;
    if (!event.shiftKey && !event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.shiftKey) pickTo(id);
    else pickOne(id);
    setSelected(id);
  };
  const onGridMenu = (event: MouseEvent<HTMLDivElement>) => {
    const id = rowOf(event.target)?.dataset.rowKey;
    const task = id ? byId.get(id) : undefined;
    if (!task) return;
    setSelected(task.id);
    if (picked.size > 1 && picked.has(task.id)) context.open(event, bulkItems({ x: event.clientX, y: event.clientY }));
    else context.open(event, rowMenu(task));
  };

  useShortcuts("Задачи", [
    { keys: ["←", "→", "↑", "↓"], label: "Выбрать карточку (или J / K — по порядку)" },
    { keys: ["Enter"], label: "Открыть в панели под карточками" },
    { keys: ["A"], label: "Принять сданную" },
    { keys: ["R"], label: "На доработку" },
    { keys: ["O"], label: "Ответить — курсор в поле переписки" },
    { keys: ["N"], label: "Напомнить" },
    { keys: ["D"], label: "Срок — выбор даты" },
    { keys: ["T"], label: "Передать другому" },
    { keys: ["E"], label: "Изменить задачу — текст, срок, человек" },
    { keys: ["."], label: "Все действия строки (или правый клик)" },
    { keys: ["X"], label: "Отметить строку" },
    { keys: ["Shift ↑↓"], label: "Отмечать подряд" },
    { keys: ["Ctrl A"], label: "Отметить все строки" },
    { keys: ["Esc"], label: "Снять отметки, затем закрыть панель" },
    { keys: ["1", "2", "3"], label: "Вкладки: ждут вас · у команды · закрытые" },
    { keys: ["1…6"], label: "В выборе срока — быстрые варианты" },
  ]);

  /* ---- the tool bar ---- */
  // the people of the lane: their open tasks counted as the table shows them
  const loads = useMemo(() => peopleLoad(lane, reasons), [lane, reasons]);
  const personOptions = useMemo(() => {
    const names = new Map<string, string>();
    for (const person of people.data ?? []) if (person.is_active && person.role !== "tv") names.set(person.id, person.full_name);
    for (const task of lane) if (task.assignee?.full_name && !names.has(task.assignee_id)) names.set(task.assignee_id, task.assignee.full_name);
    const open = new Map(loads.map((load) => [load.id, load.open]));
    return [...names]
      .map(([id, name]) => ({ id, name, open: open.get(id) ?? 0 }))
      .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name, "ru"));
  }, [people.data, lane, loads]);
  const person = who ? personOptions.find((option) => option.id === who) : undefined;

  const tile = (name: Tile) => {
    // the moment's figures are the director's own: a tile leads to them, out of the departments' lane
    const active =
      whose === "mine" &&
      (name === "yours" || name === "working"
        ? tab === name && !status && !due
        : name === "held"
          ? status === HELD_STATUS
          : name === "untaken"
            ? status === "sent"
            : due === name);
    const press = () => {
      if (active && (name === "today" || name === "overdue" || name === "held" || name === "untaken")) {
        writeParams({ status: null, due: null });
        return;
      }
      writeParams({
        status: name === "held" ? HELD_STATUS : name === "untaken" ? "sent" : null,
        due: name === "today" || name === "overdue" ? name : null,
        tab: name === "yours" || name === "overdue" ? "yours" : name === "today" ? (counts.todayYours ? "yours" : "working") : "working",
        whose: null,
        ...(whose === "mine" ? {} : { group: null }),
      });
    };
    return { active, onClick: press };
  };
  // zero is no news, so no counter (D-240) — «В работе 0 · Сегодня 0» only made the line longer;
  // the one whose filter is on stays, so that it can be taken off
  const counters: MomentCounter[] = [
    { key: "working", label: "В работе", value: counts.working, ...tile("working") },
    // the untaken apart from the taken, in plain ink
    { key: "untaken", label: "Не приняты", value: counts.untaken, ...tile("untaken") },
    { key: "today", label: "Сегодня", value: counts.today, ...tile("today") },
    { key: "overdue", label: "Просрочено", value: counts.overdue, ...tile("overdue") },
    { key: "held", label: "Отложены", value: counts.held, ...tile("held") },
  ].filter((counter) => counter.value > 0 || counter.active);

  const closedLoaded = all.filter((task) => task.status === "done" || task.status === "revoked" || task.status === "declined").length;
  const declinedLoaded = all.filter((task) => task.status === "declined").length;
  // the server's count: the list holds the latest pages only, the purge takes all of them
  const closedCount = Math.max(closedLoaded, pages.total ?? 0);
  // the departments' closed ones (done and recalled; a refusal waits for its head) — their own pages
  const theirClosedLoaded = theirs.filter((task) => task.status === "done" || task.status === "revoked").length;
  const theirClosedCount = Math.max(theirClosedLoaded, theirPages.total ?? 0);
  const narrowed = Boolean(who || query.trim() || status || due);
  const filtered = Boolean(query.trim() || (archiveTab ? archiveStatus || range : status || due));
  const resetFilters = () => {
    setQuery("");
    writeParams({ status: null, due: null, from: null, to: null });
  };
  const leftInArchive = whose === "departments" ? 0 : rowsLeft(archive.total, archive.rows.length);
  const leftOfTheirs = whose === "mine" ? 0 : rowsLeft(theirPages.total, theirClosedLoaded);
  const closedTabCount = archiveTab
    ? whose === "departments"
      ? Math.max(closedRows.length, theirClosedCount)
      : Math.max(closedRows.length, (archive.total ?? 0) + (whose === "all" ? theirClosedCount : 0))
    : narrowed
      ? Math.max(piles.closed.length, search.total ?? 0)
      : whose === "departments"
        ? Math.max(piles.closed.length, theirClosedCount)
        : Math.max(piles.closed.length, closedCount - declinedLoaded + (whose === "all" ? theirClosedCount : 0));
  const showMore = async () => {
    await Promise.all([leftInArchive > 0 ? archive.more() : null, leftOfTheirs > 0 ? theirPages.more() : null]);
  };

  // «Выдал» (D-224): who issued a row where a department's task stands beside the director's; among the
  // departments' work his own task says «от вас» (D-241)
  const issuerOf = (task: TaskWithPeople) => issuerWord(task, me.userId, { mark: whose === "departments" || byDepartment });
  // «делает Бекзат» — his order a head passed down: the live subtask on the company's board (D-223, D-245)
  const doerOf = (task: TaskWithPeople) => doerWords(delegates.get(task.id));

  /* ---- the table: 34 px rows, columns as wide as their words ---- */
  const { columns, tight } = taskColumns({
    shown,
    archived,
    archivedIds,
    rows,
    reasons,
    receipts: receipts.data,
    now,
    meId: me.userId,
    bucket,
    group,
    archiveTab,
    panelOpen: panel.isOpen,
    openId,
    picked,
    avatars,
    goneIds,
    drafts,
    // «Выдал» (D-224): who issued a row, in the lanes where a department's task stands beside the director's
    issuer: whose === "mine" ? null : issuerOf,
    onPick: (id) => {
      pickOne(id);
      setSelected(id);
    },
    movesOf,
    onMove: pressMove,
    // the row's own menu: the row is the chosen one, the panel stays as it is
    menuOf: (task) => {
      setSelected(task.id);
      return rowMenu(task);
    },
  });

  const toggleFold = (section: Section<TaskWithPeople>) => {
    const key = foldKey(section.key);
    const shut = folded.has(key);
    setFolded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    // the chosen row folded away lets go of the choice; an open one keeps the panel
    if (!shut && selected && !openId && section.tasks.some((task) => task.id === selected)) setSelected(null);
  };
  // grouped by the person, each group opens with the person's face
  const personTitle = (section: Section<TaskWithPeople>) => {
    const id = section.key.slice("person:".length);
    return (
      <span className="tasks-group-face inline-flex items-center gap-2">
        <Face person={{ id, full_name: section.title, avatar_url: avatars.get(id) ?? null }} size={20} />
        {shortName(section.title)}
      </span>
    );
  };
  // a department's group: folded until opened (CONTRACT §0.5) — open under a filter, and while it holds the task in the panel
  const isDepartmentGroup = (key: string) => byDepartment && key.startsWith("dept:");
  const departmentShut = (section: Section<TaskWithPeople>) =>
    departmentFolded(foldKey(section.key), { opened: openedDepartments, narrowed, holdsOpen: Boolean(openId && section.tasks.some((task) => task.id === openId)) });
  const toggleDepartment = (section: Section<TaskWithPeople>) => {
    const key = foldKey(section.key);
    const shut = departmentShut(section);
    setOpenedDepartments((prev) => {
      const next = new Set(prev);
      if (shut) next.add(key);
      else next.delete(key);
      return next;
    });
    if (!shut && selected && !openId && section.tasks.some((task) => task.id === selected)) setSelected(null);
  };
  // «Продажи · Марат · 7 в работе · 1 просрочена»: the name as every group's head, the rest in plain words
  const departmentTitle = (section: Section<TaskWithPeople>) => {
    const department = departments.byId.get(section.key.slice("dept:".length)) ?? null;
    if (!department) return section.title;
    const line = departmentLine(department, departments.list, departments.headOf(department), departments.figures.get(department.id), laneFigures.get(department.id));
    return (
      <span className="tasks-group-dept inline-flex min-w-0 items-baseline gap-1.5" data-testid="desk-department-group" data-department={department.id}>
        <span className="truncate">{line.name}</span>
        {line.rest ? <span className="truncate font-normal normal-case tracking-normal">· {line.rest}</span> : null}
      </span>
    );
  };
  const groups: CardGroup[] = sections.map((section) =>
    isDepartmentGroup(section.key)
      ? {
          key: section.key,
          title: departmentTitle(section),
          tone: section.tone,
          // its head is a sentence — «Продажи · Марат · 7 в работе»: a line of its own among the cards (D-233)
          wide: true,
          rows: section.tasks,
          collapsed: departmentShut(section),
          onToggle: () => toggleDepartment(section),
        }
      : {
          key: section.key,
          title: section.key.startsWith("person:") ? personTitle(section) : section.title,
          tone: section.tone,
          rows: section.tasks,
          collapsed: folded.has(foldKey(section.key)),
          onToggle: () => toggleFold(section),
        },
  );

  const boardDown = boardLoad.kind === "failed";
  const empty = (
    <TasksEmpty
      tab={tab}
      whose={whose}
      theirsLoad={theirsLoad}
      theirsBusy={theirsBusy}
      onTheirsRetry={onTheirsRetry}
      // no verdict while the answer is on its way: an empty list says nothing yet
      looking={archiveTab ? archive.busy : search.searching}
      query={query}
      archiveLoad={archiveTab ? archiveLoad : null}
      archiveBusy={archive.query.isFetching}
      onArchiveRetry={() => void archive.query.refetch()}
      // the departments' lane is the work of their people (D-241): empty only when none of them holds any
      nothingSent={whose === "departments" ? lane.length === 0 : all.length === 0 && theirs.length === 0}
      filtered={filtered}
      range={range}
      onReset={resetFilters}
      boardDown={boardDown}
      working={piles.working.length}
      onWorking={() => setTab("working")}
      attention={screen.attention && !screen.attention.ok ? screen.attention.words : null}
    />
  );

  const calm = screen.value === null && screen.closedToday === 0;

  return (
    <DeskPage width="full">
      <div className="flex flex-col gap-3">
        <PageTitle title="Задачи" actions={load.kind === "stale" ? <LoadNote state={load} failed="" now={now} onRetry={onRetry} /> : undefined} />
        {/* whose tasks the whole screen shows (D-224): the first thing under the title, the screen's own switch (D-233) */}
        {departments.has ? (
          <div className="flex">
            <WhoseSegment whose={whose} onWhose={setWhose} />
          </div>
        ) : null}
      </div>

      {boardDown ? (
        <LoadFailure what="вопросы и просьбы о сроке" offline={boardLoad.offline} busy={busy} onRetry={onRetry} />
      ) : archiveTab ? null : (
        <MomentBar
          screen={screen}
          eyebrow={person ? `${shortName(person.name)} · ${screen.eyebrow}` : undefined}
          detail={calm ? DESK_NEW_TASK : undefined}
          counters={counters}
          queue={queue}
          act={momentAct(screen, screen.focus ? boardById.get(screen.focus) : undefined, now, {
            press: (action, task) => acts.press(action, task),
            open: openTask,
          }, screen.focus ? reach.phoneOf(boardById.get(screen.focus)?.assignee_id ?? "") : null)}
        />
      )}

      {/* the repeating orders (D-148): the phone's line and its list, a dialog here */}
      <div className="desk-repeats max-w-[560px] empty:hidden">
        <RecurrenceSection personId={who} />
      </div>

      <TasksToolbar
        tab={tab}
        onTab={setTab}
        whose={departments.has ? whose : null}
        counts={{
          yours: piles.yours.length,
          working: piles.working.length,
          // a person or a filter narrows what is loaded; the plain tab counts what the server has —
          // less the refusals, which wait in «Ждут вас»
          closed: closedTabCount,
        }}
        group={group}
        choices={choices}
        onGroup={(value) => writeParams({ group: value === choices[0].value ? null : value })}
        who={who}
        people={personOptions}
        onWho={(id) => writeParams({ who: id })}
        archiveTab={archiveTab}
        status={archiveTab ? archiveStatus : status}
        onStatus={setStatus}
        range={range}
        onRange={setRange}
        due={due}
        onDue={setDue}
        now={now}
        query={query}
        onQuery={setQuery}
        tight={tight}
        // the button clears all of history: with a range on, its name would promise less than it does;
        // it is the director's own history (`purge_closed_tasks`), never a department's
        onPurge={archiveTab && whose === "mine" && !who && !range && closedCount > 0 ? () => setPurgeAsk(true) : null}
      />

      <ViewTransition update={SWITCH_SWAP} default="none">
        <div ref={gridBox} data-desk-tasks="" onMouseDownCapture={onGridMouseDown} onClickCapture={onGridClick} onContextMenu={onGridMenu}>
          {archiveTab ? (
            // the archive is read by its dates and verdicts: a table, as it was
            <DataGrid<TaskWithPeople>
              aria-label="Задачи"
              columns={columns}
              groups={groups}
              rowKey={(task) => task.id}
              selectedKey={focusKey}
              onSelect={(task) => choose(task.id)}
              onActivate={(task) => openTask(task.id)}
              // a click opens the row in the panel (master–detail)
              onRowClick={(task) => openTask(task.id)}
              rowHighlightKey={glow}
              empty={empty}
              onKey={onKey}
            />
          ) : (
            // the open tasks are square cards (D-233): a click opens the task in the panel under them
            <TaskCards
              aria-label="Задачи"
              groups={groups}
              selectedKey={focusKey}
              onSelect={(task) => choose(task.id)}
              onOpen={(task) => openTask(task.id)}
              highlightKey={glow}
              empty={empty}
              onKey={onKey}
              rows={rows}
              reasons={reasons}
              receipts={receipts.data}
              now={now}
              meId={me.userId}
              archivedIds={archivedIds}
              panelOpen={panel.isOpen}
              picked={picked}
              avatars={avatars}
              goneIds={goneIds}
              drafts={drafts}
              issuer={whose === "mine" ? null : issuerOf}
              // his order a head passed down says who does the work, as the phone's card (D-223, D-245),
              // and stands at that person's stage: «не принята» until he takes it (D-194)
              noteOf={doerOf}
              statusOf={statusOf}
              // under «Просрочено» or «Отказы» a card does not say that word again (D-240)
              byReason={group === "reason"}
              onPick={(id) => {
                pickOne(id);
                setSelected(id);
              }}
              movesOf={movesOf}
              onMove={pressMove}
              menuOf={(task) => {
                setSelected(task.id);
                return rowMenu(task);
              }}
            />
          )}
        </div>
      </ViewTransition>


      {picked.size > 0 ? (
        <BulkBar
          count={marked.length}
          reach={bulkReach}
          plan={plan}
          onNudge={bulkNudge}
          onExtend={() => acts.bulk.extend(plan.extend, bulkAnchor("extend"), unpick)}
          onRevoke={() => acts.bulk.revoke(plan.revoke, unpick)}
          onClear={unpick}
        />
      ) : null}

      {archiveTab ? <LoadNote state={archiveLoad} failed="Архив не ответил: показаны только последние закрытые" now={now} onRetry={() => void archive.query.refetch()} /> : null}
      {/* the departments' list behind rows already on screen: a failed refresh is said, never an empty table */}
      {theirsLoad.kind === "stale" ? <LoadNote state={theirsLoad} failed="" now={now} onRetry={onTheirsRetry} /> : null}
      {!archiveTab && query.trim() ? <LoadNote state={loadStateOf(search.query)} failed="Поиск по архиву не ответил" now={now} onRetry={() => void search.query.refetch()} /> : null}

      {!archiveTab && (search.total ?? 0) > search.rows.length ? (
        <p className="text-[13px] leading-[18px] text-muted" data-testid="desk-archive-cut">
          В архиве показаны последние <span className="nums">{search.rows.length}</span> из <span className="nums">{search.total}</span> ·{" "}
          <button type="button" onClick={() => setTab("closed")} className="desk-word desk-focus" data-testid="desk-archive-all">
            все в «Закрытых»
          </button>
        </p>
      ) : null}

      {archiveTab && leftInArchive + leftOfTheirs > 0 ? (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            size="sm"
            loading={archive.loadingMore || (leftOfTheirs > 0 && theirsBusy)}
            onClick={() => void showMore().catch(() => toast("Не получилось загрузить. Попробуйте ещё раз"))}
            data-testid="desk-archive-more"
          >
            Показать ещё · {leftInArchive + leftOfTheirs}
          </Button>
        </div>
      ) : null}

      {acts.node}
      {context.node}

      <PurgeDialog
        open={purgeAsk}
        count={closedCount}
        busy={purge.isPending}
        // the purge takes the director's lane only (R5): the departments' history is said to stay
        departments={departments.has}
        onClose={() => setPurgeAsk(false)}
        onConfirm={() => purge.mutate(undefined, { onSettled: () => setPurgeAsk(false) })}
      />

      {openId ? (
        // under the cards, as wide as the screen (D-233): the task on the left, its thread on the right
        <InPanel panelKey={`task:${openId}`} onClose={closeTask} side="bottom">
          <TaskPanel
            key={openId}
            wide
            taskId={openId}
            me={me}
            row={boardById.get(openId)}
            base={taggedActions(actions, mark)}
            now={now}
            pointsEnabled={pointsEnabled}
            onOpenTask={openTask}
            onClose={closeTask}
            next={panelNext}
            focusToken={focus === openId ? 1 : 0}
            onFocused={() => setFocus(null)}
            editToken={editFor === openId ? 1 : 0}
            onEditing={() => setEditFor(null)}
          />
        </InPanel>
      ) : null}
    </DeskPage>
  );
}
