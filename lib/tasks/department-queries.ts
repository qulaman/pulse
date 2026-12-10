"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { create } from "zustand";

import { useDepartments } from "@/lib/people/org-queries";
import { usePeople } from "@/lib/people/queries";

import { applySubtaskChange, CHAT_TYPES, toBoardTask, wantsNames, type BoardTask } from "@/lib/pulse/board";
import { useRealtimeListener, useRealtimeQuery } from "@/lib/realtime/useRealtimeQuery";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/types";

import { BOARD_NOTES, BOARD_SELECT, namesOf } from "./board-queries";
import { batchesOf, fromDirectorLane, linksWanted, type ChainLink, type HeadTree, type Reach } from "./department";
import { headAskCount, readHeadAsks, type HeadAsk } from "./head-decisions";
import { setCompanyDepartments, useDepartmentsKey } from "./issued";
import { CLOSED_STATUSES } from "./lifecycle";
import { CLOSED_PAGE, refetchSoon, TASK_SELECT, taskKeys, useTaskDeletes, type TaskMessageRow, type TaskRow, type TaskWithPeople } from "./query-core";

type BoardNote = Parameters<typeof toBoardTask>[1][number];
type BoardMessage = NonNullable<Parameters<typeof toBoardTask>[2]>;

/*
 * The reads of the departments' work (D-222, D-224): how each department stands
 * (`departments_overview`), the tasks of one department or of all of them, and the subtask a head
 * made of a director's task. The task lists live under the tasks' root, so every optimistic patch
 * and every delete reaches them as it reaches «Мои дела» and «Задачи»; the overview is not a list
 * of tasks and stays apart.
 */

/** One department's figures as the database counts them: open, in work, waiting for the head, late, late past the company's threshold. */
export type DepartmentOverview = Database["public"]["Functions"]["departments_overview"]["Returns"][number];

export const departmentTaskKeys = {
  overview: () => ["department-overview"] as const,
  /** one department's open or closed tasks */
  department: (departmentId: string, closed: boolean) => [...taskKeys.root, "department", departmentId, closed ? "closed" : "open"] as const,
  /** every department's tasks at once — the director's desk */
  every: () => [...taskKeys.root, "departments"] as const,
  /** the subtasks made of one task when it was passed down */
  subtasks: (parentId: string) => [...taskKeys.root, "subtasks", parentId] as const,
  /** a head's «Отдел» — board rows of the department's work (D-222); the reach is in the key, a move re-reads */
  head: (headId: string, reach: string) => [...taskKeys.root, "head", headId, reach] as const,
  /** every head's «Отдел» list on the phone — what «Делегировать» reads anew for its subtask (D-269) */
  heads: () => [...taskKeys.root, "head"] as const,
  /** a count, not a list of tasks: outside the tasks' root, no optimistic patch is laid on a number */
  decisions: (headId: string, departments: string) => ["head-decisions", headId, departments] as const,
};

/**
 * The departments of the company as the database counts their work (D-224): the director and the
 * secretary get every department, a head their branch, anybody else nothing. Any task event may
 * move a figure, so the company's `tasks` socket the director's board already holds asks for a
 * fresh read; the threshold of «stale» is the company's and the database applies it. The figures
 * hold no task ids, so the delete judge cannot tell a delete of a task they count: every delete
 * reaches them (`everyDelete`), a burst of them one read (`refetchSoon`, D-255).
 */
export function useDepartmentsOverview(enabled = true) {
  const key = departmentTaskKeys.overview();
  return useRealtimeQuery<DepartmentOverview[], TaskRow>({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await createBrowserSupabase().rpc("departments_overview", {});
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    channel: { table: "tasks", everyDelete: true },
    onEvent: (_payload, client) => refetchSoon(client, key),
    enabled,
  });
}

const newestFirst = (a: TaskRow, b: TaskRow) => (a.created_at > b.created_at ? -1 : a.created_at < b.created_at ? 1 : 0);

/** How far up a chain of work passed down the director's lists look for his own task (a deeper one stays shown). */
const CHAIN_DEPTH = 4;

