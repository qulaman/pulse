import type { ReactNode } from "react";

import { TaskLinks } from "./TaskLinks";

/** The sandbox's two routes — the home and a task of its day — under one rule for the cards' links. */
export default function HomeTaskLayout({ children }: { children: ReactNode }) {
  return <TaskLinks>{children}</TaskLinks>;
}
