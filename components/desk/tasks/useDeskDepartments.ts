"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { fetchSettings, settingsKey } from "@/lib/settings-query";
import { overdueDaysOf, staleLine } from "@/lib/tasks/department-lines";
import { useDepartments } from "@/lib/people/org-queries";
import { usePeople, type Person } from "@/lib/people/queries";
import type { Department } from "@/lib/people/org";
import type { BoardTask } from "@/lib/pulse/board";
import { awaitsDirector, type PlaceOf } from "@/lib/tasks/department";
import { useDepartmentsOverview, type DepartmentOverview } from "@/lib/tasks/department-queries";
import { useOwnBoard, type Me } from "@/lib/tasks/queries";

const NO_DEPARTMENTS: Department[] = [];

export type DeskDepartments = {
  /** the company's departments; empty — the company has none, or they did not load: the desk is as it was */
  list: readonly Department[];
  has: boolean;
  /** the list — and with departments, the roster — has answered (or will not: an error, no network): a screen may be drawn whole, with or without its lanes */
  settled: boolean;
  byId: ReadonlyMap<string, Department>;
  /** how each department stands (`departments_overview`), by its id */
  figures: ReadonlyMap<string, DepartmentOverview>;
  overview: readonly DepartmentOverview[] | undefined;
  headOf: (department: Department | null | undefined) => Person | null;
  /** Where a person works now (D-241): the department's id, null — none, undefined — not known (the roster not read). */
  placeOf: PlaceOf;
  /** «В отделах: 2 просрочены больше 2 дней», or null (CONTRACT §0.5) */
  stale: string | null;
};

/**
 * The departments as the director's desk reads them (D-221, D-224): the list, each one's figures
 * and head, and the one line that may reach him unasked. A company without departments — or a
 * database that does not know them yet — gets an empty list and no line: every screen stays as it was.
 */
export function useDeskDepartments(enabled = true): DeskDepartments {
  const departments = useDepartments(enabled);
  const list = departments.data ?? NO_DEPARTMENTS;
  const has = list.length > 0;
  const overview = useDepartmentsOverview(enabled && has);
  const people = usePeople(enabled && has);
  // the settings' own cache, read only where the lanes are (the director's): `/api/settings` answers a head 403
  const settings = useQuery({ queryKey: settingsKey, queryFn: fetchSettings, enabled: enabled && has });
  const days = overdueDaysOf(settings.data);
  const answered = (query: { data: unknown; isError: boolean; fetchStatus: string }) => query.data !== undefined || query.isError || query.fetchStatus === "paused";
  // with departments, the roster too: where each person works puts the director's own tasks in their departments (D-241)
  const settled = !enabled || (answered(departments) && (!has || answered(people)));
  return useMemo(() => {
    const byId = new Map(list.map((department) => [department.id, department]));
    const figures = new Map((overview.data ?? []).map((row) => [row.department_id, row]));
    const personById = new Map((people.data ?? []).map((person) => [person.id, person]));
    return {
      list,
      has,
      settled,
      byId,
      figures,
      overview: overview.data,
      headOf: (department) => (department?.head_id ? (personById.get(department.head_id) ?? null) : null),
      placeOf: (id) => personById.get(id)?.department_id,
      stale: has ? staleLine(overview.data, days) : null,
    };
  }, [list, has, settled, overview.data, people.data, days]);
}

const NO_ROWS: BoardTask[] = [];

/**
 * The board as the director hears it at the desk (CONTRACT §4, D-224): his own lane (`useOwnBoard`)
 * and the one kind of a department's task that waits for him — handed in or refused in a branch
 * with no head all the way up (`awaitsDirector`). `vacant` — the ids of those, for the screens that
 * put them among his own. Kept by identity while nothing under it changes.
 */
export function useDeskOwnBoard(me: Me | undefined, enabled = true) {
  const owned = useOwnBoard(me, enabled);
  const director = enabled && me?.role === "director";
  const departments = useDepartments(director);
  const people = usePeople(director && Boolean(departments.data?.length));
  const { all, own } = owned;
  const vacant = useMemo(() => {
    const list = departments.data ?? NO_DEPARTMENTS;
    if (!all || list.length === 0) return NO_ROWS;
    const rows = all.filter((task) => awaitsDirector(task, list, people.data ?? []));
    return rows.length > 0 ? rows : NO_ROWS;
  }, [all, departments.data, people.data]);
  const hears = useMemo(() => {
    if (!own || vacant.length === 0) return own;
    const known = new Set(own.map((task) => task.id));
    const more = vacant.filter((task) => !known.has(task.id));
    return more.length > 0 ? [...own, ...more] : own;
  }, [own, vacant]);
  const vacantIds = useMemo(() => new Set(vacant.map((task) => task.id)), [vacant]);
  return { ...owned, own: hears, vacant, vacantIds };
}
