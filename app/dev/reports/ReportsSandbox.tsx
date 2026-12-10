"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import "@/app/desk/graphite.css";
import "@/app/desk/reports.css";
import "@/app/desk/reports-day.css";
import "@/app/desk/reports-tabel.css";
import "@/app/desk/reports-diary.css";
import "@/app/desk/reports-feed.css";
import "@/app/desk/popup.css";
import "@/app/desk/transitions.css";

import ReportPage from "@/app/report/page";
import { TeamReportsScreen } from "@/components/daily-report/TeamReportsScreen";
import { DeskShell } from "@/components/desk/DeskShell";
import { ReportsDesk } from "@/components/desk/reports/ReportsDesk";
import { RoleScope } from "@/components/RoleScope";
import { TabBar } from "@/components/TabBar";
import { monthRange } from "@/lib/daily-report/diary";
import { periodOf } from "@/lib/daily-report/format";
import { dailyReportKeys } from "@/lib/daily-report/queries";
import { reviewKeys } from "@/lib/daily-report/review";
import { addDays, todayYmd } from "@/lib/datetime/calendar";
import { currentPeriod, periodRange } from "@/lib/desk/reports-address";
import { DESK_THEME_KEY } from "@/lib/desk/theme";
import { departmentKeys } from "@/lib/people/org-queries";
import { peopleKeys } from "@/lib/people/queries";
import { rosterKey } from "@/lib/people/roster";
import { parseCompanySettings } from "@/lib/settings";
import { settingsKey, settingsRowKey } from "@/lib/settings-query";
import { taskKeys } from "@/lib/tasks/queries";
import { useHydrated } from "@/lib/useHydrated";

import { companyPeople, DEPARTMENTS, feedPage, ME, myHistory, periodMarks, personReports, teamDay, teamPeriod, type Case } from "./fixtures";

export type SandboxProps = Case & { view: "desk" | "phone" | "entry"; refused: boolean };

/**
 * The team's daily reports as the director and as a head read them (Q6b), dev only: the desk's
 * «Отчёты» and the phone's `/reports` over seeded caches — the director the company, the head his
 * branch of `n` people (`n=0` — a department with nobody yet; `long` — long names first). `refused`
 * seeds nothing: a smoke answers the reads with the database's `forbidden` (a head who leads no
 * department). Nothing is written; a smoke keeps the reads from replacing the seeds.
 */
export function ReportsSandbox(props: SandboxProps) {
  // the days are said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox {...props} /> : null;
}

function Sandbox({ as, n, long, view, refused }: SandboxProps) {
  const queryClient = useQueryClient();
  const me = ME[as];
  useState(() => {
    try {
      localStorage.setItem(DESK_THEME_KEY, "dark");
    } catch {
      // a private window: the desk's own default
    }
    const today = todayYmd();
    const { people, branch } = companyPeople({ as, n, long });
    // the director reads the company's team (Марат with it), a head his branch only
    const readers = as === "director" ? people.filter((person) => person.role !== "director") : branch;
    queryClient.setQueryData(taskKeys.me(), me);
    queryClient.setQueryData(peopleKeys.all, people);
    queryClient.setQueryData(
      rosterKey,
      people.map(({ id, full_name, position, avatar_url, role, aliases }) => ({ id, full_name, position, avatar_url, role, aliases })),
    );
    queryClient.setQueryData(departmentKeys.all, DEPARTMENTS);
    const rules = { enabled: true, ask_from: "09:00", started_on: "2026-10-01", checked_on: addDays(today, -1) };
    const settings = parseCompanySettings({ daily_report: rules });
    // the director reads the settings through the route, a head the company's row (`settingsSourceOf`)
    queryClient.setQueryData(as === "director" ? settingsKey : settingsRowKey, settings);
    // the head's own day for `/report`: not handed in yet, the evening's form
    queryClient.setQueryData(dailyReportKeys.myDay(), {
      date: today,
      today: true,
      workday: true,
      holiday: false,
      enabled: true,
      report: null,
      tasks: [],
      suggest: { arrived_at: "09:00", left_at: "18:00" },
      points: { enabled: true, reward: 1, penalty: 10 },
    });
    // the reader's own past days (D-270: a word for the day, the work in hand, a report from before it)
    const self = people.find((person) => person.id === me.userId);
    queryClient.setQueryData(dailyReportKeys.historyPages(), { pages: [self ? myHistory(self, today) : []], pageParams: [null] });
    if (refused) return null;
    queryClient.setQueryData(reviewKeys.feed({ who: null, q: "", unchecked: false }), { pages: [feedPage(readers, today)], pageParams: [null] });
    queryClient.setQueryData(dailyReportKeys.teamDay(today), teamDay(readers, today));
    if (as === "director") queryClient.setQueryData(reviewKeys.unchecked, 3);
    // the desk's «Табель» month and the phone's «Период» week
    const month = periodRange(currentPeriod("month", today));
    queryClient.setQueryData(dailyReportKeys.teamPeriod(month.from, month.to), teamPeriod(readers, month.from, month.to, today));
    queryClient.setQueryData([...dailyReportKeys.team, "marks", month.from, month.to], periodMarks(readers, month.from, month.to, today));
    const week = periodOf("week", today);
    queryClient.setQueryData(dailyReportKeys.teamPeriod(week.from, week.to), teamPeriod(readers, week.from, week.to, today));
    // «Дневник» of each reader, this month
    const diary = monthRange(today);
    readers.forEach((person, index) => {
      queryClient.setQueryData(["daily-report", "team", "person", person.id, diary.from, diary.to], personReports(person, index, diary.from, diary.to, today, as === "head"));
    });
    return null;
  });

  if (view === "entry") {
    // the head's own «Отчёты» (`/report`) with the way into his branch's under his form
    return (
      <div className="app-shell flex min-h-dvh flex-col">
        <RoleScope role="employee" me={me} reports>
          <ReportPage />
        </RoleScope>
        <TabBar role="employee" reports />
      </div>
    );
  }
  if (view === "phone") {
    const role = as === "director" ? "director" : "employee";
    return (
      <div className="app-shell flex min-h-dvh flex-col">
        <RoleScope role={role} me={me} reports>
          <TeamReportsScreen />
        </RoleScope>
        <TabBar role={role} reports={as === "head"} />
      </div>
    );
  }
  return (
    <DeskShell me={me} role={as === "director" ? "director" : "manager"} brand={{ name: "Демо-компания", logoUrl: null, pointsEnabled: true }} preview>
      <ReportsDesk />
    </DeskShell>
  );
}
