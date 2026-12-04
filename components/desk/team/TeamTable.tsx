"use client";

import { LayoutGrid, List, Monitor, Network } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, ViewTransition, type ReactNode } from "react";

import { useDeskParams, writeDeskAddress } from "@/components/desk/DeskAddress";
import { useDeskScope } from "@/components/desk/DeskScope";
import { DataGrid, type Column, type Group } from "@/components/desk/ui/DataGrid";
import { InPanel } from "@/components/desk/ui/DeskPanel";
import { DeskScreenBone } from "@/components/desk/ui/DeskScreenBone";
import { EmptyState } from "@/components/desk/ui/EmptyState";
import { useContextMenu, type MenuItem } from "@/components/desk/ui/Menu";
import { Num } from "@/components/desk/ui/Num";
import { DeskPage, PageTitle } from "@/components/desk/ui/PageTitle";
import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import { SearchField, SegmentTabs, Select, Toolbar } from "@/components/desk/ui/Toolbar";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import { TONE_VAR, type Tone } from "@/components/desk/ui/tone";
import { When } from "@/components/desk/ui/When";
import { useMinute } from "@/components/tasks/list/TaskList";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { humanAqtobe } from "@/lib/ai/time";
import { timeOf } from "@/lib/daily-report/format";
import { useTeamDailyReportDay } from "@/lib/daily-report/queries";
import type { TeamDayRow } from "@/lib/daily-report/types";
import { todayYmd } from "@/lib/datetime/calendar";
import { pointsTone } from "@/lib/desk/format";
import { stepSpatial, type Way } from "@/lib/desk/spatial";
import { SWITCH_SWAP } from "@/lib/desk/motion";
import { personFeedHref } from "@/lib/desk/reports-address";
import { useCompanySettings } from "@/lib/dictionary-queries";
import { canChangeAccess, canEditPerson, canHeadEdit, type Who } from "@/lib/people/access";
import { usePhones, useSetWorking } from "@/lib/people/card-queries";
import { alarmLoad, byUrgency, useOwnRule, useTeamLoads, useTeamWork, type Load, type WorkRow } from "@/lib/people/loads";
import { departmentOf, departmentPath, hasDepartment, headedBy, type Department } from "@/lib/people/org";
import { useDepartments, useMyBranch } from "@/lib/people/org-queries";
import { ROLE_LABEL, isTeamMember, usePeople, type Person, type Role } from "@/lib/people/queries";
import { absenceOf, countTeam, isGoneMember } from "@/lib/people/team";
import { useTeamBalances } from "@/lib/points/queries";
import type { Health } from "@/lib/push/health";
import { usePushHealth } from "@/lib/push/health-query";
import { useComposeStore } from "@/lib/store/compose";
import { useMe, useSentTasks, type TaskWithPeople } from "@/lib/tasks/queries";
import { noPushIds, taskAttention } from "@/lib/tasks/attention";
import { useHeadTasks } from "@/lib/tasks/department-queries";
import { isOverdue, pluralRu, type TaskStatus } from "@/lib/tasks/status-text";

import { HeroBone, DeskHero, type HeroFact } from "./Hero";
import { arrowOf, onControl, stepKey, useScreenKeys } from "./keys";
import { PersonMovesBar, usePersonMoves, type MoveHandlers } from "./PersonMoves";
import type { OpenList } from "./PersonPeek";
import { PersonStats } from "./PersonStats";
import { RemoveDialog, type RemoveMode } from "./RemoveDialog";
import { useLiveStructure } from "./DepartmentDialogs";
import type { HeadScope } from "./head";
import { TeamCard, type CardTab } from "./TeamCard";
import { TeamGrid, TilesBone, tileState, type TileFacts } from "./TeamGrid";
import { TeamStructure } from "./TeamStructure";
import { AwayTag, GridBone, LoadTally, ROLE_ORDER, StateWord, addressOf, counted, loadWords, matchesPerson, reviveWords, useBoxWidth, workNote } from "./shared";

const NO_LOADS: Record<string, Load> = {};
const NO_BALANCES: Record<string, number> = {};
const NO_TASKS: TaskWithPeople[] = [];
const NO_WORK: WorkRow[] = [];
const NO_DEPARTMENTS: Department[] = [];
/** What a person is on now: handed in or not sent yet is not «now». */
const NOW_STATUSES: TaskStatus[] = ["sent", "accepted", "in_progress", "rework"];
/** Below this width of the table a column steps aside, the least needed first (the panel open, a narrow window). */
const ROOM: Partial<Record<string, number>> = { login: 900, report: 800, points: 720, department: 640 };
const ROWS = '[data-testid="desk-team-table"] [data-row-key]';
/** The tiles of the grid, in the order they stand (D-172). */
const TILES = '[data-testid="desk-team-grid"] [data-row-key]';
/** The circles of the structure (D-221): the arrows go over them as over a picture (lib/desk/spatial.ts). */
const CIRCLES = '[data-testid="desk-team-structure"] [data-row-key]';
const WAY_OF: Partial<Record<string, Way>> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

/**
 * The faces of «Команда»: a grid of people (D-172), the table, the structure — departments as a
 * tree (D-221). Whichever face, a person opens as one card in the window in the middle of the page (D-252).
 */
type View = "grid" | "list" | "structure";

function viewOf(value: string | null): View {
  return value === "list" || value === "structure" ? value : "grid";
}

/** Whose load counts: a person at work, not the wall or a person who left. */
const works = (p: Person) => p.is_active && p.role !== "tv";
/** The director's team: the people who get the work — directors and the wall stand apart. */
const crew = (p: Person) => works(p) && p.role !== "director";
/** «Без уведомлений»: no device, or the last push did not get through (D-114). */
const unreachable = (h: Health | undefined) => h !== undefined && (h.state === "off" || h.state === "broken");

type Filter = "overdue" | "review" | "unreachable" | "away" | "left";

const FILTER_LABEL: Record<Filter, string> = {
  overdue: "с просрочкой",
  review: "с работой на проверке",
  unreachable: "без уведомлений",
  away: "не на месте",
  left: "ушедшие с задачами",
};

/**
 * «Вход» from what the roster already knows without a request per person (tasks/022 B.1): the
 * push channel (D-114) — a device that takes pushes was signed in on. The red pencil only for a
 * push that failed; the card tells the rest («Последний вход», the last code).
 */
function LoginCell({ person, health }: { person: Person; health: Health | undefined }) {
  if (!person.is_active) return <span className="text-muted">вход закрыт</span>;
  if (person.role === "tv") return <span className="text-muted">киоск</span>;
  if (!health) return <span className="text-muted/50">…</span>;
  // the usual is quiet, the trouble reads in plain text — the hero has already counted it
  if (health.state === "ok" || health.state === "idle") {
    return (
      <span className="text-muted" title={`Уведомления: ${health.text}`}>
        на телефоне
      </span>
    );
  }
  if (health.state === "broken") {
    return (
      <StateWord tone="danger" title={`Уведомления: ${health.text}`}>
        пуш не прошёл
      </StateWord>
    );
  }
  return <span title={`Уведомления: ${health.text}. Вход — в карточке`}>не включены</span>;
}

