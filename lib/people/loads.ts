"use client";

import { useMemo } from "react";

import { departmentBranch, headedBy, type Department } from "@/lib/people/org";
import { useDepartments } from "@/lib/people/org-queries";
import { useRealtimeQuery } from "@/lib/realtime/useRealtimeQuery";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/types";
import { awaitsDirector, isDirectorTask, isNearestHead, runsTask, type HeadTree } from "@/lib/tasks/department";
import { useHeadTree } from "@/lib/tasks/department-queries";
import { useMe } from "@/lib/tasks/queries";
import { isOverdue } from "@/lib/tasks/status-text";

type TaskRow = Database["public"]["Tables"]["tasks"]["Row"];
type Role = Database["public"]["Enums"]["user_role"];

/**
 * The viewer's own share of a person's open work (R17, D-224): the tasks the one looking runs — the
 * director his lane (and a department's work handed in where nobody heads the branch), a head the
 * department tasks of his tree. Late, handed in and not taken among them are what may alarm him.
 */
export type OwnLoad = { active: number; overdue: number; review: number; waiting: number; nearest: string | null };

/**
 * A person's open work. `active`, `overdue`, `review`, `nearest`, `waiting` — all of it, whoever
 * gave it: how loaded the person is. `own` — the part the viewer runs (R17): the red, the amber, the
 * hero's numbers read it through `alarmLoad`. Absent on a load made by hand (a sandbox): then all of
 * it counts as the viewer's, as before departments.
 * `waiting` — given and not accepted yet (`sent`): open, but nobody has taken it.
 */
export type Load = {
  active: number;
  overdue: number;
  review: number;
  nearest: string | null;
  waiting?: number;
  own?: OwnLoad;
  /**
   * All the work handed in, whoever accepts it. Set by `alarmLoad`, whose `review` is the viewer's
   * own only: «в работе» is what is in hand — all the work less all that is handed in (`inHand`).
   */
  handedIn?: number;
};
export type LoadColor = "gray" | "green" | "yellow" | "red";

export const LOAD_COLOR: Record<LoadColor, string> = {
  gray: "var(--text-muted)",
  green: "var(--ok)",
  yellow: "var(--warn)",
  red: "var(--danger)",
};

export const LOAD_LABEL: Record<LoadColor, string> = {
  gray: "нет дел в работе",
  green: "в срок",
  yellow: "дедлайн близко",
  red: "просрочка",
};

const OPEN: Database["public"]["Enums"]["task_status"][] = ["sent", "accepted", "in_progress", "rework", "pending_review"];

/**
 * Load rules, computed on the client; a database view only if measurement asks for it (IDEAS И-98).
 * Green is work somebody has taken: tasks given and not accepted yet are not «в срок» — a person
 * with nothing but those stays grey (the state map, lib/tasks/tone.ts: not accepted is never green).
 * Pass `alarmLoad(load)` for the viewer's colour (R17): red and amber from his own tasks only.
 */
export function loadColor(load: Load | undefined, available: boolean, now = Date.now()): LoadColor {
  if (!available || !load || load.active === 0) return "gray";
  if (load.overdue > 0) return "red";
  if (load.nearest && new Date(load.nearest).getTime() < now + 24 * 3_600_000) return "yellow";
  if (load.active - (load.waiting ?? 0) <= 0) return "gray";
  return "green";
}

/**
 * The load as the viewer's alarm reads it (R17, D-224): how much there is — all the work, taken or
 * not; what is late, handed in and close to its deadline — only the viewer's own. A department's
 * late task leaves the person's tile green for the director: the work is there, it is not his to
 * chase. Every count, ring and word on the desk's «Команда» goes through this.
 */
export function alarmLoad(load: Load): Load;
export function alarmLoad(load: Load | undefined): Load | undefined;
export function alarmLoad(load: Load | undefined): Load | undefined {
  if (!load?.own) return load;
  return { active: load.active, waiting: load.waiting, overdue: load.own.overdue, review: load.own.review, nearest: load.own.nearest, own: load.own, handedIn: load.review };
}

