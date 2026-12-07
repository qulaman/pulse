"use client";

import { keepPreviousData, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import type { Month } from "@/lib/datetime/calendar";
import { useSessionMe } from "@/lib/people/me";
import { useRealtimeInvalidate, useRealtimeQuery } from "@/lib/realtime/useRealtimeQuery";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/types";

import { monthWindow } from "./agenda";
import { mineFor, oneMineFor, type CalendarViewer } from "./secretary";

export type EventRow = Database["public"]["Tables"]["events"]["Row"];
export type ParticipantRow = Database["public"]["Tables"]["event_participants"]["Row"];

export type CalendarEvent = EventRow & {
  participants: (ParticipantRow & { person: { full_name: string } | null })[];
};

export const calendarKeys = {
  root: ["calendar"] as const,
  list: () => ["calendar", "list"] as const,
  month: ({ year, month }: Month) => ["calendar", "month", year, month] as const,
  one: (id: string) => ["calendar", "event", id] as const,
};

/** What Пульс and Лента see: from yesterday to a month ahead (D-78). */
const BACK_MS = 24 * 60 * 60 * 1000;
const AHEAD_MS = 30 * BACK_MS;

const SELECT =
  "*, participants:event_participants(*, person:profiles!event_participants_user_id_fkey(full_name))";

/**
 * Whose meetings a read hands over (D-256). «mine» — the person's own calendar: a director's is the
 * company's (every meeting RLS gives him), anyone else's only the meetings they make or are on the
 * list of (`mineFor`) — RLS gives a secretary the directors' meetings too, and they are not hers: her
 * Лента, her phone's calendar, the count on «Календарь», the ring before a meeting stay her own.
 * «company» — everything RLS gives: the desk's «Календарь», where the secretary runs the directors'
 * calendars. The cache holds the read itself; the scope is applied on the way out.
 */
export type CalendarScope = "mine" | "company";

/** Who reads, from the session the layout seeded. */
function useViewer(): CalendarViewer {
  const me = useSessionMe().data;
  const userId = me?.userId;
  const role = me?.role;
  return useMemo(() => (userId && role ? { userId, role } : null), [userId, role]);
}

/**
 * The query with its `data` scoped. The same object when the scope leaves the data as it is (a
 * director, the company scope, a person whose read held only their own); else a view of it whose
 * `data` is the scoped one — a Proxy, so TanStack still tracks only the fields a screen reads.
 */
function useScoped<TQuery extends { data: TData | undefined }, TData>(query: TQuery, scope: CalendarScope, pick: (data: TData | undefined, viewer: CalendarViewer) => TData | undefined): TQuery {
  const viewer = useViewer();
  const raw = query.data;
  const data = useMemo(() => (scope === "company" ? raw : pick(raw, viewer)), [scope, raw, viewer, pick]);
  if (data === raw) return query;
  return new Proxy(query, { get: (target, prop) => (prop === "data" ? data : Reflect.get(target, prop)) });
}

const pickList = (data: CalendarEvent[] | undefined, viewer: CalendarViewer) => mineFor(data, viewer) as CalendarEvent[] | undefined;
const pickOne = (data: CalendarEvent | null | undefined, viewer: CalendarViewer) => oneMineFor(data, viewer);

async function fetchWindow(from: string, to: string): Promise<CalendarEvent[]> {
  const supabase = createBrowserSupabase();
  // no user filter: RLS gives the director all, the secretary the directors' meetings but the
  // private ones (D-256), anyone else their own — whose they are is the hook's `scope`
  const { data, error } = await supabase
    .from("events")
    .select(SELECT)
    .is("cancelled_at", null)
    .gte("starts_at", from)
    .lt("starts_at", to)
    .order("starts_at");
  if (error) throw new Error(error.message);
  return (data ?? []) as CalendarEvent[];
}

function fetchCalendar(): Promise<CalendarEvent[]> {
  const now = Date.now();
  return fetchWindow(new Date(now - BACK_MS).toISOString(), new Date(now + AHEAD_MS).toISOString());
}

/**
 * The company calendar, live. Two channels, because a meeting changes in two tables: the
 * row itself (moved, cancelled, reminded) and the guest list (invited, «буду», «не смогу»).
 * Both fall back to the default handler — an invalidate — since a participant event
 * carries no event row to patch in. `scope` — whose meetings (`CalendarScope`): the person's own
 * unless the screen is the desk's «Календарь».
 */
export function useCalendar(enabled = true, scope: CalendarScope = "mine") {
  // the guest list is a table of its own, and it carries no event row to patch in
  useRealtimeInvalidate({ table: "event_participants" }, calendarKeys.list(), enabled);
  const query = useRealtimeQuery<CalendarEvent[], EventRow>({
    queryKey: calendarKeys.list(),
    queryFn: fetchCalendar,
    channel: { table: "events" },
    enabled,
  });
  return useScoped(query, scope, pickList);
}

/**
 * The month /calendar opens on, filled before its first open by the tab bar (D-136) — the key
 * and the fetch of `useCalendarMonth`.
 */
export function warmCalendarMonth(client: QueryClient, month: Month): Promise<void> {
  const { from, to } = monthWindow(month);
  return client.prefetchQuery({ queryKey: calendarKeys.month(month), queryFn: () => fetchWindow(from, to) });
}

/**
 * One month of /calendar (D-94) — the month and the one after it, for the ribbon under
 * the grid. The previous month stays on screen while the next one loads, so the grid
 * never blinks empty between two taps on an arrow. `scope` — as `useCalendar`'s.
 */
export function useCalendarMonth(month: Month, scope: CalendarScope = "mine") {
  const key = calendarKeys.month(month);
  useRealtimeInvalidate({ table: "event_participants" }, key);
  const query = useRealtimeQuery<CalendarEvent[], EventRow>({
    queryKey: key,
    queryFn: () => {
      const { from, to } = monthWindow(month);
      return fetchWindow(from, to);
    },
    channel: { table: "events" },
    placeholderData: keepPreviousData,
  });
  return useScoped(query, scope, pickList);
}

/**
 * One meeting by id — for a deep link from a push that points past the loaded window, or
 * for a meeting an edit has just carried out of it. `known` stands in while it loads, so an
 * open card never blinks shut between the month and the single fetch. `scope` — as
 * `useCalendar`'s: a meeting that is not this person's reads as none («mine»).
 */
export function useEvent(id: string | null, known?: CalendarEvent | null, scope: CalendarScope = "mine") {
  useRealtimeInvalidate({ table: "event_participants" }, calendarKeys.one(id ?? ""), Boolean(id));
  const query = useRealtimeQuery<CalendarEvent | null, EventRow>({
    queryKey: calendarKeys.one(id ?? ""),
    queryFn: async () => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase.from("events").select(SELECT).eq("id", id as string).maybeSingle();
      if (error) throw new Error(error.message);
      return (data ?? null) as CalendarEvent | null;
    },
    channel: { table: "events", filter: id ? `id=eq.${id}` : undefined },
    enabled: Boolean(id),
    placeholderData: known && known.id === id ? known : undefined,
  });
  return useScoped(query, scope, pickOne);
}
