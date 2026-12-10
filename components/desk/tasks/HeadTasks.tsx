"use client";

import { Plus } from "lucide-react";
import { useCallback, useMemo, useRef, useState, ViewTransition, type KeyboardEvent } from "react";

import { useDeskParams } from "@/components/desk/DeskAddress";
import { useScreenKeys } from "@/components/desk/team/keys";
import { DataGrid, type Column, type Group } from "@/components/desk/ui/DataGrid";
import { DeskIcon } from "@/components/desk/ui/icons";
import { InPanel, useDeskPanel } from "@/components/desk/ui/DeskPanel";
import { useAvatars } from "@/components/desk/ui/Face";
import type { MenuItem } from "@/components/desk/ui/Menu";
import { DeskPage, PageTitle } from "@/components/desk/ui/PageTitle";
import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import { SearchField, SegmentTabs, Select, Toolbar } from "@/components/desk/ui/Toolbar";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import { When } from "@/components/desk/ui/When";
import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { useEmployeeControls } from "@/components/tasks/list/useEmployeeControls";
import { Button } from "@/components/ui/Button";
import { apartFromDirector, firstHeadTab, headPartFor, headReasons, headTabOf, ownMainMove, ownSections, OWN_TAB_LABEL, OWN_TABS, parseOwnTab, suggestionFit } from "@/lib/desk/head";
import { deadlineCap, grantBlocked } from "@/lib/desk/deadline-cap";
import { doerWords } from "@/lib/desk/departments";
import { receiptIds, relayStage, rowKeys, rowMoves, tableSections, groupOf, loadStateOf, type Move } from "@/lib/desk/tasks";
import { isPlainKey } from "@/lib/desk/keys";
import { SWITCH_SWAP } from "@/lib/desk/motion";
import { shortName, useNamesKey } from "@/lib/people/names";
import { useMyBranch } from "@/lib/people/org-queries";
import { useGoneIds, usePeople } from "@/lib/people/queries";
import { useDelegatingStore } from "@/lib/tasks/delegating";
import { delegatesByParent, doerStatus } from "@/lib/tasks/department";
import { useBossWords, useHeadTasks, useHeadTree } from "@/lib/tasks/department-queries";
import { awayNotice, decisionsOf, defaultHeadView, departmentLane, HEAD_TAB_LABEL, headViewOf, standInsOf, type HeadView } from "@/lib/tasks/head-view";
import { awaitsMyMove } from "@/lib/tasks/my-move";
import { useTaskActions } from "@/lib/tasks/mutations";
import { employeeTabOf, statusWord, type DirectorTab } from "@/lib/tasks/overview";
import { useMe, useMyTasks, type Me, type TaskWithPeople } from "@/lib/tasks/queries";
import { useTaskReceipts } from "@/lib/tasks/receipts";
import { deadlineLabel, isOverdue } from "@/lib/tasks/status-text";
import { useHydrated } from "@/lib/useHydrated";
import { useNow } from "@/lib/useNow";

import type { BoardTask } from "@/lib/pulse/board";
import type { DeskReason } from "@/lib/tasks/desk";
import type { Department } from "@/lib/people/org";
import type { HeadTree, Reach } from "@/lib/tasks/department";
import type { EmployeeTab } from "@/lib/tasks/overview";

import { taggedActions, usePanelFlow, useWidthBucket, writeParams } from "./flow";
import { HeadOwnPanel, ownMenu, type OwnDoing } from "./HeadOwnPanel";
import { FailedScreen, LoadFailure } from "./LoadState";
import { NewTaskDialog } from "./NewTaskDialog";
import { useHolderReactions } from "./ReactionMark";
import { MiniButton, MoreButton } from "./RowMoves";
import { TaskCards } from "./TaskCards";
import { TasksSkeleton } from "./TasksScreen";
import { taskColumns } from "./taskColumns";
import { pressTaskKey } from "./taskKeys";
import { TaskPanel } from "./TaskPanel";
import { useRowActs } from "./useRowActs";

const NO_ROWS: BoardTask[] = [];
const NO_TASKS: TaskWithPeople[] = [];
const NONE: ReadonlySet<string> = new Set();
const NO_LIMIT_ACTIONS = ["remove"] as const;
const NO_BOARD: ReadonlyMap<string, BoardTask> = new Map();
const NO_REASONS: ReadonlyMap<string, DeskReason> = new Map();

