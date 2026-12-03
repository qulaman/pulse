"use client";

import { Suspense } from "react";

import { useDeskScope } from "@/components/desk/DeskScope";
import { HeadTodayScreen } from "@/components/desk/today/HeadToday";
import { TodayScreen, TodaySkeleton } from "@/components/desk/today/TodayScreen";

/**
 * «Сегодня» (D-154): the director's home on the desk — the moment, the decisions, the team, the day;
 * a head's own — the same day about his branch (D-245). Reads `?id`.
 */
export default function Page() {
  const { role } = useDeskScope();
  return <Suspense fallback={<TodaySkeleton pult={role !== "manager"} />}>{role === "manager" ? <HeadTodayScreen /> : <TodayScreen />}</Suspense>;
}
