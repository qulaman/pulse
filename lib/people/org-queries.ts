"use client";

import { useMemo } from "react";

import { useRealtimeInvalidate, useRealtimeQuery } from "@/lib/realtime/useRealtimeQuery";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Reach } from "@/lib/tasks/department";
import { branchOf, departmentBranch, headedBy, type Department } from "./org";
import { peopleKeys, usePeople } from "./queries";
import { rosterKey } from "./roster";

export const departmentKeys = {
  all: ["departments"] as const,
};

/** Every department of the company, by name — RLS narrows it to the caller's company. */
export const departmentsQuery = {
  queryKey: departmentKeys.all,
  queryFn: async (): Promise<Department[]> => {
    const supabase = createBrowserSupabase();
    const { data, error } = await supabase.from("departments").select("*").order("name");
    if (error) throw new Error(error.message);
    return data ?? [];
  },
};

/**
 * The company's departments, live (D-221): a new head or a moved department reaches every open
 * screen, because who answers to whom is computed from this list (lib/people/org.ts).
 */
export function useDepartments(enabled = true) {
  return useRealtimeQuery<Department[], Department>({
    ...departmentsQuery,
    channel: { table: "departments" },
    enabled,
  });
}

const NOBODY: ReadonlySet<string> = new Set();
const NO_REACH: Reach = { people: NOBODY, departments: NOBODY };

/**
 * What a head reaches (D-222): the department they head, the people under them — their whole
 * branch, whom they may give work to — and `reach`, the people and the departments of the branch
 * together: a head runs the tasks of those departments (`runsTask`). Empty for everybody who heads
 * nothing, the director included: the director's reach is the company.
 */
export function useMyBranch(
  userId: string | undefined,
  enabled = true,
): { department: Department | null; branch: ReadonlySet<string>; reach: Reach; isLoading: boolean } {
  const people = usePeople(enabled);
  const departments = useDepartments(enabled);
  // who is in the branch is read from the people's own rows: a person the director has just put
  // into the department (or made) must reach the head's open screen, as a new head does through
  // `useDepartments` — else «Передать…» and the head's reach wait for the next reload
  useRealtimeInvalidate({ table: "profiles" }, peopleKeys.all, enabled && Boolean(userId));
  // …and the pickers' roster with them: it is kept for five minutes, and the head picks from it
  useRealtimeInvalidate({ table: "profiles" }, rosterKey, enabled && Boolean(userId));
  return useMemo(() => {
    const isLoading = people.isLoading || departments.isLoading;
    if (!userId || !people.data || !departments.data) return { department: null, branch: NOBODY, reach: NO_REACH, isLoading };
    const department = headedBy(userId, departments.data);
    if (!department) return { department: null, branch: NOBODY, reach: NO_REACH, isLoading };
    const branch = branchOf(userId, people.data, departments.data);
    return { department, branch, reach: { people: branch, departments: departmentBranch(department.id, departments.data) }, isLoading };
  }, [userId, people.data, people.isLoading, departments.data, departments.isLoading]);
}
