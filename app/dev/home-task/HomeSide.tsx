"use client";

import type { ReactNode } from "react";

import { pickWorld } from "./world";

/** Notes whose day is on the screen, so the task's route opens in the same cache. */
export function HomeSide({ who, children }: { who: "employee" | "head"; children: ReactNode }) {
  pickWorld(who);
  return children;
}