/** All the work handed in (`handedIn`), on any load — a plain one holds it in `review`. */
export function handedInOf(load: Load): number {
  return load.handedIn ?? load.review;
}

/**
 * What is in hand: all the work less all that is handed in, whoever accepts it — the given and not
 * taken included (`waiting`, said apart by whoever needs it). Never the viewer's `review` alone: a
 * department's work handed in to its head is not «в работе» either.
 */
export function inHand(load: Load | undefined): number {
  return load ? Math.max(0, load.active - handedInOf(load)) : 0;
}

/** Handed in to somebody else — not the viewer's to accept (R17): said quietly as «сдано», never amber. */
export function handedElsewhere(load: Load | undefined): number {
  return load ? Math.max(0, handedInOf(load) - load.review) : 0;
}

/** One open task as the team's screens read it: whose it is, who gave it, where it stands. */
export type WorkRow = Pick<TaskRow, "id" | "title" | "assignee_id" | "author_id" | "department_id" | "delegated_from" | "deadline" | "status" | "created_at">;

const blank = (): OwnLoad => ({ active: 0, overdue: 0, review: 0, waiting: 0, nearest: null });

function count(into: OwnLoad, row: WorkRow, now: number) {
  into.active += 1;
  if (row.status === "sent") into.waiting += 1;
  if (row.status === "pending_review") into.review += 1;
  if (row.deadline) {
    if (row.status !== "pending_review" && new Date(row.deadline).getTime() < now) into.overdue += 1;
    if (!into.nearest || row.deadline < into.nearest) into.nearest = row.deadline;
  }
}

/** The open work folded per person: all of it, and the part `owns` says is the viewer's (R17). */
export function foldLoads(rows: readonly WorkRow[], owns: (row: WorkRow) => boolean, now = Date.now()): Record<string, Load> {
  const all: Record<string, OwnLoad> = {};
  const own: Record<string, OwnLoad> = {};
  for (const row of rows) {
    count((all[row.assignee_id] ??= blank()), row, now);
    const mine = (own[row.assignee_id] ??= blank());
    if (owns(row)) count(mine, row, now);
  }
  const loads: Record<string, Load> = {};
  for (const [id, load] of Object.entries(all)) {
    loads[id] = { active: load.active, overdue: load.overdue, review: load.review, nearest: load.nearest, waiting: load.waiting, own: own[id] ?? blank() };
  }
  return loads;
}

/** Who is looking: their id and role. */
export type LoadViewer = { userId: string; role: Role };

const NOBODY: ReadonlySet<string> = new Set();
const NOTHING = () => false;

/**
 * Which tasks are the viewer's own (R17): the director — his lane (`isDirectorTask`) and a
 * department's work handed in where nobody heads the branch at work (`awaitsDirector`, D-224: it
 * waits for him as his own does; a head away counts as none, D-236 — `tree.people` carries who is
 * away; until the departments are read — the lane alone); a head — what he runs (`runsTask`) and is
 * the nearest head of (`isNearestHead`, R14): a group with a head of its own at work is that head's
 * alarm, not the one above; a group with nobody at its head, or with its head away, is his. Until the
 * tree is read (`tree` undefined) a head keeps the wider rule — the screen does not blink. Anybody
 * else — none.
 */
export function ownRule(viewer: LoadViewer | null | undefined, departments: readonly Department[] | undefined, tree?: HeadTree): (row: WorkRow) => boolean {
  if (!viewer) return NOTHING;
  if (viewer.role === "director") {
    // departments not read yet (or failed): his lane only — with no tree every department's handed-in
    // task would look vacant to the top and flash amber until the read lands
    if (!departments) return isDirectorTask;
    // the people say who has left and who is away (D-236): a branch whose heads are all away waits for him too
    const people = tree?.people ?? [];
    return (row) => isDirectorTask(row) || awaitsDirector(row, departments, people);
  }
  if (viewer.role === "manager" && departments) {
    const own = headedBy(viewer.userId, departments);
    if (!own) return NOTHING;
    const reach = { people: NOBODY, departments: departmentBranch(own.id, departments) };
    return (row) => runsTask(row, viewer, reach) && (!tree || isNearestHead(row, viewer, tree));
  }
  return NOTHING;
}