/** The name, the position after it, «в отпуске» when so — one line, so the row stays 34 px. */
function NameCell({ person }: { person: Person }) {
  const position = person.position && person.position.toLowerCase() !== ROLE_LABEL[person.role].toLowerCase() ? person.position : null;
  return (
    <span className={`flex min-w-0 items-baseline gap-2.5 ${person.is_active ? "" : "opacity-55"}`}>
      <span className="truncate" title={[person.full_name, person.position].filter(Boolean).join(" · ")}>
        {person.full_name}
        {position ? <span className="text-muted"> · {position}</span> : null}
      </span>
      {person.is_active && person.role !== "tv" ? <AwayTag availability={person.availability} /> : null}
    </span>
  );
}

/**
 * Where the numbers of a person lead (R17): the list in «Задачи» that holds them. The count is all
 * the work — the director's «Все» (`whose=all`), a head's «Отдел»; what waits for the viewer —
 * «Ждут вас», his own; a head's own row — his «Мои дела».
 */
function tasksHref(person: Person, head: HeadScope | null, meId: string | undefined, waits: boolean): string {
  if (head) return person.id === meId ? "/desk/tasks?view=mine" : `/desk/tasks?view=department&who=${person.id}${waits ? "&tab=yours" : ""}`;
  return `/desk/tasks?who=${person.id}&whose=all${waits ? "&tab=yours" : ""}`;
}

/**
 * The load: the count and its tally, both lead to the person's tasks — to «Ждут вас» when the move
 * is the viewer's. The count is all the work; the red pencil and the pen only for the viewer's own
 * (R17, `alarmLoad`): what is late, what waits for him. A deadline merely close is nobody's move yet (D-158).
 */
function LoadCell({ person, load, scale, href }: { person: Person; load: Load | undefined; scale: number; href: (waits: boolean) => string }) {
  const active = load?.active ?? 0;
  if (active === 0) return <span className="text-muted">{person.availability === "active" ? "дел нет" : "—"}</span>;
  const late = (load?.overdue ?? 0) > 0;
  const waits = (load?.review ?? 0) > 0;
  const tone = late ? TONE_VAR.danger : waits ? TONE_VAR.warn : undefined;
  return (
    <Link href={href(late || waits)} className="flex items-center gap-2.5" title={`${loadWords(load)} — открыть в «Задачах»`} data-testid="team-load">
      <span className="nums w-5 text-right" style={tone ? { color: tone } : undefined}>
        {active}
      </span>
      <LoadTally load={load} scale={scale} />
    </Link>
  );
}

/**
 * What the person is on now: the most urgent open task of all their work — late first, then the
 * nearest deadline. A late deadline is said in red only on the viewer's own task (R17); a
 * department's says whose it is in its title.
 */
function NowCell({ task, now, own, note }: { task: WorkRow | undefined; now: Date; own: boolean; note: string | null }) {
  if (!task) return <span className="text-muted/40">—</span>;
  const late = own && isOverdue(task, now);
  return (
    <Link href={`/desk/tasks?id=${task.id}`} className="flex min-w-0 items-baseline gap-2 hover:underline" title={note ? `${task.title} · ${note}` : task.title} data-testid="team-now">
      <span className="min-w-[3.5em] truncate">{task.title}</span>
      {task.deadline ? (
        // today goes without its word — the column is «Сейчас»; the title keeps the room
        <When overdue={late} className="shrink-0 text-[13px] leading-5 text-muted">
          {humanAqtobe(new Date(task.deadline), now).replace(/^сегодня /, "")}
        </When>
      ) : null}
    </Link>
  );
}

/** Today's report: «18:04» — when it was handed in; a quiet dash while it is still due. */
function ReportCell({ person, row }: { person: Person; row: TeamDayRow | undefined }) {
  if (!row || row.state === "off") return null;
  if (row.state === "away") return <span className="text-muted/40">—</span>;
  if (row.state === "submitted") {
    return (
      <Link href={personFeedHref(person.id, todayYmd())} className="hover:underline" title="Открыть отчёт" data-testid="team-report">
        <When className="text-muted">{timeOf(row.report?.submitted_at)}</When>
      </Link>
    );
  }
  if (row.state === "missed") return <StateWord tone="danger">не сдан</StateWord>;
  return <span className="text-muted/50" title="Ещё не сдан">—</span>;
}

type ViewProps = {
  director: boolean;
  /** the viewer's company: the card's editor saves the photo and the phone under it */
  companyId: string | undefined;
  /** The viewer: what they may do to a row (lib/people/access). */
  me: Who | null;
  people: Person[] | undefined;
  /** The company's departments (D-221): the structure and whom each person answers to. */
  departments: Department[];
  /** The departments did not come: the structure says so, the grid and the list stand without them. */
  departmentsFailed: boolean;
  loading: boolean;
  /** Something the screen stands on did not come: it says so instead of drawing zeros. */
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
  loads: Record<string, Load>;
  balances: Record<string, number>;
  pointsOn: boolean;
  push: Map<string, Health> | undefined;
  /** The viewer's own orders and decisions: what turns a ring amber (the director's lane, a head's department tasks). */
  tasks: TaskWithPeople[];
  /** Every open task of the people in sight, whoever gave it (R17): what each is on, the card's «Задачи». */
  work: WorkRow[];
  report: Map<string, TeamDayRow> | null;
  now: Date;
  /**
   * A head's «Команда» (D-229): `people` is he and his branch; the work of his people is in sight as
   * the director's is, his people's cards are his to edit in their fields, his tree is the structure;
   * no new person, no «Удалить…», no login, no roles.
   */
  head?: HeadScope | null;
};

/**
 * «Команда» on the desk as the dispatcher's board (D-154, D-158): the total says who is here and
 * where the trouble is — each number filters the table; one row a person, 34 px, the troubled
 * first: how loaded (the count and its tally, to their tasks), what they are on now, today's
 * report, the points, whether pushes reach them. Directors and the wall stand apart below; those
 * who left are «Ушедшие» — out of sight until asked for (the toolbar's «Ушедшие · N», a search,
 * or the hero's «задач у ушедших» when someone left with work on them, D-160). The secretary sees
 * the roster only (D-104).
 *
 * Worked with a mouse and the keys (wave 3): a click on a person — a tile, a row, a circle — opens
 * their card (`TeamCard`) in the window in the middle of the page (D-252, `?p=`), the screen stays
 * behind it; a double click or Enter opens the person's page; the right button — every move of the
 * row; the arrows choose (the window follows), Space opens and closes the card, E edits in it, T
 * gives a task, Delete removes (D-160: one «Удалить…» for everybody, the dialog says what it does),
 * N — a new person, F — the search; Esc — the shell's, closes the window. `?p=<id>&remove=1` opens
 * the dialog — the order line's «удалить Ерлана». `?view=structure` — the departments as a tree
 * (D-221, `TeamStructure`): the grid's keys, the toolbar's search and filters fading the circles
 * they leave out.
 */