/**
 * «Задачи» of a head of a department on the desk (D-229) — his phone's «Дела» at a computer: «Мои
 * дела» (his own orders, as their holder: «Принял», «Выполнено» with a report, «Не могу», «Уточнить»,
 * «Делегировать» to his people, «Передать» to anybody) and «Отдел» (his department's work, as the one
 * who runs it: «Ждут меня · У отдела · Закрытые», the director's cards and panel in his hand (D-240) — no
 * «Удалить», no repeats, no reactions with points; the director's orders to his people quiet, to be
 * read). «Новая задача» gives by hand: voice and the parser are the director's (the owner, 2026-11-30).
 */
export function HeadTasksScreen() {
  useNamesKey();
  const me = useMe();
  const own = useMyTasks(me.data?.userId);
  const { department, branch, reach, isLoading } = useMyBranch(me.data?.userId, true);
  const rows = useHeadTasks(me.data?.userId, reach, Boolean(department));
  // «у руководителя» or «у директора» follows the department tree on every word of a card (D-222)
  useBossWords(true);
  const hydrated = useHydrated();
  if (!hydrated || !me.data || me.isPending || isLoading || (own.isPending && !own.isError)) return <TasksSkeleton moment={false} cards lanes />;
  const ownLoad = loadStateOf(own);
  if (ownLoad.kind === "failed") return <FailedScreen title="Задачи" what="задачи" offline={ownLoad.offline} busy={own.isFetching} onRetry={() => void own.refetch()} />;
  return (
    <HeadTasksView
      me={me.data}
      own={own.data ?? NO_TASKS}
      rows={rows.data}
      rowsFailed={loadStateOf(rows).kind === "failed"}
      onRowsRetry={() => void rows.refetch()}
      department={department}
      branch={branch}
      reach={reach}
    />
  );
}

