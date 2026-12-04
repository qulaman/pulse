"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/cal-grid.css";
import "@/app/desk/cal-side.css";
import "@/app/desk/cal-month.css";
import "@/app/desk/planning.css";
import "@/app/desk/popup.css";
import "@/app/desk/transitions.css";

import { DeskCalendar } from "@/components/desk/calendar/DeskCalendar";
import { DeskShell } from "@/components/desk/DeskShell";
import { monthWindow } from "@/lib/calendar/agenda";
import { calendarKeys } from "@/lib/calendar/queries";
import { addMonths, monthOf, todayYmd } from "@/lib/datetime/calendar";
import { DESK_THEME_KEY } from "@/lib/desk/theme";
import { departmentKeys } from "@/lib/people/org-queries";
import { peopleKeys } from "@/lib/people/queries";
import { rosterKey } from "@/lib/people/roster";
import { departmentTaskKeys } from "@/lib/tasks/department-queries";
import { taskKeys } from "@/lib/tasks/queries";
import { useHydrated } from "@/lib/useHydrated";

import { DEPARTMENTS, DIRECTOR, ERBOL, fixtures, PEOPLE, REACH } from "../desk-tasks/fixtures";
import { headEvents } from "./fixtures";

/**
 * «Календарь» of a head at a computer (D-245), dev only: Ербол's week and month — his meetings, an
 * invitation to answer, «Сроки задач» of his branch (`?deadlines=1`) — in the desk's own frame. The
 * screen's reads are answered from the fixtures; a smoke blocks the rest (nothing is written).
 */
export function DeskCalendarSandbox({ theme, as = "head" }: { theme: "dark" | "light"; as?: "head" | "director" }) {
  // the fixtures are said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox theme={theme} as={as} /> : null;
}

const sorted = (ids: ReadonlySet<string>) => [...ids].sort();

function Sandbox({ theme, as }: { theme: "dark" | "light"; as: "head" | "director" }) {
  const queryClient = useQueryClient();
  useState(() => {
    const now = new Date();
    const made = fixtures();
    const events = headEvents(now);
    try {
      localStorage.setItem(DESK_THEME_KEY, theme);
    } catch {
      // a private window: the desk's own default
    }
    queryClient.setQueryData(taskKeys.me(), as === "director" ? DIRECTOR : ERBOL);
    queryClient.setQueryData(peopleKeys.all, PEOPLE);
    queryClient.setQueryData(rosterKey, PEOPLE.map(({ id, full_name, position, avatar_url, role, aliases }) => ({ id, full_name, position, avatar_url, role, aliases })));
    queryClient.setQueryData(departmentKeys.all, DEPARTMENTS);
    // his own orders and his branch's work — the same keys as his «Задачи»
    queryClient.setQueryData(taskKeys.mine(ERBOL.userId), made.head.own);
    queryClient.setQueryData(departmentTaskKeys.head(ERBOL.userId, `${sorted(REACH.departments).join(",")}|${sorted(REACH.people).join(",")}`), made.head.rows);
    // the months around today, each with its following one (`monthWindow`), and the month ahead
    const here = monthOf(todayYmd(now));
    for (const delta of [-1, 0, 1]) {
      const month = addMonths(here, delta);
      const { from, to } = monthWindow(month);
      queryClient.setQueryData(
        calendarKeys.month(month),
        events.filter((event) => event.starts_at >= from && event.starts_at < to),
      );
    }
    queryClient.setQueryData(calendarKeys.list(), events);
    return true;
  });

  return (
    <DeskShell me={as === "director" ? DIRECTOR : ERBOL} role={as === "director" ? "director" : "manager"} brand={{ name: "Демо-компания", logoUrl: null, pointsEnabled: false }} preview>
      <DeskCalendar />
    </DeskShell>
  );
}
