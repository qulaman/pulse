"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import type { Department } from "@/lib/people/org";
import { useDepartments } from "@/lib/people/org-queries";
import { usePeople } from "@/lib/people/queries";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { departmentLines, overdueDaysOf, staleLine, type DepartmentLine } from "@/lib/tasks/department-lines";
import { useDepartmentsOverview, useDepartmentTasks } from "@/lib/tasks/department-queries";
import type { TaskWithPeople } from "@/lib/tasks/queries";

/** What «Задачи» of the director's phone shows of the departments (D-224); the sandbox builds the same from fixtures. */
export type DirectorDepartments = {
  /** the rows, late-past-the-threshold first; empty — the company has no departments: no block at all */
  lines: readonly DepartmentLine[];
  /** «В отделах: 2 просрочены больше 2 дней» for the foot of «Ждут вас», or null */
  stale: string | null;
  /** the department unfolded in place, and its open tasks — undefined while they come */
  openId: string | null;
  onOpen: (id: string | null) => void;
  tasks: readonly TaskWithPeople[] | undefined;
  /** «Закрытые» of the unfolded department: asked for by a tap, the latest page */
  closedShown: boolean;
  onShowClosed: () => void;
  closed: readonly TaskWithPeople[] | undefined;
  /** no network and nothing kept on the phone for what was unfolded: say so instead of a placeholder for ever (D-127) */
  offline?: boolean;
};

const NO_DEPARTMENTS: Department[] = [];

/**
 * The company's threshold of «late in a department» (`settings.departments.overdue_days`, D-224): the
 * company row is readable by its members, as `points_enabled` is — read only when the company has
 * departments at all.
 */
function useOverdueDays(enabled: boolean) {
  return useQuery({
    queryKey: ["company", "departments"],
    staleTime: 5 * 60_000,
    enabled,
    queryFn: async (): Promise<number> => {
      const { data } = await createBrowserSupabase().from("companies").select("settings").limit(1).maybeSingle();
      return overdueDaysOf(data?.settings);
    },
  });
}

/**
 * The departments of «Задачи» on the director's phone (D-224): their rows, the one line that may
 * reach «Ждут вас», and the one department unfolded with its tasks. A company without departments —
 * or a database that does not know them yet — gets no rows and no line, and asks for nothing more.
 */
export function useDirectorDepartments(enabled = true): DirectorDepartments {
  const departments = useDepartments(enabled);
  const list = departments.data ?? NO_DEPARTMENTS;
  const has = enabled && list.length > 0;
  const overview = useDepartmentsOverview(has);
  const people = usePeople(has);
  const days = useOverdueDays(has);
  const [openId, setOpenId] = useState<string | null>(null);
  const [closedShown, setClosedShown] = useState(false);
  const open = useDepartmentTasks(openId, { enabled: has });
  const closed = useDepartmentTasks(openId, { closed: true, enabled: has && closedShown });

  const lines = useMemo(() => (has ? departmentLines(list, overview.data, people.data ?? []) : []), [has, list, overview.data, people.data]);
  return {
    lines,
    // the threshold not read yet is the default — the line does not wait for it
    stale: has ? staleLine(overview.data, days.data ?? overdueDaysOf(undefined)) : null,
    openId,
    onOpen: (id) => {
      setOpenId(id);
      setClosedShown(false);
    },
    tasks: openId ? open.data : undefined,
    closedShown,
    onShowClosed: () => setClosedShown(true),
    closed: openId && closedShown ? closed.data : undefined,
    // a department unfolded without a network: the phone's copy (lib/offline/persist.ts) has it only if it was read before
    offline: (open.fetchStatus === "paused" && !open.data) || (closedShown && closed.fetchStatus === "paused" && !closed.data),
  };
}
