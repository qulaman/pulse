import { DeskCalendarSandbox } from "./DeskCalendarSandbox";

/**
 * /dev/desk-calendar[?as=director][&view=month][&deadlines=1][&e=…][&theme=light] — the desk's «Календарь» of a head
 * of a department (D-245) on fixtures: his meetings, an invitation, the deadlines of his branch. Dev only.
 */
export default async function DeskCalendarSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  return <DeskCalendarSandbox theme={params.theme === "light" ? "light" : "dark"} as={params.as === "director" ? "director" : "head"} />;
}
