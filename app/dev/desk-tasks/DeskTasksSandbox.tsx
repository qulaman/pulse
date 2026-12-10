"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/tasks.css";
import "@/app/desk/popup.css";
import "@/app/desk/transitions.css";

import { useDeskParams } from "@/components/desk/DeskAddress";
import { DeskShell } from "@/components/desk/DeskShell";
import { HeadTasksView } from "@/components/desk/tasks/HeadTasks";
import { TasksView } from "@/components/desk/tasks/TasksScreen";
import { useDeskDepartments } from "@/components/desk/tasks/useDeskDepartments";
import { parseWhose } from "@/lib/desk/departments";
import { DESK_THEME_KEY } from "@/lib/desk/theme";
import { parseCompanySettings } from "@/lib/settings";
import { settingsKey, settingsRowKey } from "@/lib/settings-query";
import { departmentKeys } from "@/lib/people/org-queries";
import { peopleKeys } from "@/lib/people/queries";
import { reactionKeys } from "@/lib/points/game";
import { rosterKey } from "@/lib/people/roster";
import { departmentTaskKeys } from "@/lib/tasks/department-queries";
import { taskKeys } from "@/lib/tasks/queries";
import { useHydrated } from "@/lib/useHydrated";

import { DEPARTMENTS, DIRECTOR, ERBOL, fixtures, KAZ, PEOPLE, REACH } from "./fixtures";

type Props = { as: "director" | "head"; onlyDirector: boolean; theme: "dark" | "light" };

/**
 * «Задачи» of the desk on one company (D-241, D-242), dev only: the director's screen with «Мои · Отделы
 * · Все» and «По отделу» (`?as=director`), or Ербол's «Мои дела · Отдел» (`?as=head`) — the director's
 * tasks to Бекзат quiet in «От директора», Бекзат asking for a date past the director's. The screens'
 * own reads go nowhere: a smoke blocks them and the fixtures stay.
 */
export function DeskTasksSandbox(props: Props) {
  // the fixtures are said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox {...props} /> : null;
}

function Sandbox({ as, onlyDirector, theme }: Props) {
  const queryClient = useQueryClient();
  const [data] = useState(() => {
    const made = fixtures({ onlyDirector });
    try {
      localStorage.setItem(DESK_THEME_KEY, theme);
    } catch {
      // a private window: the desk's own default
    }
    const me = as === "head" ? ERBOL : DIRECTOR;
    queryClient.setQueryData(taskKeys.me(), me);
    queryClient.setQueryData(peopleKeys.all, PEOPLE);
    queryClient.setQueryData(rosterKey, PEOPLE.map(({ id, full_name, position, avatar_url, role, aliases }) => ({ id, full_name, position, avatar_url, role, aliases })));
    queryClient.setQueryData(departmentKeys.all, DEPARTMENTS);
    queryClient.setQueryData(departmentTaskKeys.overview(), made.overview);
    queryClient.setQueryData(taskKeys.mine(ERBOL.userId), made.head.own);
    for (const task of made.all) queryClient.setQueryData(taskKeys.detail(task.id), task);
    for (const [taskId, list] of Object.entries(made.messages)) queryClient.setQueryData(taskKeys.thread(taskId), list);
    for (const [taskId, list] of Object.entries(made.subtasks)) queryClient.setQueryData(departmentTaskKeys.subtasks(taskId), list);
    // the director's reactions as the reader sees them, and the points game on (D-237, D-245)
    if (as === "head") queryClient.setQueryData(reactionKeys.all, made.reactions);
    // the director reads the settings through the route, a head the company's row (`settingsSourceOf`)
    queryClient.setQueryData(as === "head" ? settingsRowKey : settingsKey, parseCompanySettings({ points_enabled: true }));
    return made;
  });

  return (
    <DeskShell me={as === "head" ? ERBOL : DIRECTOR} role={as === "head" ? "manager" : "director"} brand={{ name: "Демо-компания", logoUrl: null, pointsEnabled: false }} preview>
      {as === "head" ? (
        <HeadTasksView me={ERBOL} own={data.head.own} rows={data.head.rows} rowsFailed={false} onRowsRetry={() => undefined} department={KAZ} branch={REACH.people} reach={REACH} />
      ) : (
        <DirectorTasks data={data} />
      )}
    </DeskShell>
  );
}

const READY = { kind: "ready" } as const;
const NO_IDS: ReadonlySet<string> = new Set();

function DirectorTasks({ data }: { data: ReturnType<typeof fixtures> }) {
  const params = useDeskParams();
  const departments = useDeskDepartments(true);
  const whose = parseWhose(params.get("whose"), departments.has);
  if (!departments.settled) return null;
  return (
    <TasksView
      me={DIRECTOR}
      all={data.mine}
      board={data.board}
      own={data.board.filter((row) => row.author_id === DIRECTOR.userId && row.department_id === null)}
      vacant={[]}
      vacantIds={NO_IDS}
      load={READY}
      boardLoad={READY}
      busy={false}
      onRetry={() => undefined}
      departments={departments}
      whose={whose}
      theirs={whose === "mine" ? [] : data.theirs}
      theirsLoad={READY}
      onTheirsRetry={() => undefined}
      theirsBusy={false}
    />
  );
}
