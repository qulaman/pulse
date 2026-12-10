"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/tasks.css";
import "@/app/desk/popup.css";
import "@/app/desk/transitions.css";

import { DeskShell } from "@/components/desk/DeskShell";
import { HeadTasksView } from "@/components/desk/tasks/HeadTasks";
import { DESK_THEME_KEY } from "@/lib/desk/theme";
import { departmentKeys } from "@/lib/people/org-queries";
import { peopleKeys } from "@/lib/people/queries";
import { rosterKey } from "@/lib/people/roster";
import { departmentTaskKeys } from "@/lib/tasks/department-queries";
import { taskKeys } from "@/lib/tasks/queries";
import { useHydrated } from "@/lib/useHydrated";

import { BRANCH, DEPARTMENT, DEPARTMENTS, fixtures, MARAT, PEOPLE, REACH, SAULE } from "./fixtures";

/**
 * A head of a department at a computer (D-229), dev only: the desk's own frame — the head's
 * navigation, his search line, «Задачи» with «Мои дела · Отдел» and «Новая задача» — on fixtures
 * (Марат heads «Продажи» with «Опт» under it). `?role=secretary` — the secretary's frame, to see that
 * hers did not move. The reads the page makes are the desk's own; a smoke answers them from the same
 * fixtures (nothing is written: the actions go nowhere without a smoke's answers).
 */
export function DeskHeadSandbox({ role, theme }: { role: "manager" | "secretary"; theme: "dark" | "light" }) {
  // the fixtures are said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox role={role} theme={theme} /> : null;
}

function Sandbox({ role, theme }: { role: "manager" | "secretary"; theme: "dark" | "light" }) {
  const queryClient = useQueryClient();
  const [data] = useState(() => {
    const made = fixtures();
    try {
      localStorage.setItem(DESK_THEME_KEY, theme);
    } catch {
      // a private window: the desk's own default
    }
    const me = role === "secretary" ? SAULE : MARAT;
    queryClient.setQueryData(taskKeys.me(), me);
    queryClient.setQueryData(peopleKeys.all, PEOPLE);
    queryClient.setQueryData(rosterKey, PEOPLE.map(({ id, full_name, position, avatar_url, role: personRole, aliases }) => ({ id, full_name, position, avatar_url, role: personRole, aliases })));
    queryClient.setQueryData(departmentKeys.all, DEPARTMENTS);
    queryClient.setQueryData(taskKeys.mine(MARAT.userId), made.own);
    for (const task of made.all) queryClient.setQueryData(taskKeys.detail(task.id), task);
    for (const [taskId, list] of Object.entries(made.messages)) queryClient.setQueryData(taskKeys.thread(taskId), list);
    for (const [taskId, list] of Object.entries(made.subtasks)) queryClient.setQueryData(departmentTaskKeys.subtasks(taskId), list);
    return made;
  });
  const me = role === "secretary" ? SAULE : MARAT;

  return (
    <DeskShell me={me} role={role} brand={{ name: "Демо-компания", logoUrl: null, pointsEnabled: false }} preview>
      {role === "manager" ? (
        <HeadTasksView me={MARAT} own={data.own} rows={data.rows} rowsFailed={false} onRowsRetry={() => undefined} department={DEPARTMENT} branch={BRANCH} reach={REACH} />
      ) : (
        <div className="px-6 pt-6 text-[14px] text-muted">Рабочая область секретаря — без изменений</div>
      )}
    </DeskShell>
  );
}
