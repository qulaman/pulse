"use client";

import {
  QueryClient,
  QueryClientProvider,
  skipToken,
  type DefaultedQueryObserverOptions,
  type DefaultError,
  type QueryKey,
  type QueryObserverOptions,
} from "@tanstack/react-query";
import { useState } from "react";

// the desk's shared sheets in app/desk/layout.tsx's order (the door's lamp is errands-stoika.css),
// then the calendar's own (app/desk/calendar/layout.tsx)
import "@/app/desk/journal.css";
import "@/app/desk/graphite.css";
import "@/app/desk/team.css";
import "@/app/desk/tasks.css";
import "@/app/desk/errands-stoika.css";
import "@/app/desk/errands-alarm.css";
import "@/app/desk/reports.css";
import "@/app/desk/settings.css";
import "@/app/desk/popup.css";
import "@/app/desk/transitions.css";
import "@/app/desk/planning.css";
import "@/app/desk/cal-grid.css";
import "@/app/desk/cal-side.css";
import "@/app/desk/cal-month.css";

import { DeskCalendar } from "@/components/desk/calendar/DeskCalendar";
import { daysOf } from "@/components/desk/calendar/range";
import { DeskShell } from "@/components/desk/DeskShell";
import { monthWindow } from "@/lib/calendar/agenda";
import { calendarKeys } from "@/lib/calendar/queries";
import { DIRECTOR_BUSY_ROOT } from "@/lib/calendar/secretary";
import { addDays, addMonths, monthOf, todayYmd, ymdHmToAqtobeIso, ymdOf, type Ymd } from "@/lib/datetime/calendar";
import { busyChunks, type BusySpan } from "@/lib/desk/busy";
import { DESK_THEME_KEY } from "@/lib/desk/theme";
import { departmentKeys } from "@/lib/people/org-queries";
import { peopleKeys } from "@/lib/people/queries";
import { rosterKey } from "@/lib/people/roster";
import { departmentTaskKeys } from "@/lib/tasks/department-queries";
import { taskKeys } from "@/lib/tasks/queries";
import { useHydrated } from "@/lib/useHydrated";

import { DEPARTMENTS, DIRECTOR, ERBOL, fixtures, PEOPLE, REACH } from "../desk-tasks/fixtures";
import { companyEvents, directorBusySpans, headEvents, SAULE, SECRETARY_PEOPLE, secretaryEvents } from "./fixtures";

export type SandboxRole = "head" | "director" | "secretary";

/**
 * «Календарь» at a computer, dev only, in the desk's own frame. A head (D-245): Ербол's week and month —
 * his meetings, an invitation to answer, «Сроки задач» of his branch (`?deadlines=1`). The director: the
 * company's meetings, a private one with its lock, one put by the secretary. The secretary (D-256):
 * Сауле running two directors' calendars — their meetings, their private time hatched «Занят», the
 * door and the free windows in her column; a click on 17:00 today shows the form's busy warning. The
 * screen's reads are answered from the fixtures by the sandbox's own client — none goes to the
 * network, a read without a fixture waits — so the page holds its state for as long as it is open;
 * a smoke blocks the writes.
 */
export function DeskCalendarSandbox({ theme, as = "head", refused = false }: { theme: "dark" | "light"; as?: SandboxRole; refused?: boolean }) {
  // the fixtures are said relative to the browser's clock: nothing is drawn on the server
  return useHydrated() ? <Sandbox theme={theme} as={as} refused={refused} /> : null;
}

const sorted = (ids: ReadonlySet<string>) => [...ids].sort();

/** A read the fixtures do not answer: it waits, it never goes to the network. */
const NEVER = new Promise<never>(() => {});

/**
 * The sandbox's data is made up (as PultSandbox's): its own client, nothing ever asks the server
 * again. Beyond the neighbours' two no-ops, every read is answered from the cache itself — the
 * calendar's sockets resync with `refetch()` and the busy time polls by its own interval, which no
 * client default can stop.
 */