function TeamTableView({ director, companyId, me, people, departments, departmentsFailed, loading, failed, retrying, onRetry, loads, balances, pointsOn, push, tasks, work, report, now, head = null }: ViewProps) {
  // who sees the work of the people: the director over the company, a head over his branch (D-229)
  const lead = director || head !== null;
  // the viewer's own tasks (R17): only they turn a ring red or amber, colour a deadline, fill the hero
  const owns = useOwnRule();
  const router = useRouter();
  const pathname = usePathname();
  const setWorking = useSetWorking();
  const structureActions = useLiveStructure();
  const [removing, setRemoving] = useState<{ person: Person; mode: RemoveMode } | null>(null);
  // whose card is open (`?p=`) and how the team is laid out (`?view=`): the desk's address (D-184),
  // written without a trip to the server and changed inside a transition — that is what opens the
  // card and swaps the view as view transitions; a link and a reload bring both back
  const params = useDeskParams();
  const openId = params.get("p");
  const view = viewOf(params.get("view"));
  // the card in the window: which tab, and whose data is being edited — another person opens unedited
  const [cardTab, setCardTab] = useState<CardTab>("stats");
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = editingId !== null && editingId === openId;
  const setEditing = (on: boolean) => setEditingId(on ? openId : null);
  const [showGone, setShowGone] = useState(false);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const [filter, setFilter] = useState<Filter | null>(null);
  const [selected, setSelected] = useState<string | null>(openId);
  const search = useRef<HTMLInputElement>(null);
  const menu = useContextMenu();
  const moves = usePersonMoves("card", head?.branch);
  const [box, width] = useBoxWidth();
  const phones = usePhones();

  // the wall's kiosk is a login, not a person (D-194): it stands under the people as one line, never a tile or a row
  const all = useMemo(() => (people ?? []).filter((p) => p.role !== "tv"), [people]);
  const screens = useMemo(() => (people ?? []).filter((p) => p.role === "tv"), [people]);
  const roles = useMemo(() => {
    const present = new Set(all.filter((p) => p.is_active).map((p) => p.role));
    return (Object.keys(ROLE_ORDER) as Role[]).filter((r) => present.has(r)).sort((a, b) => ROLE_ORDER[a] - ROLE_ORDER[b]);
  }, [all]);

  // who has a task of the viewer's nobody took past the grace or whose pushes do not reach: the ring
  // turns amber, never green (D-194) — a task the viewer does not run is not his to chase (R17)
  const staleIds = useMemo(() => {
    const noPush = noPushIds(push);
    const ids = new Set<string>();
    for (const task of tasks) {
      if (task.status !== "sent" || !owns(task)) continue;
      const reason = taskAttention(task, { now, noPush });
      if (reason === "unaccepted" || reason === "no_push") ids.add(task.assignee_id);
    }
    return ids;
  }, [tasks, push, now, owns]);

  // what each person is on: their most urgent open task of all their work (R17), whoever gave it
  const current = useMemo(() => {
    const map = new Map<string, WorkRow>();
    const open = work.filter((task) => NOW_STATUSES.includes(task.status));
    for (const task of byUrgency(open, now)) if (!map.has(task.assignee_id)) map.set(task.assignee_id, task);
    return map;
  }, [work, now]);
  // «Продажи · от Марата» under a department's task (R17)
  const departmentName = useMemo(() => new Map(departments.map((d) => [d.id, d.name])), [departments]);
  const personName = useMemo(() => new Map((people ?? []).map((p) => [p.id, p.full_name])), [people]);
  const noteOf = (task: Pick<WorkRow, "department_id" | "author_id">) =>
    task.department_id ? workNote(departmentName.get(task.department_id), task.author_id ? personName.get(task.author_id) : null) : null;
  const hrefOf = (p: Person) => (waits: boolean) => tasksHref(p, head, me?.id, waits);
  // where the person stands in the structure (D-221): the peek's «Отдел», the list's column (A-10)
  const departmentLine = (p: Person): string | null => {
    const led = headedBy(p.id, departments);
    if (led) return `ведёт «${departmentPath(led, departments)}»`;
    const own = departmentOf(p, departments);
    return own ? departmentPath(own, departments) : null;
  };

  // the alarm reads the viewer's own share (R17); how much there is — all of it
  const load = (p: Person) => (works(p) ? alarmLoad(loads[p.id]) : undefined);
  const overdueOf = (p: Person) => load(p)?.overdue ?? 0;
  const reviewOf = (p: Person) => load(p)?.review ?? 0;
  const scale = Math.max(5, ...all.filter(works).map((p) => loads[p.id]?.active ?? 0));

  const heldByGone = (p: Person) => (!p.is_active && p.role !== "tv" ? (loads[p.id]?.active ?? 0) : 0);
  const passes = (p: Person): boolean => {
    if (!filter) return true;
    if (filter === "left") return heldByGone(p) > 0;
    if (!works(p)) return false;
    if (filter === "overdue") return overdueOf(p) > 0;
    if (filter === "review") return reviewOf(p) > 0;
    if (filter === "away") return absenceOf(p, now.getTime()) !== null;
    return unreachable(push?.get(p.id));
  };
  const shown = all.filter((p) => (role ? p.role === role : true) && matchesPerson(p, query, phones.data?.[p.id]) && passes(p));
  // who left: in sight when asked for — the toolbar, a search, a filter that is about them
  const goneInSight = showGone || Boolean(query) || filter === "left";
  // «Ушедшие · N» — the people who left the team (lib/people/team.ts `isGoneMember`), the same N as the
  // табель's «Больше не в команде» and the points' «у ушедших»; a director who left stands apart (D-194)
  const goneCount = all.filter(isGoneMember).length;
  const byName = (a: Person, b: Person) => a.full_name.localeCompare(b.full_name, "ru");
  // the troubled first: late, then work waiting for the director's «Принято», then by name
  const byTrouble = (a: Person, b: Person) => overdueOf(b) - overdueOf(a) || reviewOf(b) - reviewOf(a) || byName(a, b);
  const groups: Group<Person>[] = [
    { key: "crew", title: null, rows: shown.filter(crew).sort(director ? byTrouble : byName) },
    { key: "heads", title: "Директора", tone: "muted", rows: shown.filter((p) => p.is_active && !crew(p)).sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || byName(a, b)) },
    { key: "gone", title: "Ушедшие", tone: "muted", rows: goneInSight ? shown.filter(isGoneMember).sort(byName) : [] },
    { key: "gone-heads", title: "Директора, которых больше нет", tone: "muted", rows: goneInSight ? shown.filter((p) => !p.is_active && !isGoneMember(p)).sort(byName) : [] },
  ];

  const columns: Column<Person>[] = [
    {
      key: "name",
      title: "Имя",
      width: lead ? "minmax(180px,1.25fr)" : "minmax(220px,1fr)",
      sort: byName,
      render: (p) => <NameCell person={p} />,
    },
  ];
  if (!lead) {
    columns.push({
      key: "role",
      title: "Роль",
      width: "minmax(132px,180px)",
      sort: (a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || byName(a, b),
      render: (p) => <span className={p.is_active ? "" : "text-muted"}>{ROLE_LABEL[p.role]}</span>,
    });
  }
  // where each stands (A-10): only in a company that has departments — one without them reads as it did
  if (departments.length > 0) {
    columns.push({
      key: "department",
      title: "Отдел",
      width: "minmax(120px,0.8fr)",
      sort: (a, b) => (departmentLine(a) ?? "~").localeCompare(departmentLine(b) ?? "~", "ru") || byName(a, b),
      render: (p) => {
        // the director, the secretary and the wall stand outside the departments (D-236)
        if (!hasDepartment(p.role)) return null;
        const line = departmentLine(p);
        return line ? (
          <span className={`block truncate ${p.is_active ? "" : "text-muted"}`} title={line} data-testid="team-department">
            {line}
          </span>
        ) : (
          <span className="text-muted">без отдела</span>
        );
      },
    });
  }
  if (lead) {
    columns.push(
      {
        key: "load",
        title: "Нагрузка",
        width: "132px",
        sort: (a, b) => overdueOf(a) - overdueOf(b) || reviewOf(a) - reviewOf(b) || (load(a)?.active ?? 0) - (load(b)?.active ?? 0),
        // a director gets no orders: a dash unless somebody gave them one; who left shows only what is still on them
        render: (p) => {
          const held = loads[p.id]?.active ?? 0;
          if (!p.is_active && held > 0) return <LoadCell person={p} load={alarmLoad(loads[p.id])} scale={scale} href={hrefOf(p)} />;
          return crew(p) || (works(p) && held > 0) ? <LoadCell person={p} load={load(p)} scale={scale} href={hrefOf(p)} /> : <span className="text-muted/40">—</span>;
        },
      },
      {
        key: "now",
        title: "Сейчас",
        // what they are on gives way first on a narrower window: the title truncates
        width: "minmax(0,1.5fr)",
        // the undated last, whichever way
        sort: (a, b) => (current.get(a.id)?.deadline ?? "9999").localeCompare(current.get(b.id)?.deadline ?? "9999"),
        render: (p) => {
          if (!crew(p) && !current.has(p.id)) return null;
          const task = current.get(p.id);
          return <NowCell task={task} now={now} own={task ? owns(task) : false} note={task ? noteOf(task) : null} />;
        },
      },
    );
    if (report) {
      columns.push({
        key: "report",
        title: "Отчёт",
        width: "92px",
        sort: (a, b) => (report.get(a.id)?.report?.submitted_at ?? "~").localeCompare(report.get(b.id)?.report?.submitted_at ?? "~"),
        render: (p) => <ReportCell person={p} row={report.get(p.id)} />,
      });
    }
    if (pointsOn) {
      columns.push({
        key: "points",
        title: "Очки",
        width: "96px",
        align: "right",
        sort: (a, b) => (balances[a.id] ?? 0) - (balances[b.id] ?? 0),
        // the director and the wall play no game (the phone's roster rule)
        render: (p) => {
          if (!crew(p)) return <span className="text-muted/40">—</span>;
          const value = balances[p.id] ?? 0;
          return <Num value={value} tone={pointsTone(value)} />;
        },
      });
    }
  }
  // the push channel is the director's and the secretary's to look after: a head has no column of it (D-229)
  if (!head) {
    columns.push({
      key: "login",
      title: "Уведомления",
      width: "minmax(124px,160px)",
      sort: (a, b) => Number(unreachable(push?.get(a.id))) - Number(unreachable(push?.get(b.id))) || byName(a, b),
      render: (p) => <LoginCell person={p} health={push?.get(p.id)} />,
    });
  }

  // the hero: who is here, and the trouble — each number a filter of the table
  // «на месте» and «отсутствуют» by the one rule of the product (lib/people/team.ts, D-194): «отошёл до …» is away too
  const staff = all.filter(isTeamMember);
  const tally = countTeam(staff, now.getTime());
  const present = tally.here;
  const away = tally.away;
  const lateCount = staff.filter((p) => overdueOf(p) > 0).length;
  const reviewCount = staff.filter((p) => reviewOf(p) > 0).length;
  const deaf = push ? staff.filter((p) => unreachable(push.get(p.id))).length : 0;
  // work still on people who left: nobody does it — the director hands it over (D-160)
  const orphaned = all.reduce((sum, p) => sum + heldByGone(p), 0);
  const open = staff.reduce((sum, p) => sum + (loads[p.id]?.active ?? 0), 0);
  const toggle = (next: Filter) => () => setFilter((was) => (was === next ? null : next));
  // a trouble that is not there takes no room: the line under the figure says «просрочек нет»
  const trouble = (key: Filter, value: number, label: string, tone: Tone | null): HeroFact[] =>
    value > 0 || filter === key ? [{ key, value, label, tone, onClick: toggle(key), active: filter === key, title: filter === key ? "Показать всех" : "Показать только их" }] : [];
  const facts: HeroFact[] = lead
    ? [
        // who left is the director's to hand over (D-160): a head sees them as history only
        ...(head ? [] : trouble("left", orphaned, `${pluralRu(orphaned, ["задача", "задачи", "задач"])} у ушедших`, "danger")),
        ...trouble("overdue", lateCount, "с просрочкой", "danger"),
        ...trouble("review", reviewCount, "на проверке", "warn"),
        ...(head ? [] : trouble("unreachable", deaf, "без уведомлений", null)),
        // all the work of the team: the list that holds it all — the director's «Все», a head's «Отдел» (R17)
        { key: "open", value: open, label: pluralRu(open, ["открытая задача", "открытые задачи", "открытых задач"]), href: head ? "/desk/tasks?view=department" : "/desk/tasks?whose=all", title: "Открыть «Задачи»" },
      ]
    : [...trouble("unreachable", deaf, "без уведомлений", null), ...trouble("away", away, "не на месте", null)];
  const calm = lead && lateCount === 0 && reviewCount === 0 ? "просрочек нет" : null;
  const sub = [away > 0 ? `из ${counted(staff.length, ["человека", "человек", "человек"])} · ${counted(away, ["отсутствует", "отсутствуют", "отсутствуют"])}` : "вся команда", calm]
    .filter(Boolean)
    .join(" · ");

  /* ---- the moves of a row: the peek, the card, the menu and the letters say the same ---- */
  const addressOf_ = (id: string | null, face: View = view) => {
    const next = new URLSearchParams();
    if (face !== "grid") next.set("view", face);
    if (id) next.set("p", id);
    const query = next.toString();
    // the screen's own path (`/desk/team`; the sandbox's on /dev/structure?as=head)
    return query ? `${pathname}?${query}` : pathname;
  };
  // the card in the window: a quick hand on the keys sees the next person's card at once, the move
  // still playing ends there
  const peek = (id: string | null, fromKeys = false) => writeDeskAddress(addressOf_(id), { type: "desk-pick", burst: fromKeys });
  // the card open as the address says now — a pick may still wait for its transition
  const switchView = (face: View) => writeDeskAddress(addressOf_(new URLSearchParams(window.location.search).get("p"), face), { type: "desk-switch" });
  const choose = (id: string, fromKeys = false) => {
    setSelected(id);
    // the window follows the choice while it is open
    if (openId && openId !== id) peek(id, fromKeys);
  };
  const openCard = (id: string) => router.push(`/desk/team/${id}`);
  // a click on a person: the window comes with its veil, so the second click of a double click lands
  // on the veil, not on the person — whom the click before it opened is kept for that click (below)
  const pressed = useRef<string | null>(null);
  // `toggle` — the tile and the circle: pressed again (Space on the focused one), the card closes
  const press = (id: string, toggle: boolean) => {
    pressed.current = id;
    setSelected(id);
    peek(toggle && openId === id ? null : id);
  };
  useEffect(() => {
    // on the way down, before the page's own handlers: any single click forgets the press (the
    // person's own click sets it again right after); the second click of a double click lands
    // wherever the window's coming puts it — on the veil, on the window, on the page between two
    // pictures of the transition — so it is taken by what was pressed, not by where it lands, before
    // anything answers it: the double click opens the person's page
    const onClick = (event: MouseEvent) => {
      if (event.detail < 2) {
        pressed.current = null;
        return;
      }
      const id = pressed.current;
      // still on the person's own tile, row or circle: its own double click opens the page
      if (!id || (event.target instanceof Element && event.target.closest("#desk-main"))) return;
      event.stopPropagation();
      event.preventDefault();
      pressed.current = null;
      router.push(`/desk/team/${id}`);
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, [router]);
  const byId = (id: string | null) => (id ? (all.find((p) => p.id === id) ?? null) : null);
  // a director gets no orders here, and nobody gives one to themselves
  const givable = (p: Person) => director && works(p) && p.role !== "director" && p.id !== me?.id;
  // a head: the cards of his own working people (D-229); the others — as `lib/people/access.ts` says
  const editable = (p: Person) => (!me ? false : head ? canHeadEdit(me, p, head.branch) : canEditPerson(me, p));
  // the order line is under the veil while the person's window is up: the window goes first
  const give = (p: Person) => {
    if (openId) peek(null);
    useComposeStore.getState().request("", { id: p.id, name: p.full_name, address: addressOf(p) });
  };
  // every face edits in the card in the window
  const edit = (p: Person) => {
    if (openId !== p.id) peek(p.id);
    setCardTab("data");
    setEditingId(p.id);
  };
  // one set of moves on every desk card (D-194): the order and the words from lib/desk/person-moves.ts,
  // the doing here where «Команда» does it its own way — edits in the card, opens its dialogs
  const handlersOf = (p: Person): MoveHandlers => ({
    give: () => give(p),
    edit: () => edit(p),
    card: () => openCard(p.id),
    revive: () => revive(p),
    // the code itself is issued on the card, in front of the person — the menu only leads there
    login: () => router.push(`/desk/team/${p.id}?login=1`),
    pass: () => setRemoving({ person: p, mode: "pass" }),
    remove: () => remove(p),
  });
  const heldBy = (p: Person) => (p.is_active ? 0 : (loads[p.id]?.active ?? 0));
  const menuOf = (p: Person): MenuItem[] => {
    const items = moves.menu(p, handlersOf(p), heldBy(p));
    const peekItem: MenuItem = {
      key: "peek",
      label: openId === p.id ? "Закрыть карточку" : "Открыть карточку",
      hint: "Space",
      onSelect: () => peek(openId === p.id ? null : p.id),
    };
    // the card in the window (Space) beside the person's page (Enter)
    const at = items.findIndex((item) => item !== "separator" && item.key === "card");
    return at < 0 ? [peekItem, ...items] : [...items.slice(0, at + 1), peekItem, ...items.slice(at + 1)];
  };
  /** «Удалить…» of a person at work, «Удалить насовсем…» of one who left — the same key for both. */
  const removable = (p: Person) => Boolean(me && canChangeAccess(me, p));
  const remove = (p: Person) => setRemoving({ person: p, mode: p.is_active ? "remove" : "erase" });
  const revive = (p: Person) =>
    setWorking.mutate(
      { id: p.id, working: true },
      {
        onSuccess: () => toast(reviveWords(p, departments)),
        onError: (error) => toast(error.message),
      },
    );

  /* ---- the keys: by the physical key, never while a field or a menu has them ---- */
  const chosenId = selected ?? openId;
  // the page of the person whose card is open or whose tile is chosen is fetched ahead: «Открыть»
  // lands without waiting for the server, and only a page that lands at once lets the circle fly
  // to it (D-184). Next keeps one copy, so walking the tiles asks once a person.
  const ahead = openId ?? chosenId;
  useEffect(() => {
    if (ahead) router.prefetch(`/desk/team/${ahead}`);
  }, [ahead, router]);
  useScreenKeys((event) => {
    // the structure is a picture: ←/→ along the line and across the columns, ↑/↓ down and up the levels
    const way = view === "structure" ? WAY_OF[event.code] : undefined;
    if (way) {
      const boxes = [...document.querySelectorAll<HTMLElement>(CIRCLES)].map((el) => {
        const r = el.getBoundingClientRect();
        return { key: el.dataset.rowKey ?? "", left: r.left, top: r.top, width: r.width, height: r.height };
      });
      const next = stepSpatial(boxes, chosenId, way);
      if (next) {
        choose(next, true);
        document.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(next)}"]`)?.scrollIntoView({ block: "nearest" });
      }
      return Boolean(next);
    }
    // the grid reads as lines of tiles: ←/→ walk them as ↑/↓ do
    const arrow = arrowOf(event) ?? (view === "grid" ? (event.code === "ArrowRight" ? "down" : event.code === "ArrowLeft" ? "up" : null) : null);
    if (arrow) {
      // the order on screen, after the table's own sort (the grid: the tiles in reading order; the structure: the circles top down)
      const keys = [...document.querySelectorAll<HTMLElement>(view === "grid" ? TILES : view === "structure" ? CIRCLES : ROWS)].map((row) => row.dataset.rowKey ?? "");
      const next = stepKey(keys, chosenId, arrow === "down");
      if (next) {
        choose(next, true);
        document.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(next)}"]`)?.scrollIntoView({ block: "nearest" });
      }
      return Boolean(next);
    }
    // Esc is the shell's: it closes the window (the editor in the card takes it first, usePersonForm)
    // new people are the director's and the secretary's (D-229)
    if (event.code === "KeyN" && !head) {
      router.push("/desk/team/new");
      return true;
    }
    if (event.code === "KeyF") {
      search.current?.focus();
      return true;
    }
    const person = byId(chosenId);
    if (!person) return false;
    if ((event.code === "Enter" || event.code === "NumpadEnter") && !onControl(event.target)) {
      openCard(person.id);
      return true;
    }
    if (event.code === "Space" && !onControl(event.target)) {
      peek(openId === person.id ? null : person.id, true);
      return true;
    }
    if (event.code === "KeyE" && editable(person)) {
      edit(person);
      return true;
    }
    if (event.code === "KeyT" && givable(person)) {
      give(person);
      return true;
    }
    if ((event.code === "Delete" || event.code === "Backspace") && removable(person)) {
      remove(person);
      return true;
    }
    return false;
  });
  // the order line's «удалить Ерлана» lands here with the person and the dialog asked for: the
  // address holds the question until the dialog closes
  const asked = params.get("remove") === "1" ? byId(openId) : null;
  const dialog: { person: Person; mode: RemoveMode } | null = removing ?? (asked && removable(asked) ? { person: asked, mode: asked.is_active ? "remove" : "erase" } : null);
  const closeDialog = () => {
    setRemoving(null);
    if (asked) writeDeskAddress(addressOf_(asked.id));
  };
  useShortcuts("Команда", [
    ...(view === "structure"
      ? [
          { keys: ["←", "→"], label: "Соседний человек и соседняя колонка" },
          { keys: ["↑", "↓"], label: "Уровень выше и ниже" },
        ]
      : [{ keys: view === "grid" ? ["←", "→"] : ["↑", "↓"], label: "Выбрать человека" }]),
    { keys: ["Space"], label: "Открыть и закрыть карточку" },
    { keys: ["Enter"], label: "Открыть полную карточку" },
    { keys: ["E"], label: "Изменить в карточке" },
    { keys: ["Esc"], label: "Закрыть карточку" },
    ...(director ? [{ keys: ["T"], label: "Дать задачу" }] : []),
    // a head neither removes nor adds people (D-229)
    ...(head
      ? []
      : [
          { keys: ["Del"], label: "Удалить (у ушедшего — насовсем)" },
          { keys: ["N"], label: "Новый сотрудник" },
        ]),
    { keys: ["F"], label: "Поиск по команде" },
  ]);

  // the dashboard of a person (components/desk/team/PersonStats.tsx, D-172)
  const statsOf = (p: Person): ReactNode => <PersonStats person={p} now={now} />;
  const factsOf = (p: Person): TileFacts => ({
    stale: staleIds.has(p.id),
    load: load(p) ?? (p.is_active ? undefined : alarmLoad(loads[p.id])),
    report: report?.get(p.id),
    balance: pointsOn && crew(p) ? (balances[p.id] ?? 0) : null,
    push: push?.get(p.id),
  });
  const count = shown.filter((p) => p.is_active).length;
  const narrowed = Boolean(query || role || filter);
  const opened = failed ? null : byId(openId);
  // left out by the search, the role or a number of the hero: pale in the structure, the tree stays whole
  const shownIds = new Set(shown.map((p) => p.id));
  // the person's open work, whoever gave it (R17), and the viewer's own orders not sent yet
  const openTasksOf = (id: string): WorkRow[] =>
    byUrgency([...work.filter((task) => task.assignee_id === id), ...tasks.filter((task) => task.assignee_id === id && task.status === "scheduled")], now);
  const listOf = (p: Person): OpenList => ({ tasks: openTasksOf(p.id), href: tasksHref(p, head, me?.id, false), noteOf, owns });
  const visibleColumns = columns.filter((column) => width === 0 || width >= (ROOM[column.key] ?? 0));

  return (
    <DeskPage width="full">
      <PageTitle
        title="Команда"
        // new people are the director's and the secretary's (D-229): a head's «Команда» has no button for it
        actions={
          head ? undefined : (
            <Tooltip label="Добавить человека" keys={["N"]} side="bottom">
              <Button size="sm" onClick={() => router.push("/desk/team/new")} data-testid="desk-team-new">
                Новый сотрудник
              </Button>
            </Tooltip>
          )
        }
      />
      {failed ? (
        <EmptyState
          title="Не смог загрузить команду"
          hint="Проверьте связь и попробуйте ещё раз"
          action={
            <Button size="sm" variant="secondary" loading={retrying} onClick={onRetry} data-testid="desk-team-retry">
              Повторить
            </Button>
          }
        />
      ) : loading ? (
        <HeroBone />
      ) : (
        <DeskHero
          testId="desk-team-hero"
          value={present}
          title="на месте"
          sub={sub}
          facts={facts}
        />
      )}
      {failed ? null : <Toolbar
        end={
          <span className="nums text-[13px] leading-4 text-muted">
            {loading ? " " : filter ? `${FILTER_LABEL[filter]}: ${count}` : counted(query || role ? count : staff.length, ["человек", "человека", "человек"])}
          </span>
        }
      >
        <SegmentTabs
          value={view}
          onChange={switchView}
          aria-label="Вид"
          items={[
            {
              value: "grid",
              label: (
                <span className="inline-flex items-center gap-1.5" data-testid="desk-team-view-grid">
                  <LayoutGrid size={14} aria-hidden />
                  Сетка
                </span>
              ),
            },
            {
              value: "list",
              label: (
                <span className="inline-flex items-center gap-1.5" data-testid="desk-team-view-list">
                  <List size={14} aria-hidden />
                  Список
                </span>
              ),
            },
            {
              value: "structure",
              label: (
                <span className="inline-flex items-center gap-1.5" data-testid="desk-team-view-structure">
                  <Network size={14} aria-hidden />
                  Структура
                </span>
              ),
            },
          ]}
        />
        <SearchField ref={search} value={query} onChange={setQuery} placeholder="Имя, должность или как зовут в речи  ·  F" width={340} aria-label="Поиск по команде" />
        <Select value={role} onChange={(event) => setRole(event.target.value as Role | "")} aria-label="Роль" data-testid="desk-team-role">
          <option value="">Все роли</option>
          {roles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
        {all.some((p) => !p.is_active) && !query && filter !== "left" ? (
          <button
            type="button"
            onClick={() => setShowGone((was) => !was)}
            aria-pressed={showGone}
            className={`inline-flex h-8 items-center gap-1.5 text-[14px] leading-5 hover:underline ${showGone ? "text-accent" : "text-muted"}`}
            data-testid="desk-team-gone"
          >
            Ушедшие{goneCount > 0 ? <> · <span className="nums">{goneCount}</span></> : null}
            {showGone ? <span aria-hidden>×</span> : null}
          </button>
        ) : null}
        {filter ? (
          <button
            type="button"
            onClick={() => setFilter(null)}
            className="inline-flex h-8 items-center gap-1.5 text-[14px] leading-5 text-accent hover:underline"
            data-testid="desk-team-filter"
          >
            {FILTER_LABEL[filter]}
            <span aria-hidden>×</span>
          </button>
        ) : null}
      </Toolbar>}
      {failed ? null : (
        // «Сетка», «Список» and «Структура» swap as pictures, only when the switch is pressed (D-184)
        <ViewTransition update={SWITCH_SWAP} default="none">
          {loading ? (
            view === "list" ? (
              <GridBone columns={lead ? 6 : 3} />
            ) : (
              <TilesBone />
            )
          ) : view === "structure" ? (
            <TeamStructure
              people={all}
              departments={departments}
              failed={departmentsFailed}
              // a head shapes the groups of his own tree (D-229)
              canManage={me?.role === "director" || me?.role === "secretary" || head !== null}
              head={head ?? undefined}
              stateOf={(p) => tileState(p, factsOf(p).load, crew(p), staleIds.has(p.id))}
              faded={(p) => !shownIds.has(p.id)}
              chosenId={chosenId}
              openId={opened ? opened.id : null}
              onOpen={(id) => press(id, true)}
              onCard={openCard}
              onMenu={(id, event) => {
                const person = byId(id);
                if (!person) return;
                choose(id);
                menu.open(event, menuOf(person));
              }}
              actions={structureActions}
            />
          ) : view === "grid" ? (
            shown.length === 0 ? (
              <EmptyState
                tone={filter && !query && !role ? "ok" : undefined}
                title={filter && !query && !role ? `Никого ${FILTER_LABEL[filter]}` : narrowed ? "Никого не нашлось" : "В команде пока никого"}
                hint={filter ? "Фильтр снимается повторным нажатием на число сверху" : narrowed ? "Поиск — по имени, должности и тому, как человека зовут в речи" : "Добавьте первого — он войдёт по коду из 8 цифр"}
              />
            ) : (
              <TeamGrid
                groups={groups}
                // the tiles' facts of work: the director's and a head's over his people
                director={lead}
                crew={crew}
                factsOf={factsOf}
                chosenId={chosenId}
                openId={opened ? opened.id : null}
                onOpen={(id) => press(id, true)}
                onCard={openCard}
                onMenu={(id, event) => {
                  const person = byId(id);
                  if (!person) return;
                  choose(id);
                  menu.open(event, menuOf(person));
                }}
              />
            )
          ) : (
            <div
              ref={box}
              data-testid="desk-team-table"
              // the right button on a row: its moves at the cursor, the row chosen under them
              onContextMenu={(event) => {
                const person = byId((event.target as HTMLElement).closest<HTMLElement>("[data-row-key]")?.dataset.rowKey ?? null);
                if (!person) return;
                // the row under the cursor is chosen, as in a file list
                choose(person.id);
                menu.open(event, menuOf(person));
              }}
            >
              <DataGrid
                aria-label="Команда"
                columns={visibleColumns}
                groups={groups}
                rowKey={(p) => p.id}
                selectedKey={chosenId}
                onSelect={(p) => choose(p.id)}
                onActivate={(p) => openCard(p.id)}
                // a click opens the card in the window, the table stays behind it; the load and the task in a row lead on their own
                onRowClick={(p) => press(p.id, false)}
                empty={
                  <EmptyState
                    tone={filter && !query && !role ? "ok" : undefined}
                    title={filter && !query && !role ? `Никого ${FILTER_LABEL[filter]}` : narrowed ? "Никого не нашлось" : "В команде пока никого"}
                    hint={
                      filter
                        ? "Фильтр снимается повторным нажатием на число сверху"
                        : narrowed
                          ? "Поиск — по имени, должности и тому, как человека зовут в речи"
                          : "Добавьте первого — он войдёт по коду из 8 цифр"
                    }
                    action={
                      narrowed ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setFilter(null);
                            setQuery("");
                            setRole("");
                          }}
                        >
                          Показать всех
                        </Button>
                      ) : null
                    }
                  />
                }
              />
            </div>
          )}
        </ViewTransition>
      )}

      {!failed && !loading && screens.length > 0 && !query && !filter && !role ? <ScreensLine screens={screens} director={director} /> : null}

      {/* the person's card in the window in the middle of the page (D-252), whichever face: it flies
          out of their tile, row or circle (`data-row-key`) and back; the window's ×, Esc and a click
          beside it close it. Outside the faces' boundary: switching the face keeps it open */}
      {opened && me ? (
        <InPanel panelKey={`person:${opened.id}`} onClose={() => peek(null)} size="large">
          <TeamCard
            person={opened}
            director={director}
            crew={crew(opened)}
            me={me}
            companyId={companyId}
            roster={all}
            phone={phones.data?.[opened.id] ?? null}
            phonesReady={!phones.isPending}
            load={load(opened) ?? (opened.is_active ? undefined : alarmLoad(loads[opened.id]))}
            stale={staleIds.has(opened.id)}
            tasks={lead ? listOf(opened) : null}
            push={push?.get(opened.id)}
            now={now}
            tab={cardTab}
            onTab={setCardTab}
            editing={editing}
            onEditing={setEditing}
            moves={
              <PersonMovesBar
                person={opened}
                moves={moves}
                handlers={handlersOf(opened)}
                held={heldBy(opened)}
                testId="team-card"
                keys
                hide={editing ? ["edit"] : []}
              />
            }
            stats={director && crew(opened) ? statsOf(opened) : null}
            head={head ?? undefined}
          />
        </InPanel>
      ) : null}
      {menu.node}
      {moves.node}
      {dialog ? (
        <RemoveDialog
          person={dialog.person}
          roster={all}
          director={director}
          mode={dialog.mode}
          onClose={closeDialog}
          // the person is gone from the team: the window does not stay on them
          onDone={() => (openId === dialog.person.id ? peek(null) : undefined)}
        />
      ) : null}
    </DeskPage>
  );
}