export function HeadTasksView({
  me,
  own,
  rows,
  rowsFailed,
  onRowsRetry,
  department,
  branch,
  reach,
}: {
  me: Me;
  /** the head's own orders (`useMyTasks`) */
  own: readonly TaskWithPeople[];
  /** the department's work as board rows (`useHeadTasks`); undefined while it comes */
  rows: readonly BoardTask[] | undefined;
  rowsFailed: boolean;
  onRowsRetry: () => void;
  department: Department | null;
  branch: ReadonlySet<string>;
  reach: Reach;
}) {
  const params = useDeskParams();
  const now = useNow();
  const actions = useTaskActions(me);
  const people = usePeople();
  const who = useMemo(() => ({ userId: me.userId, role: me.role }), [me.userId, me.role]);
  // who is the nearest head of each task (R14, D-224): a group's work waits for its own head, not for him
  const tree = useHeadTree();
  const lane = useMemo(() => (rows ? departmentLane(rows, who, reach, tree) : null), [rows, who, reach, tree]);
  // the head's own orders delegated: who does each (D-223) — the subtasks are his department's work
  const delegates = useMemo(() => delegatesByParent(rows ?? NO_ROWS), [rows]);
  // a subtask's parent is his own order or a group's task in the lane: its deadline caps the subtask's (D-242)
  const parents = useMemo(() => new Map<string, TaskWithPeople>([...(rows ?? NO_ROWS), ...own].map((task) => [task.id, task])), [rows, own]);

  const chosen = headViewOf(params.get("view"));
  // the first look is decided once the department's work is read, and kept (the phone's rule)
  const [firstLook, setFirstLook] = useState<HeadView | null>(null);
  if (firstLook === null && (lane || rowsFailed || !department)) setFirstLook(lane ? defaultHeadView(lane.all, who, reach, tree) : "mine");
  // a task named by its id (a push, the phone's link `/tasks/<id>`) opens the part whose list holds it
  const ownIds = useMemo(() => new Set(own.map((task) => task.id)), [own]);
  const laneIds = useMemo(() => (lane ? new Set(lane.all.map((task) => task.id)) : null), [lane]);
  const view: HeadView = department ? headPartFor({ chosen, openId: params.get("id"), ownIds, laneIds, firstLook }) : "mine";
  const setView = (next: HeadView) => writeParams({ view: next, tab: null, group: null, id: null }, { type: "desk-switch" });
  // a task named from the other part — the subtask from his own order («делает Ерлан»), the order
  // from its subtask — opens in the part whose list holds it; the tabs of the two parts differ
  const openTask = useCallback(
    (id: string) => {
      const part: HeadView | null = ownIds.has(id) ? "mine" : laneIds?.has(id) ? "department" : null;
      if (part && part !== view) writeParams({ id, view: part, tab: null }, { type: "desk-switch" });
      else writeParams({ id }, { type: "desk-pick" });
    },
    [ownIds, laneIds, view],
  );

  const mineWaiting = own.filter((task) => awaitsMyMove(task, now)).length;
  const decisions = lane ? decisionsOf(lane.all, who, reach, tree).length : 0;

  // «Новая задача»: `?new=1` — the palette and the key open it as the button does
  const giving = params.get("new") === "1";
  const openGive = () => writeParams({ new: "1" });
  const closeGive = () => writeParams({ new: null });
  const branchPeople = useMemo(
    () => (people.data ?? []).filter((person) => branch.has(person.id) && person.is_active).map((person) => ({ id: person.id, full_name: person.full_name, position: person.position })),
    [people.data, branch],
  );
  // N on «Мои дела» — on «Отдел» the row's N reminds, as on the director's table
  useScreenKeys((event) => {
    if (!department || event.shiftKey || event.code !== "KeyN" || view !== "mine") return false;
    openGive();
    return true;
  });
  useShortcuts("Задачи", [
    { keys: ["N"], label: "Новая задача (в «Моих делах»)" },
    { keys: ["←", "→", "↑", "↓"], label: "Выбрать карточку" },
    { keys: ["Enter"], label: "Открыть в панели под карточками" },
  ]);

  return (
    <DeskPage width="full">
      <div className="flex flex-col gap-3">
        <PageTitle
          title="Задачи"
          actions={
            department ? (
              <Tooltip label="Новая задача — своим людям" keys={view === "mine" ? ["N"] : undefined} side="bottom">
                <Button size="sm" icon={<Plus size={16} />} onClick={openGive} data-testid="desk-new-task-open">
                  Новая задача
                </Button>
              </Tooltip>
            ) : undefined
          }
        />
        {/* his own orders or his department's work: the screen's own switch, right under the title —
            the director's «Мои · Отделы · Все» in his hand (D-233, D-240) */}
        {department ? (
          <div className="flex">
            <SegmentTabs<HeadView>
              aria-label="Мои дела или отдел"
              size="lg"
              value={view}
              onChange={setView}
              items={[
                { value: "mine", label: "Мои дела", count: mineWaiting, icon: <DeskIcon name="mine" size={18} /> },
                { value: "department", label: "Отдел", count: decisions, icon: <DeskIcon name="departments" size={18} /> },
              ]}
            />
          </div>
        ) : null}
      </div>

      {view === "department" && department ? (
        rowsFailed && !lane ? (
          <LoadFailure what="задачи отдела" offline={false} busy={false} onRetry={onRowsRetry} />
        ) : lane ? (
          // mounted once the work is read: its first tab is decided on what waits (`firstHeadTab`)
          <HeadDepartment me={me} lane={lane} rows={rows ?? NO_ROWS} reach={reach} tree={tree} branch={branch} actions={actions} now={now} openAnywhere={openTask} parents={parents} />
        ) : (
          <p className="px-1 py-6 text-[14px] leading-5 text-muted" data-testid="desk-head-department-loading">
            Загружаю задачи отдела…
          </p>
        )
      ) : (
        <HeadMine me={me} own={own} delegates={delegates} branch={branch} actions={actions} now={now} openTask={openTask} />
      )}

      {department ? (
        <NewTaskDialog
          open={giving}
          onClose={closeGive}
          people={branchPeople}
          head={{ id: me.userId, full_name: me.fullName }}
          departmentId={department.id}
          companyId={me.companyId}
        />
      ) : null}
    </DeskPage>
  );
}

/* -------------------------------------------------------------------------- */
/* «Мои дела»: the head's own orders, as their holder                          */
/* -------------------------------------------------------------------------- */