/**
 * A department's list as the director reads it (D-223, D-224): without the subtasks of his own tasks —
 * «Марат · делает Айгуль» is his lane's card already, and the department's figures leave it out too
 * (`departments_overview`). The links up the chain the list does not hold are read, a level a round,
 * in batches short enough for an address and under the server's row cap. A read that fails fails the
 * list — its screen says so and tries again — rather than showing the director's own work as a
 * department's; a link the database does not return (a task gone) leaves its row shown.
 */
async function withoutDirectorWork<T extends TaskRow>(rows: T[]): Promise<T[]> {
  const known = new Map<string, ChainLink>(rows.map((row) => [row.id, row]));
  let wanted = linksWanted(rows, known);
  for (let round = 0; round < CHAIN_DEPTH && wanted.length > 0; round++) {
    const reads = await Promise.all(
      batchesOf(wanted).map((ids) => createBrowserSupabase().from("tasks").select("id, department_id, delegated_from").in("id", ids)),
    );
    const links: (ChainLink & { id: string })[] = [];
    for (const { data, error } of reads) {
      if (error) throw new Error(error.message);
      links.push(...(data ?? []));
    }
    for (const link of links) known.set(link.id, link);
    wanted = linksWanted(links.filter((link) => link.department_id != null), known);
  }
  return rows.filter((row) => !fromDirectorLane(row, (id) => known.get(id)));
}

/** A guard, not a page: no department holds this many open orders. */
const OPEN_CAP = 2000;

/**
 * What a department still has to do (`departments_overview`'s «open»): a refusal waits for the
 * head's decision, so it stays with the open ones; done and recalled are history.
 */
export const DEPARTMENT_CLOSED = ["done", "revoked"] as const satisfies readonly (typeof CLOSED_STATUSES)[number][];

/**
 * One department's tasks: the open ones whole (a refusal included — it waits for the head), or the
 * closed ones — the most recently closed first, one page. The socket is the department's own;
 * deletes come on the shared DELETE channel.
 */
export function useDepartmentTasks(departmentId: string | null | undefined, { closed = false, enabled = true }: { closed?: boolean; enabled?: boolean } = {}) {
  const id = departmentId ?? "";
  const live = enabled && Boolean(departmentId);
  useTaskDeletes(live);
  return useRealtimeQuery<TaskWithPeople[], TaskRow>({
    queryKey: departmentTaskKeys.department(id, closed),
    queryFn: async () => {
      const supabase = createBrowserSupabase();
      const base = supabase.from("tasks").select(TASK_SELECT).eq("department_id", id);
      const { data, error } = closed
        ? await base
            .in("status", [...DEPARTMENT_CLOSED])
            .order("closed_at", { ascending: false, nullsFirst: false })
            .order("created_at", { ascending: false })
            .limit(CLOSED_PAGE)
        : await base
            .not("status", "in", `(${DEPARTMENT_CLOSED.join(",")})`)
            .order("created_at", { ascending: false })
            .limit(OPEN_CAP);
      if (error) throw new Error(error.message);
      return withoutDirectorWork(data ?? []);
    },
    channel: { table: "tasks", filter: live ? `department_id=eq.${id}` : undefined },
    enabled: live,
  });
}

/** How many closed department tasks the desk holds and how many there are — outside the key, as `useSentPages`. */
export const useDepartmentPages = create<{ limit: number; total: number | null }>(() => ({ limit: CLOSED_PAGE, total: null }));

