import { DeskCalendarSandbox, type SandboxRole } from "./DeskCalendarSandbox";

/**
 * /dev/desk-calendar[?as=director|secretary][&view=month][&deadlines=1][&e=…][&theme=light][&busy=refused] — the desk's
 * «Календарь» on fixtures: a head of a department (D-245) by default — his meetings, an invitation, the
 * deadlines of his branch; the director — a private meeting and one put by the secretary; the secretary
 * (D-256) — two directors' calendars, their private time hatched, the door and the windows; `busy=refused` — the last
 * read of his busy time refused: no hatch, the grid says so. Dev only.
 */
export default async function DeskCalendarSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const as: SandboxRole = params.as === "director" || params.as === "secretary" ? params.as : "head";
  return <DeskCalendarSandbox theme={params.theme === "light" ? "light" : "dark"} as={as} refused={params.busy === "refused"} />;
}