class SandboxClient extends QueryClient {
  override invalidateQueries(): Promise<void> {
    return Promise.resolve();
  }
  override refetchQueries(): Promise<void> {
    return Promise.resolve();
  }
  override defaultQueryOptions<TQueryFnData = unknown, TError = DefaultError, TData = TQueryFnData, TQueryData = TQueryFnData, TQueryKey extends QueryKey = QueryKey, TPageParam = never>(
    options: QueryObserverOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey, TPageParam> | DefaultedQueryObserverOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey>,
  ): DefaultedQueryObserverOptions<TQueryFnData, TError, TData, TQueryData, TQueryKey> {
    const made = super.defaultQueryOptions(options);
    if (made.queryFn === skipToken) return made;
    const hash = made.queryHash;
    const cache = this.getQueryCache();
    const answer = () => {
      const data = hash ? cache.get(hash)?.state.data : undefined;
      return data === undefined ? NEVER : (data as TQueryFnData);
    };
    return { ...made, queryFn: answer, staleTime: Infinity, refetchInterval: false, refetchOnMount: false, refetchOnWindowFocus: false, refetchOnReconnect: false, retry: false };
  }
}

/** Every read of `director_busy` the secretary's screen makes, answered: the keys of `useDirectorBusy`. */
function busyReads(now: Date): [Ymd, Ymd][] {
  const today = todayYmd(now);
  const ranges: [Ymd, Ymd][] = [[today, addDays(today, 1)]];
  // the page: the days on screen and the night after — the weeks and the months around today
  for (const weeks of [-1, 0, 1, 2]) {
    const day = addDays(today, weeks * 7);
    const days = daysOf("week", day, monthOf(day));
    ranges.push([days[0], addDays(days[days.length - 1], 2)]);
  }
  for (const delta of [-1, 0, 1]) {
    const month = addMonths(monthOf(today), delta);
    const days = daysOf("month", ymdOf(month.year, month.month, 1), month);
    ranges.push([days[0], addDays(days[days.length - 1], 2)]);
  }
  // a form's day (one day) and a column's day off the screen (two)
  for (let delta = -7; delta <= 42; delta += 1) {
    const day = addDays(today, delta);
    ranges.push([day, addDays(day, 1)], [day, addDays(day, 2)]);
  }
  return ranges.flatMap(([from, to]) => busyChunks(from, to));
}

function Sandbox({ theme, as, refused }: { theme: "dark" | "light"; as: SandboxRole; refused: boolean }) {
  const [queryClient] = useState(() => {
    const queryClient = new SandboxClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { retry: false } } });
    const now = new Date();
    const made = fixtures();
    const events = as === "secretary" ? secretaryEvents(now) : as === "director" ? companyEvents(now) : headEvents(now);
    const people = as === "head" ? PEOPLE : SECRETARY_PEOPLE;
    try {
      localStorage.setItem(DESK_THEME_KEY, theme);
    } catch {
      // a private window: the desk's own default
    }
    queryClient.setQueryData(taskKeys.me(), as === "secretary" ? SAULE : as === "director" ? DIRECTOR : ERBOL);
    queryClient.setQueryData(peopleKeys.all, people);
    queryClient.setQueryData(rosterKey, people.map(({ id, full_name, position, avatar_url, role, aliases }) => ({ id, full_name, position, avatar_url, role, aliases })));
    if (as === "secretary") {
      // the directors' busy time as `director_busy` answers each read: private hours included
      const spans = directorBusySpans(now);
      const within = (a: Ymd, b: Ymd): BusySpan[] => {
        const from = Date.parse(ymdHmToAqtobeIso(a, "00:00") as string);
        const to = Date.parse(ymdHmToAqtobeIso(b, "00:00") as string);
        return spans.filter((span) => Date.parse(span.starts_at) < to && Date.parse(span.ends_at) > from);
      };
      for (const [a, b] of busyReads(now)) {
        queryClient.setQueryData([DIRECTOR_BUSY_ROOT, a, b], within(a, b));
        // `?busy=refused`: the last read was refused over an earlier answer — the grid says it does not know
        if (refused) queryClient.getQueryCache().find({ queryKey: [DIRECTOR_BUSY_ROOT, a, b], exact: true })?.setState({ status: "error", error: new Error("forbidden") });
      }
    }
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
    return queryClient;
  });

  return (
    <QueryClientProvider client={queryClient}>
      <DeskShell
        me={as === "secretary" ? SAULE : as === "director" ? DIRECTOR : ERBOL}
        role={as === "secretary" ? "secretary" : as === "director" ? "director" : "manager"}
        brand={{ name: "Демо-компания", logoUrl: null, pointsEnabled: false }}
        preview
      >
        <DeskCalendar />
      </DeskShell>
    </QueryClientProvider>
  );
}