/** D-05 for the team's rows: late first, then by the deadline, the undated last, the newest first among equals. */
export function byUrgency<T extends Pick<WorkRow, "deadline" | "status" | "created_at">>(rows: readonly T[], now: Date = new Date()): T[] {
  const rank = (row: T) => (isOverdue(row, now) ? 0 : row.deadline ? 1 : 2);
  return [...rows].sort((a, b) => {
    const step = rank(a) - rank(b);
    if (step !== 0) return step;
    if (a.deadline && b.deadline && a.deadline !== b.deadline) return a.deadline < b.deadline ? -1 : 1;
    return b.created_at.localeCompare(a.created_at);
  });
}

/** The cache of the team's open work: the Пульс grid, «Команда» and the pickers read one list. */
export const teamWorkKey = ["tasks", "team-loads"] as const;

/**
 * The team's open work as the cache holds it: the rows wrapped, not a bare list — the caches under
 * `["tasks"]` that are lists of full task rows are patched, searched and read as such
 * (lib/tasks/task-cache.ts: `cachedTask` hands a list's row out as the task itself), and these rows
 * are a few columns only. Wrapped, they are left alone, as the folded loads were before; every task
 * change still invalidates them by the root key.
 */
export type TeamWork = { rows: WorkRow[] };

/**
 * Every open task of the company, a row each, live over `tasks`. Director RLS sees the whole
 * company; a manager sees his branch, which is exactly his team; the secretary sees none.
 */
export function useTeamWork(enabled = true) {
  return useRealtimeQuery<TeamWork>({
    queryKey: teamWorkKey,
    queryFn: async () => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase
        .from("tasks")
        .select("id, title, assignee_id, author_id, department_id, delegated_from, deadline, status, created_at")
        .in("status", OPEN);
      if (error) throw new Error(error.message);
      return { rows: data ?? [] };
    },
    channel: { table: "tasks" },
    enabled,
  });
}

/** The viewer's rule of «own» (`ownRule`), from who is signed in, the departments and — a head's — the live tree. */
export function useOwnRule(): (row: WorkRow) => boolean {
  const me = useMe().data;
  const departments = useDepartments(me?.role === "director" || me?.role === "manager").data;
  // the director reads it too: who is away decides which branch's work waits for him (D-236)
  const tree = useHeadTree(me?.role === "manager" || me?.role === "director");
  return useMemo(() => ownRule(me ? { userId: me.userId, role: me.role } : null, departments, tree), [me, departments, tree]);
}

/** What `useTeamLoads` answers: the loads and the state of the read behind them. */
export type TeamLoads = {
  data: Record<string, Load> | undefined;
  isLoading: boolean;
  isLoadingError: boolean;
  isError: boolean;
  isFetching: boolean;
  refetch: () => Promise<unknown>;
};

/**
 * The open work folded per person (`foldLoads`): the fields of a `Load` count all of it, `own` the
 * viewer's part (R17). One read of `tasks` for every screen that asks (`teamWorkKey`).
 */
export function useTeamLoads(): TeamLoads {
  const work = useTeamWork();
  const owns = useOwnRule();
  const { data: held, isLoading, isLoadingError, isError, isFetching, refetch } = work;
  const rows = held?.rows;
  const data = useMemo(() => (rows ? foldLoads(rows, owns) : undefined), [rows, owns]);
  return { data, isLoading, isLoadingError, isError, isFetching, refetch };
}