async function fetchEveryDepartment(): Promise<TaskWithPeople[]> {
  const supabase = createBrowserSupabase();
  const { limit } = useDepartmentPages.getState();
  const [open, closed] = await Promise.all([
    supabase
      .from("tasks")
      .select(TASK_SELECT)
      .not("department_id", "is", null)
      .not("status", "in", `(${DEPARTMENT_CLOSED.join(",")})`)
      .order("created_at", { ascending: false })
      .limit(OPEN_CAP),
    supabase
      .from("tasks")
      .select(TASK_SELECT, { count: "exact" })
      .not("department_id", "is", null)
      .in("status", [...DEPARTMENT_CLOSED])
      .order("closed_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(limit),
  ]);
  if (open.error) throw new Error(open.error.message);
  if (closed.error) throw new Error(closed.error.message);
  const rows = await withoutDirectorWork([...(open.data ?? []), ...(closed.data ?? [])]);
  // the director's own work passed down is not the departments' (D-224): the count leaves out what the page dropped
  const kept = new Set(rows.map((row) => row.id));
  const hiddenClosed = (closed.data ?? []).filter((row) => !kept.has(row.id)).length;
  useDepartmentPages.setState({ total: Math.max(0, (closed.count ?? 0) - hiddenClosed) });
  return rows.sort(newestFirst);
}

/**
 * Every department's work as the director's desk reads it (D-224): all of it open — an order of
 * three weeks ago still in work never falls off — and the closed ones a page at a time, the same
 * cut as the director's own «Задачи». RLS keeps it to the company. The socket is the unfiltered one
 * the board holds: a row of a department, or one already on the list, asks for one coalesced read.
 */
export function useEveryDepartmentTask(enabled = true) {
  const key = departmentTaskKeys.every();
  useTaskDeletes(enabled);
  return useRealtimeQuery<TaskWithPeople[], TaskRow>({
    queryKey: key,
    queryFn: fetchEveryDepartment,
    channel: { table: "tasks" },
    onEvent: (payload, client) => {
      if (payload.eventType === "DELETE") return;
      const row = payload.new as Partial<TaskRow> | undefined;
      const known = client.getQueryData<TaskWithPeople[]>(key)?.some((task) => task.id === row?.id);
      if (row?.department_id || known) refetchSoon(client, key);
    },
    enabled,
  });
}

/** «Показать ещё» of the departments' closed tasks: the next page, read under the same key. */
export function useDepartmentClosedPages() {
  const queryClient = useQueryClient();
  const total = useDepartmentPages((state) => state.total);
  const limit = useDepartmentPages((state) => state.limit);
  const more = () => {
    useDepartmentPages.setState({ limit: limit + CLOSED_PAGE });
    return queryClient.refetchQueries({ queryKey: departmentTaskKeys.every(), exact: true });
  };
  return { total, limit, more };
}

/* -------------------------------------------------------------------------- */
/* The head's «Отдел» (D-222)                                                  */
/* -------------------------------------------------------------------------- */

type BoardRead = TaskWithPeople & {
  notes: BoardNote[] | null;
  last: BoardMessage[] | null;
  reads: { last_seq: number }[] | null;
};

const asBoard = (rows: BoardRead[] | null): BoardTask[] =>
  (rows ?? []).map(({ notes, last, reads, ...task }) => toBoardTask(task, notes ?? [], last?.[0] ?? null, reads?.[0]?.last_seq ?? 0));

/**
 * «the departments the head runs, or the head's people» as a PostgREST `or` filter (D-222): a task
 * belongs to its department, so the departments decide what the head runs; the people bring the
 * rest of what they hold — seen, quiet. Ids from the department tree and the roster, never typed.
 */
export function headFilter(reach: { people: readonly string[]; departments: readonly string[] }): string | null {
  const parts = [
    reach.departments.length > 0 ? `department_id.in.(${reach.departments.join(",")})` : null,
    reach.people.length > 0 ? `assignee_id.in.(${reach.people.join(",")})` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(",") : null;
}

const sorted = (ids: ReadonlySet<string>) => [...ids].sort();

/**
 * The work a head sees in «Отдел»: the tasks of the head's departments, and everything given to
 * the people of the branch — the department's tasks the head runs and, quiet, the rest of what the people hold
 * (`departmentLane` splits them). The head's own orders are «Мои дела». As board rows — the open
 * question, the refusal's reason, the last word, the request for time (`BOARD_SELECT`) — so the
 * director's screen shape reads them unchanged. All the open ones, the closed a page at a time.
 */
async function fetchHeadTasks(headId: string, reach: { people: string[]; departments: string[] }): Promise<BoardTask[]> {
  const filter = headFilter(reach);
  if (!filter) return [];
  const supabase = createBrowserSupabase();
  const read = (closed: boolean) => {
    const base = supabase.from("tasks").select(BOARD_SELECT).or(filter).neq("assignee_id", headId);
    const cut = closed
      ? base.in("status", [...DEPARTMENT_CLOSED]).order("closed_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(CLOSED_PAGE)
      : base.not("status", "in", `(${DEPARTMENT_CLOSED.join(",")})`).order("created_at", { ascending: false }).limit(OPEN_CAP);
    return cut
      .or(BOARD_NOTES, { referencedTable: "notes" })
      .order("created_at", { referencedTable: "notes", ascending: false })
      .in("last.type", [...CHAT_TYPES])
      .order("seq", { referencedTable: "last", ascending: false })
      .limit(1, { referencedTable: "last" });
  };
  const [open, closed] = await Promise.all([read(false), read(true)]);
  if (open.error) throw new Error(open.error.message);
  if (closed.error) throw new Error(closed.error.message);
  return [...asBoard(open.data as BoardRead[] | null), ...asBoard(closed.data as BoardRead[] | null)].sort(newestFirst);
}

/**
 * The head's «Отдел», live (D-222). A filter cannot say «given by me or to my people», so the socket
 * is the unfiltered `tasks` one — RLS hands a head only their own and their branch's rows — and a
 * relevant row asks for one coalesced read; a new word in a thread of the list does too (its open
 * question, a refusal). `reach` — the head's departments and people (`useMyBranch`).
 */
export function useHeadTasks(headId: string | undefined, reach: Reach, enabled = true) {
  const id = headId ?? "";
  const lists = useMemo(() => ({ people: sorted(reach.people), departments: sorted(reach.departments) }), [reach]);
  const key = departmentTaskKeys.head(id, `${lists.departments.join(",")}|${lists.people.join(",")}`);
  const live = enabled && Boolean(headId);
  const queryClient = useQueryClient();
  useTaskDeletes(live);
  const query = useRealtimeQuery<BoardTask[], TaskRow>({
    queryKey: key,
    queryFn: () => fetchHeadTasks(id, lists),
    channel: { table: "tasks" },
    onEvent: (payload, client) => {
      if (payload.eventType === "DELETE") return;
      const row = payload.new as Partial<TaskRow> | undefined;
      const known = client.getQueryData<BoardTask[]>(key)?.some((task) => task.id === row?.id);
      const ours =
        row &&
        row.assignee_id !== id &&
        ((row.department_id != null && reach.departments.has(row.department_id)) || (row.assignee_id !== undefined && reach.people.has(row.assignee_id)));
      if (ours || known) refetchSoon(client, key);
    },
    enabled: live,
  });
  useRealtimeListener<TaskMessageRow>(
    { table: "task_messages" },
    (payload) => {
      if (payload.eventType === "DELETE") return;
      const taskId = (payload.new as Partial<TaskMessageRow> | undefined)?.task_id;
      if (taskId && queryClient.getQueryData<BoardTask[]>(key)?.some((task) => task.id === taskId)) refetchSoon(queryClient, key);
    },
    () => {},
    "head-messages",
    live,
  );
  return query;
}

/**
 * The structure the nearest-head rule reads (`isNearestHead`, D-224): the company's departments, live,
 * and the people — whose head has left. The same cached reads `useMyBranch` makes, so a screen that
 * knows the head's reach has it at no cost. Undefined until the departments are read.
 */
export function useHeadTree(enabled = true): HeadTree | undefined {
  const departments = useDepartments(enabled);
  const people = usePeople(enabled);
  return useMemo(() => (departments.data ? { departments: departments.data, people: people.data ?? [] } : undefined), [departments.data, people.data]);
}

/**
 * The head's work waiting, as one number (D-224): the department's tasks handed in, refused, or in
 * work with a question or a request for time, where the head is the nearest head — the second half of
 * the head's «Дела» number, beside their own moves (`/api/push/badge` counts the same rows by the same
 * rule, `readHeadAsks` + `headAskCount`). The rows are read; the rule runs on the live structure, so a
 * new head of a group moves the number at once. A word in a thread of those rows (a question) re-reads.
 */
export function useHeadDecisionCount(headId: string | undefined, reach: Reach, enabled = true) {
  const id = headId ?? "";
  const departments = useMemo(() => sorted(reach.departments), [reach]);
  const key = departmentTaskKeys.decisions(id, departments.join(","));
  const live = enabled && Boolean(headId) && departments.length > 0;
  const queryClient = useQueryClient();
  const tree = useHeadTree(live);
  // a delete comes on the shared DELETE channel the company socket below joins — only one this
  // phone holds, folded (D-255): no separate listener re-reads on every delete of the base
  const query = useRealtimeQuery<HeadAsk[], TaskRow>({
    queryKey: key,
    queryFn: () => readHeadAsks(createBrowserSupabase(), id, departments),
    channel: { table: "tasks" },
    onEvent: (_payload, client) => refetchSoon(client, key),
    enabled: live,
  });
  useRealtimeListener<TaskMessageRow>(
    { table: "task_messages" },
    (payload) => {
      if (payload.eventType === "DELETE") return;
      const taskId = (payload.new as Partial<TaskMessageRow> | undefined)?.task_id;
      if (taskId && queryClient.getQueryData<HeadAsk[]>(key)?.some((task) => task.id === taskId)) refetchSoon(queryClient, key);
    },
    () => {},
    "head-asks",
    live,
  );
  const count = useMemo(() => (query.data ? headAskCount(query.data, id, departments, tree) : undefined), [query.data, id, departments, tree]);
  return { ...query, data: count };
}

/**
 * The departments behind the holder's words (D-222): «у руководителя» or «у директора» follows the
 * tree — the nearest head up who is not the holder, the director when nobody heads the whole way up
 * (`runnerOf`, lib/tasks/issued.ts). A screen that shows a department's task turns it on; the list is
 * the live `useDepartments`, and every word of every card follows it. Returns the words' key — a memo
 * that draws them takes it as a dependency.
 */
export function useBossWords(enabled: boolean): string {
  const departments = useDepartments(enabled);
  const data = departments.data;
  useEffect(() => {
    if (enabled && data) setCompanyDepartments(data);
  }, [enabled, data]);
  return useDepartmentsKey();
}

/** How many subtasks of one order are read — the newest; the live one is always among them. */
const SUBTASKS_READ = 20;

/**
 * The subtasks made of a task passed down (D-223), the newest first: who does the work while the
 * task stays on the head. `delegatesByParent` (lib/tasks/department.ts) picks the live one. A row of
 * the socket is patched in from its payload (`applySubtaskChange`): a new subtask stands on the task's
 * screen at once, with the names the phone knows; a name it does not know yet is read after.
 */
export function useSubtasks(parentId: string | null | undefined, enabled = true) {
  const id = parentId ?? "";
  const live = enabled && Boolean(parentId);
  useTaskDeletes(live);
  const queryKey = departmentTaskKeys.subtasks(id);
  return useRealtimeQuery<TaskWithPeople[], TaskRow>({
    queryKey,
    queryFn: async () => {
      const { data, error } = await createBrowserSupabase()
        .from("tasks")
        .select(TASK_SELECT)
        .eq("delegated_from", id)
        .order("created_at", { ascending: false })
        .limit(SUBTASKS_READ);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    channel: { table: "tasks", filter: live ? `delegated_from=eq.${id}` : undefined },
    onEvent: (payload, client) => {
      // a filtered socket hears no DELETE (`useTaskDeletes` takes them); any other change of the kind is read
      if (payload.eventType !== "INSERT" && payload.eventType !== "UPDATE") return refetchSoon(client, queryKey);
      const row = payload.new as TaskRow;
      const cached = client.getQueryData<TaskWithPeople[]>(queryKey);
      if (!cached) return;
      const next = applySubtaskChange(cached, row, namesOf(client), SUBTASKS_READ);
      if (next === "refetch") return refetchSoon(client, queryKey);
      if (!next) return;
      client.setQueryData(queryKey, next);
      // a row born of its payload is read once — the names not known here, and a row already deleted goes
      if (!cached.some((task) => task.id === row.id) || wantsNames(next, row.id)) refetchSoon(client, queryKey);
    },
    enabled: live,
  });
}