/**
 * The wall's kiosk under the people (D-194): one quiet line, never a tile — its card still holds
 * the code to connect it and «Выключить экран»; what it shows is «Экран»'s, the director's.
 */
function ScreensLine({ screens, director }: { screens: readonly Person[]; director: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-muted" data-testid="desk-team-screens">
      <Monitor size={16} aria-hidden className="shrink-0" />
      {screens.map((screen, index) => (
        <span key={screen.id} className="inline-flex min-w-0 items-center gap-1">
          {index === 0 ? <span>{screens.length > 1 ? "Экраны на стене:" : "Экран на стене:"}</span> : null}
          <Link href={`/desk/team/${screen.id}`} className="max-w-[240px] truncate text-text hover:underline" title="Код входа и «Выключить экран» — в его карточке" data-testid="desk-team-screen">
            {screen.full_name}
          </Link>
          {screen.is_active ? null : <span>· выключен</span>}
          {index < screens.length - 1 ? <span aria-hidden>,</span> : null}
        </span>
      ))}
      {director ? (
        <Link href="/desk/screen" className="hover:text-text hover:underline">
          Что на стене — в «Экране» →
        </Link>
      ) : null}
    </p>
  );
}

/** The director's board: loads, what each is on, today's reports and points come with it. */
function DirectorTeam() {
  const { pointsEnabled } = useDeskScope();
  const now = useMinute();
  const me = useMe();
  const people = usePeople();
  const departments = useDepartments();
  const loads = useTeamLoads();
  // the same read as the loads (one cache): the rows behind them, for «Сейчас» and the card's «Задачи»
  const work = useTeamWork();
  const balances = useTeamBalances(pointsEnabled);
  const push = usePushHealth();
  const sent = useSentTasks(me.data?.userId);
  // reports switched off for the company: no column, and no call that would only be refused
  const settings = useCompanySettings();
  const reportsOn = settings.data ? settings.data.daily_report.enabled : undefined;
  const day = useTeamDailyReportDay(todayYmd(now), me.data?.companyId, reportsOn === true);
  const report = useMemo(() => (day.data ? new Map(day.data.rows.map((row) => [row.user_id, row])) : null), [day.data]);
  // stale data stays on a failed refresh; only what never came breaks the screen
  const failed = people.isLoadingError || loads.isLoadingError || sent.isLoadingError;
  return (
    <TeamTableView
      director
      companyId={me.data?.companyId}
      me={me.data ? { id: me.data.userId, role: me.data.role } : null}
      people={people.data}
      departments={departments.data ?? NO_DEPARTMENTS}
      departmentsFailed={departments.isLoadingError}
      loading={people.isLoading || loads.isLoading}
      failed={failed}
      retrying={people.isFetching || loads.isFetching || sent.isFetching}
      onRetry={() => {
        void people.refetch();
        void loads.refetch();
        void sent.refetch();
      }}
      loads={loads.data ?? NO_LOADS}
      balances={balances.data ?? NO_BALANCES}
      // no points came: no column, rather than a zero for everyone
      pointsOn={pointsEnabled && !balances.isLoadingError}
      push={push.data}
      tasks={sent.data ?? NO_TASKS}
      work={work.data?.rows ?? NO_WORK}
      report={reportsOn === false || day.isError ? null : (report ?? new Map())}
      now={now}
    />
  );
}

