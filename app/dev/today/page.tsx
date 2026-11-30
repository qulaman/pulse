import { CASES, type TodayCase } from "./fixtures";
import { TodaySandbox, type SandboxState } from "./TodaySandbox";

const STATES: readonly SandboxState[] = ["ready", "loading", "failed"];

/**
 * /dev/today?case=flat|three|eight|fifty|long[&theme=light][&p=<id>][&state=loading|failed]
 * — «Люди» of the desk's «Сегодня» by department (D-239) on a made-up company (dev only): the very
 * block of the screen (`PeopleNowView`) in the screen's own column, a chosen person's card under
 * their lane (`p`), the frame while the departments land (`state=loading`), the flat block with its
 * note when they fail (`state=failed`).
 */
export default async function TodaySandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const which = CASES.some((c) => c.key === params.case) ? (params.case as TodayCase) : "eight";
  const state = STATES.find((s) => s === params.state) ?? "ready";
  return <TodaySandbox initialCase={which} theme={params.theme === "light" ? "light" : "dark"} chosen={params.p ?? null} state={state} />;
}