function HeadMine({
  me,
  own,
  delegates,
  branch,
  actions,
  now,
  openTask,
}: {
  me: Me;
  own: readonly TaskWithPeople[];
  delegates: ReadonlyMap<string, TaskWithPeople>;
  branch: ReadonlySet<string>;
  actions: ReturnType<typeof useTaskActions>;
  now: Date;
  /** a task into the panel — one of «Отдел» switches the part */
  openTask: (id: string) => void;
}) {
  const params = useDeskParams();
  const openId = params.get("id");
  const [selected, setSelected] = useState<string | null>(null);
  const reactions = useHolderReactions();
  const firstTab: EmployeeTab = own.some((task) => employeeTabOf(task) === "new") ? "new" : "working";
  const tab = parseOwnTab(params.get("tab")) ?? firstTab;
  const sections = useMemo(() => ownSections(own, tab, now), [own, tab, now]);
  const counts = useMemo(() => {
    const by: Record<EmployeeTab, number> = { new: 0, working: 0, closed: 0 };
    for (const task of own) by[employeeTabOf(task)] += 1;
    return by;
  }, [own]);
  const controls = useEmployeeControls({ actions, companyId: me.companyId, tasks: own, branch: branch.size > 0 ? branch : null, me });
  const closeTask = useCallback(() => writeParams({ id: null }), []);
  // «Делегировать» still in its «Отменить» window: the row steps its keys aside at the tap (D-223)
  const delegating = useDelegatingStore((state) => state.byTask);
  const doingOf = (taskId: string): OwnDoing => {
    const live = delegates.get(taskId);
    if (live) return { id: live.id };
    return delegating[taskId] ? { id: null } : null;
  };
  // who does the work of his order: the live subtask, or the person of a tap still in its «Отменить»
  // window — the card turns «Делегирована · Ерлан · ждёт принятия» at the tap (D-269, principle 1a)
  const doerOf = (taskId: string): { status: TaskWithPeople["status"]; assignee: { full_name: string } | null } | undefined => {
    const live = delegates.get(taskId);
    if (live) return live;
    const tap = delegating[taskId];
    return tap ? { status: "sent", assignee: { full_name: tap.name } } : undefined;
  };
  const menuOf = (task: TaskWithPeople) =>
    ownMenu(task, {
      me,
      branch,
      doing: doingOf(task.id),
      press: controls.press,
      canPass: controls.canPass(task),
      onOpen: () => openTask(task.id),
      onTakeBack: (id) => actions.revoke(id),
    });

  const columns: Column<TaskWithPeople>[] = [
    {
      key: "what",
      title: "Что",
      width: "minmax(200px,1fr)",
      render: (task) => {
        const doer = delegates.get(task.id);
        const move = ownMainMove(task, doingOf(task.id) !== null);
        return (
          // `w-full`: the first cell of the desk's table is a flex box (the mark's slot) — the title's
          // container must not shrink to nothing in it
          <span className="tasks-what flex w-full min-w-0 items-center gap-2.5">
            <span className="shrink-0">
              <StatusGlyph status={task.status} overdue={isOverdue(task, now)} mine={!doer} size={16} />
            </span>
            <span className="min-w-0 truncate font-medium" title={task.title}>
              {task.title}
            </span>
            {doer ? <span className="shrink-0 text-[13px] text-muted">· {doerWords(doer)}</span> : null}
            {move ? (
              <span className="tasks-cell-moves pointer-events-none ml-auto hidden shrink-0 items-center [.desk-row:hover_&]:pointer-events-auto [.desk-row:hover_&]:flex">
                <MiniButton
                  label={move === "accept" ? "Принял" : "Выполнено"}
                  main
                  onPress={() => controls.press(move, task)}
                  testId={`desk-own-${move}`}
                />
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      key: "issuer",
      title: "Выдал",
      width: "150px",
      render: (task) => (
        <span className="block truncate text-[13px] text-text/80" title={task.author?.full_name ?? undefined}>
          {shortName(task.author?.full_name) || "—"}
        </span>
      ),
    },
    {
      key: "due",
      title: "Срок",
      width: "150px",
      render: (task) => {
        const label = deadlineLabel(task, now);
        return (
          <span className={`block truncate whitespace-nowrap text-[13px] ${label.none ? "text-muted" : ""}`}>
            <When overdue={label.overdue}>{label.text}</When>
          </span>
        );
      },
    },
    {
      key: "stage",
      title: "Стадия",
      width: "150px",
      render: (task) => <span className="block truncate text-[13px] text-text/80">{statusWord(task, "employee", now)}</span>,
    },
    {
      key: "more",
      title: "",
      width: "44px",
      align: "right",
      render: (task) => (
        <span className="flex justify-end">
          <MoreButton taskId={task.id} items={() => menuOf(task)} />
        </span>
      ),
    },
  ];
  const groups: Group<TaskWithPeople>[] = sections.map((section) => ({ key: section.key, title: section.title, tone: section.tone, rows: section.tasks }));
  const avatars = useAvatars();
  const emptyWords = (
    <p className="px-1 py-6 text-[14px] leading-5 text-muted">{tab === "new" ? "Новых поручений нет" : tab === "working" ? "В работе ничего нет" : "Закрытых пока нет"}</p>
  );

  return (
    <>
      <Toolbar>
        <SegmentTabs<EmployeeTab>
          aria-label="Мои дела"
          value={tab}
          onChange={(next) => writeParams({ tab: next }, { type: "desk-switch" })}
          items={OWN_TABS.map((value) => ({ value, label: OWN_TAB_LABEL[value], count: counts[value] }))}
        />
      </Toolbar>
      <ViewTransition update={SWITCH_SWAP} default="none">
        <div data-desk-tasks="" data-testid="desk-head-mine">
          {tab === "closed" ? (
            <DataGrid<TaskWithPeople>
              aria-label="Мои дела"
              columns={columns}
              groups={groups}
              rowKey={(task) => task.id}
              selectedKey={openId ?? selected}
              onSelect={(task) => setSelected(task.id)}
              onActivate={(task) => openTask(task.id)}
              onRowClick={(task) => openTask(task.id)}
              empty={emptyWords}
            />
          ) : (
            // his open orders as the director's cards (D-240): who issued it in the face's place — they
            // are all his own — and his move at the foot, always in sight
            <TaskCards
              aria-label="Мои дела"
              groups={groups}
              selectedKey={openId ?? selected}
              onSelect={(task) => setSelected(task.id)}
              onOpen={(task) => openTask(task.id)}
              highlightKey={null}
              empty={emptyWords}
              rows={NO_BOARD}
              reasons={NO_REASONS}
              receipts={undefined}
              now={now}
              meId={me.userId}
              archivedIds={NONE}
              panelOpen={Boolean(openId)}
              picked={NONE}
              avatars={avatars}
              goneIds={NONE}
              drafts={NONE}
              pickable={false}
              faceOf={(task) => ({ id: task.author_id, name: task.author?.full_name })}
              // his order passed down: its ring has its doer's shape (D-194, `doerStatus`) and the card says
              // «Делегирована · Бекзат · в работе» in the holder's words and colours (D-269) — «… · сдано ·
              // ждёт вашей проверки» amber, «… · отказ · решение за вами» red
              statusOf={(task) => doerStatus(task, doerOf(task.id))}
              relayOf={(task) => relayStage(task, doerOf(task.id), me.userId, now)}
              // his own order in the holder's colours; one passed down reads as its giver's
              mineOf={(task) => !doerOf(task.id)}
              stageWordOf={(task) => {
                const shown = doerStatus(task, doerOf(task.id));
                return shown !== task.status ? statusWord({ ...task, status: shown }, "director", now) : statusWord(task, "employee", now);
              }}
              noteOf={(task) => doerWords(doerOf(task.id))}
              // the director's reaction (D-133, D-237): gold on his own; on one passed down the doer's —
              // «делает Бекзат · ❤️» while the subtask lives, «❤️ Бекзату» once the work is accepted
              markOf={(task) => reactions.lead(task, delegates.has(task.id))}
              tailOf={(task) => reactions.tail(task, delegates.has(task.id))}
              ownMoves={(task) => {
                const move = ownMainMove(task, doingOf(task.id) !== null);
                return move ? <MiniButton label={move === "accept" ? "Принял" : "Выполнено"} main onPress={() => controls.press(move, task)} testId={`desk-own-${move}`} /> : null;
              }}
              onPick={() => undefined}
              movesOf={() => []}
              onMove={() => undefined}
              menuOf={menuOf}
            />
          )}
        </div>
      </ViewTransition>
      {controls.sheets}
      {openId && own.some((task) => task.id === openId) ? (
        // under the cards, as the director's (D-233)
        <InPanel panelKey={`own:${openId}`} onClose={closeTask} size="wide">
          <HeadOwnPanel
            key={openId}
            wide
            taskId={openId}
            me={me}
            actions={actions}
            now={now}
            delegate={delegates.get(openId) ?? null}
            branch={branch}
            controls={controls}
            onOpenTask={openTask}
          />
        </InPanel>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* «Отдел»: the department's work, as the one who runs it                       */
/* -------------------------------------------------------------------------- */

function HeadDepartment({
  me,
  lane,
  rows,
  reach,
  tree,
  branch,
  actions,
  now,
  openAnywhere,
  parents,
}: {
  me: Me;
  lane: { all: BoardTask[]; quiet: ReadonlySet<string> } | null;
  rows: readonly BoardTask[];
  reach: Reach;
  /** the structure the nearest-head rule reads (`useHeadTree`); undefined — not read yet */
  tree: HeadTree | undefined;
  branch: ReadonlySet<string>;
  actions: ReturnType<typeof useTaskActions>;
  now: Date;
  /** a task named from the panel (the head's own order over a subtask): «Мои дела» when it is his */
  openAnywhere: (id: string) => void;
  /** every task this screen holds by id — his own orders and the lane — the parents of the subtasks among them */
  parents: ReadonlyMap<string, Pick<TaskWithPeople, "deadline" | "department_id">>;
}) {
  const params = useDeskParams();
  const panel = useDeskPanel();
  const avatars = useAvatars();
  const goneIds = useGoneIds();
  const gridBox = useRef<HTMLDivElement>(null);
  const bucket = useWidthBucket(gridBox);
  const openId = params.get("id");
  const all = lane?.all ?? NO_ROWS;
  const quiet = lane?.quiet ?? NONE;
  const who = useMemo(() => ({ userId: me.userId, role: me.role }), [me.userId, me.role]);
  // «Ждут меня» — where he is the nearest head (R14); a group's work stands «У отдела», his to decide still
  const reasons = useMemo(() => headReasons(all, who, reach, now, tree), [all, who, reach, now, tree]);
  // a head away (D-236): the head above decides for him — «за Ерлана: в отпуске» in the issuer's place;
  // the away head's own «Отдел» says who decides meanwhile, in one line over the table
  const standIns = useMemo(() => standInsOf(all, who, tree), [all, who, tree]);
  const notice = useMemo(() => awayNotice(who, tree), [who, tree]);
  const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  // a group's task its head passed down stands at its doer's stage (D-194, `doerStatus`), as on the director's desk
  const doers = useMemo(() => delegatesByParent(rows), [rows]);
  const tabOf = useCallback((task: TaskWithPeople) => headTabOf(task, reasons.get(task.id) ?? null), [reasons]);

  const who_ = params.get("who");
  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const scoped = useMemo(() => {
    const words = query.trim().toLowerCase();
    return all.filter((task) => (!who_ || task.assignee_id === who_) && (!words || task.title.toLowerCase().includes(words) || (task.assignee?.full_name ?? "").toLowerCase().includes(words)));
  }, [all, who_, query]);
  const piles = useMemo(() => {
    const by: Record<DirectorTab, BoardTask[]> = { yours: [], working: [], closed: [] };
    for (const task of scoped) by[tabOf(task)].push(task);
    return by;
  }, [scoped, tabOf]);
  // the work is read before this part is mounted: the first look is decided on what waits
  const [firstTab] = useState<DirectorTab>(() => firstHeadTab(reasons));
  const asked = params.get("tab");
  const tab: DirectorTab = asked === "yours" || asked === "working" || asked === "closed" ? asked : firstTab;
  const group = groupOf(tab, params.get("group"));
  const shown = piles[tab];
  // the director's orders to his people (seen, not run) stand apart at the end: «От директора» (D-241)
  const sections = useMemo(() => {
    const built = tableSections(tab, group, shown, reasons, now);
    return tab === "closed" ? built : apartFromDirector(built, quiet);
  }, [tab, group, shown, reasons, now, quiet]);
  const ids = useMemo(() => sections.flatMap((section) => section.tasks.map((task) => task.id)), [sections]);

  const openTask = useCallback((id: string) => writeParams({ id }, { type: "desk-pick" }), []);
  const closeTask = useCallback(() => writeParams({ id: null }), []);
  const flow = usePanelFlow(ids, openId, openTask);
  const [selected, setSelected] = useState<string | null>(null);
  const [editFor, setEditFor] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const limits = useMemo(() => ({ hide: NO_LIMIT_ACTIONS, people: branch, readOnly: (task: TaskWithPeople) => quiet.has(task.id) }), [branch, quiet]);
  // a subtask's deadline stays under its parent's (D-242): the parent is his own order or a group's task in the lane
  const capOf = (task: TaskWithPeople) => deadlineCap(task, task.delegated_from ? parents.get(task.delegated_from) : null, now);
  const acts = useRowActs({
    capOf,
    actions,
    mark: flow.mark,
    tasks: all,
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
  // a task just given has a temporary id until the server answers: never sent in the read (D-245)
  const sentIds = useMemo(() => receiptIds(all), [all]);
  const receipts = useTaskReceipts(sentIds);

  const movesOf = (task: TaskWithPeople): Move[] => {
    if (quiet.has(task.id)) return [];
    const row = byId.get(task.id);
    // the colleague a refusal suggests is one press only inside his branch (B-17): else the press asks whom
    const { inside, outside } = suggestionFit(row?.suggestion, branch);
    // a subtask asking past its parent's deadline: «Другой срок» instead of «Да» (D-242)
    const cap = capOf(task);
    const capWords = grantBlocked(row?.time_request, cap) ? (cap?.words ?? null) : null;
    return rowMoves(task, reasons.get(task.id) ?? null, { request: row?.time_request, suggestion: inside ?? (outside ? { ...outside, outside: true } : null), nudgedAt: row?.nudged_at, capWords }, now);
  };
  const keysOf = (task: TaskWithPeople) => (quiet.has(task.id) ? [] : rowKeys(task, { request: Boolean(byId.get(task.id)?.time_request) }));
  const menuOf = (task: TaskWithPeople): MenuItem[] => acts.menu(task, { onOpenRow: () => openTask(task.id) });

  // who issued: the head himself, a head above, the director (seen, not run)
  const issuerOf = (task: TaskWithPeople) => standIns.get(task.id) ?? (task.author_id === me.userId ? "Вы" : shortName(task.author?.full_name) || "—");
  const onMove = (move: Move, task: TaskWithPeople, target?: HTMLElement) => {
    if (move.held) return;
    setSelected(task.id);
    acts.press(move.action, task, target ? { at: target } : undefined);
  };
  const emptyWords = !lane ? (
    <p className="px-1 py-6 text-[14px] leading-5 text-muted">Загружаю задачи отдела…</p>
  ) : (
    <p className="px-1 py-6 text-[14px] leading-5 text-muted">
      {tab === "yours" ? "Ваших решений ничего не ждёт" : tab === "working" ? "У отдела нет открытых задач — «Новая задача» сверху" : "Закрытых пока нет"}
    </p>
  );

  const { columns, tight } = taskColumns({
    shown,
    archived: NO_TASKS,
    archivedIds: NONE,
    rows: byId,
    reasons,
    receipts: receipts.data,
    now,
    meId: me.userId,
    bucket,
    group,
    archiveTab: tab === "closed",
    panelOpen: panel.isOpen,
    openId,
    picked: NONE,
    avatars,
    goneIds,
    drafts: NONE,
    issuer: issuerOf,
    pickable: false,
    quietIds: quiet,
    onPick: () => undefined,
    movesOf,
    onMove,
    menuOf: (task) => {
      setSelected(task.id);
      return menuOf(task);
    },
  });

  const onKey = (event: KeyboardEvent<HTMLDivElement>, row: TaskWithPeople | null) => {
    if (!row || !isPlainKey(event) || event.shiftKey) return false;
    // a task's window is up (D-252): «.» and the letters are its own, never the card under the veil
    if (openId) return false;
    const taken = pressTaskKey(event, row, {
      root: gridBox.current,
      letters: keysOf(row),
      onLetter: (action) => (action === "reply" ? (setFocus(row.id), openTask(row.id)) : acts.press(action, row)),
    });
    if (taken) event.preventDefault();
    return taken;
  };

  const peopleOptions = useMemo(() => {
    const names = new Map<string, { id: string; name: string; open: number }>();
    for (const task of all) {
      const known = names.get(task.assignee_id) ?? { id: task.assignee_id, name: task.assignee?.full_name ?? "", open: 0 };
      if (task.status !== "done" && task.status !== "revoked") known.open += 1;
      names.set(task.assignee_id, known);
    }
    return [...names.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name, "ru"));
  }, [all]);

  const groups: Group<TaskWithPeople>[] = sections.map((section) => ({ key: section.key, title: section.title, tone: section.tone, rows: section.tasks }));
  const row = openId ? byId.get(openId) : undefined;

  return (
    <>
      {notice ? (
        <p className="px-1 pb-2 text-[13px] leading-5 text-muted" data-testid="desk-head-away-notice">
          {notice}
        </p>
      ) : null}
      <Toolbar>
        <SegmentTabs<DirectorTab>
          aria-label="Отдел"
          value={tab}
          onChange={(next) => writeParams({ tab: next }, { type: "desk-switch" })}
          items={(["yours", "working", "closed"] as const).map((value) => ({ value, label: HEAD_TAB_LABEL[value], count: piles[value].length }))}
        />
        <Select aria-label="Человек" value={who_ ?? ""} onChange={(event) => writeParams({ who: event.target.value || null })} className={tight ? "w-[116px]" : "w-[160px]"}>
          <option value="">Все люди</option>
          {peopleOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {shortName(option.name)}
              {option.open > 0 ? ` · ${option.open}` : ""}
            </option>
          ))}
        </Select>
        <SearchField
          value={query}
          onChange={(value) => {
            setQuery(value);
            writeParams({ q: value.trim() ? value : null });
          }}
          placeholder={tight ? "Поиск" : "Поиск по задачам отдела"}
          width={tight ? 128 : 200}
        />
      </Toolbar>
      <ViewTransition update={SWITCH_SWAP} default="none">
        <div ref={gridBox} data-desk-tasks="" data-testid="desk-head-department">
          {tab === "closed" ? (
            <DataGrid<TaskWithPeople>
              aria-label="Отдел"
              columns={columns}
              groups={groups}
              rowKey={(task) => task.id}
              selectedKey={openId ?? selected}
              onSelect={(task) => setSelected(task.id)}
              onActivate={(task) => openTask(task.id)}
              onRowClick={(task) => openTask(task.id)}
              onKey={onKey}
              empty={emptyWords}
            />
          ) : (
            // the department's open work as the director's cards (D-240), in the head's hand: no marks,
            // the director's orders to his people quiet
            <TaskCards
              aria-label="Отдел"
              groups={groups}
              selectedKey={openId ?? selected}
              onSelect={(task) => setSelected(task.id)}
              onOpen={(task) => openTask(task.id)}
              highlightKey={null}
              empty={emptyWords}
              onKey={onKey}
              rows={byId}
              reasons={reasons}
              receipts={receipts.data}
              now={now}
              meId={me.userId}
              archivedIds={NONE}
              panelOpen={panel.isOpen}
              picked={NONE}
              avatars={avatars}
              goneIds={goneIds}
              drafts={NONE}
              issuer={issuerOf}
              statusOf={(task) => doerStatus(task, doers.get(task.id))}
              // a group's task its head passed down: «Делегирована · Тимофей · в работе», as the director reads it (D-269)
              relayOf={(task) => relayStage(task, doers.get(task.id), me.userId, now)}
              noteOf={(task) => doerWords(doers.get(task.id))}
              byReason={group === "reason"}
              pickable={false}
              quietIds={quiet}
              onPick={() => undefined}
              movesOf={movesOf}
              onMove={onMove}
              menuOf={(task) => {
                setSelected(task.id);
                return menuOf(task);
              }}
            />
          )}
        </div>
      </ViewTransition>
      {acts.node}
      {openId && byId.has(openId) ? (
        // under the cards, as the director's (D-233)
        <InPanel panelKey={`task:${openId}`} onClose={closeTask} size="wide">
          <TaskPanel
            key={openId}
            wide
            taskId={openId}
            me={me}
            row={row}
            base={taggedActions(actions, flow.mark)}
            now={now}
            pointsEnabled={false}
            onOpenTask={openAnywhere}
            onClose={closeTask}
            next={flow.next}
            focusToken={focus === openId ? 1 : 0}
            onFocused={() => setFocus(null)}
            editToken={editFor === openId ? 1 : 0}
            onEditing={() => setEditFor(null)}
            limits={limits}
          />
        </InPanel>
      ) : null}
    </>
  );
}