/** The secretary's: the roster only — nobody's tasks or points are hers to read (D-104). */
function SecretaryTeam() {
  const now = useMinute();
  const me = useMe();
  const people = usePeople();
  const departments = useDepartments();
  const push = usePushHealth();
  return (
    <TeamTableView
      director={false}
      companyId={me.data?.companyId}
      me={me.data ? { id: me.data.userId, role: me.data.role } : null}
      people={people.data}
      departments={departments.data ?? NO_DEPARTMENTS}
      departmentsFailed={departments.isLoadingError}
      loading={people.isLoading}
      failed={people.isLoadingError}
      retrying={people.isFetching}
      onRetry={() => void people.refetch()}
      loads={NO_LOADS}
      balances={NO_BALANCES}
      pointsOn={false}
      push={push.data}
      tasks={NO_TASKS}
      work={NO_WORK}
      report={null}
      now={now}
    />
  );
}

/**
 * A head's «Команда» (D-229): he and his branch — the people of the department he heads and of its
 * groups, those who left among them as history; the work of his people from the tasks he sees
 * (`useHeadTasks`), no reports, no points, no push column. Somebody with the role who heads no
 * department has no team here yet: the screen says who gives one.
 */
function HeadTeam() {
  const now = useMinute();
  const me = useMe();
  const userId = me.data?.userId;
  const people = usePeople();
  const departments = useDepartments();
  const mine = useMyBranch(userId);
  const loads = useTeamLoads();
  const work = useTeamWork();
  const tasks = useHeadTasks(userId, mine.reach, Boolean(mine.department));
  const head = useMemo<HeadScope | null>(
    () => (mine.department ? { department: mine.department, tree: mine.reach.departments, branch: mine.branch } : null),
    [mine.department, mine.reach, mine.branch],
  );
  const team = useMemo(() => people.data?.filter((p) => p.id === userId || mine.branch.has(p.id)), [people.data, userId, mine.branch]);
  if (mine.isLoading) return <DeskScreenBone title="Команда" width="full" />;
  if (!head) {
    return (
      <DeskPage width="full">
        <PageTitle title="Команда" />
        <EmptyState title="Вы пока не ведёте отдел" hint="Отдел и его людей назначают директор и секретарь — тогда здесь появится ваша команда." />
      </DeskPage>
    );
  }
  return (
    <TeamTableView
      director={false}
      head={head}
      companyId={me.data?.companyId}
      me={me.data ? { id: me.data.userId, role: me.data.role } : null}
      people={team}
      departments={departments.data ?? NO_DEPARTMENTS}
      departmentsFailed={departments.isLoadingError}
      loading={people.isLoading || loads.isLoading}
      failed={people.isLoadingError}
      retrying={people.isFetching || loads.isFetching}
      onRetry={() => {
        void people.refetch();
        void loads.refetch();
      }}
      loads={loads.data ?? NO_LOADS}
      balances={NO_BALANCES}
      pointsOn={false}
      push={undefined}
      tasks={tasks.data ?? NO_TASKS}
      work={work.data?.rows ?? NO_WORK}
      report={null}
      now={now}
    />
  );
}

export function TeamTable() {
  const { role } = useDeskScope();
  // the head's own view (D-229): the role is read from `me`, so the screen knows it whatever the shell's list of desk roles says
  const me = useMe();
  if (me.data?.role === "manager") return <HeadTeam />;
  return role === "director" ? <DirectorTeam /> : <SecretaryTeam />;
}
