"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/tasks.css";
import "@/app/desk/popup.css";
import "@/app/desk/transitions.css";
import "@/app/desk/today.css";
import "@/app/desk/today-band.css";
import "@/app/desk/today-line.css";
import "@/app/desk/today-work.css";
import "@/app/desk/today-figures.css";
import "@/app/desk/today-pult.css";
import "@/app/desk/today-ether.css";
import "@/app/desk/today-feed.css";
import "@/app/desk/today-people.css";

import { DeskShell } from "@/components/desk/DeskShell";
import { HeadTodayView } from "@/components/desk/today/HeadToday";
import { aqtobeDay } from "@/lib/ai/time";
import { calendarKeys } from "@/lib/calendar/queries";
import { dailyReportKeys } from "@/lib/daily-report/queries";
import { todayYmd } from "@/lib/datetime/calendar";
import { headTodayKeys } from "@/lib/desk/head-today-queries";
import { DESK_THEME_KEY } from "@/lib/desk/theme";
import { etherKeys } from "@/lib/ether/queries";
import { teamWorkKey } from "@/lib/people/loads";
import { departmentKeys } from "@/lib/people/org-queries";
import { peopleKeys } from "@/lib/people/queries";
import { rosterKey } from "@/lib/people/roster";
import { taskKeys } from "@/lib/tasks/queries";
import { useHydrated } from "@/lib/useHydrated";

import { CASES, companyOf, dayOf, type HeadCase } from "./fixtures";

/**
 * A head's «Сегодня» (D-245) in the desk's own frame — his navigation, his search — on a made-up
 * company: the reads the screen makes are answered from the query cache up front, nothing is read
 * from the database or written to it (a press goes to the server and fails quietly). A case is a
 * page of its own (`?case=`), so every screenshot starts from a clean cache.
 */
export function HeadTodaySandbox(props: { which: HeadCase; theme: "dark" | "light"; points: boolean; missing: boolean }) {
  // the fixtures are said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox {...props} /> : null;
}

function Sandbox({ which, theme, points, missing }: { which: HeadCase; theme: "dark" | "light"; points: boolean; missing: boolean }) {
  const queryClient = useQueryClient();
  const [data] = useState(() => {
    const company = companyOf(which);
    const now = new Date();
    const day = dayOf(company, { points }, now.getTime());
    try {
      localStorage.setItem(DESK_THEME_KEY, theme);
    } catch {
      // a private window: the desk's own default
    }
    queryClient.setQueryData(taskKeys.me(), company.me);
    queryClient.setQueryData(peopleKeys.all, company.people);
    queryClient.setQueryData(rosterKey, company.people.map(({ id, full_name, position, avatar_url, role, aliases }) => ({ id, full_name, position, avatar_url, role, aliases })));
    queryClient.setQueryData(departmentKeys.all, company.departments);
    queryClient.setQueryData(taskKeys.mine(company.me.userId), day.own);
    // a task opened in the panel reads itself and its thread
    for (const task of [...day.rows, ...day.own]) {
      queryClient.setQueryData(taskKeys.detail(task.id), task);
      queryClient.setQueryData(taskKeys.thread(task.id), []);
    }
    queryClient.setQueryData(teamWorkKey, { rows: day.work });
    queryClient.setQueryData(dailyReportKeys.teamDay(todayYmd(now)), day.teamDay);
    queryClient.setQueryData(calendarKeys.list(), day.events);
    queryClient.setQueryData(etherKeys.feed, day.announcements);
    if (!missing) {
      if (points) queryClient.setQueryData(headTodayKeys.rating, day.rating);
      queryClient.setQueryData(headTodayKeys.reach, day.unreachable);
      queryClient.setQueryData(headTodayKeys.day(aqtobeDay(now)), day.day);
    }
    return { company, day };
  });
  const { company, day } = data;

  return (
    <DeskShell me={company.me} role="manager" brand={{ name: "Демо-компания", logoUrl: null, pointsEnabled: points }} preview>
      <div className="flex flex-wrap gap-2 px-6 pt-3 text-[12px]" data-testid="sandbox-cases">
        {CASES.map((c) => (
          <a
            key={c.key}
            href={`?case=${c.key}&theme=${theme}${points ? "" : "&points=0"}${missing ? "&missing=1" : ""}`}
            className="rounded-[6px] px-2 py-1"
            style={{ background: which === c.key ? "var(--accent)" : "var(--surface-2)", color: which === c.key ? "var(--bg)" : "var(--text)" }}
          >
            {c.label}
          </a>
        ))}
      </div>
      <HeadTodayView
        me={company.me}
        own={day.own}
        rows={company.department ? day.rows : []}
        rowsLoad={{ kind: "ready" }}
        onRetry={() => undefined}
        department={company.department}
        branch={company.branch}
        reach={company.reach}
      />
    </DeskShell>
  );
}
