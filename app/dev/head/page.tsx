import { HeadSandbox } from "./HeadSandbox";

/**
 * /dev/head?case=head-new|head-passed|head-refused|child-holder|child-review|dept-director|director-passed|director-up|head-reads
 * — the task's own screen of a department's work (D-222, D-223); «Делегирована» (D-269) by the holder — head-untaken,
 * head-passed, head-rework, head-delegated-in, head-refused — and by the director — director-untaken, director-passed,
 * director-rework, director-handed, director-refused, director-late; the doer looking up — child-handed, child-above,
 * child-returned, child-settled; /dev/head?screen=tasks&view=mine|department — a head's
 * «Дела». `&roster=stale` — the pickers' cached roster does not know the head's people yet (somebody
 * added a minute ago): «Делегировать» must ask for the people anew. `&away=group|me` (D-236) — the head of
 * «Опт» on vacation, or Марат himself on sick leave. Dev only, on fixtures.
 */
export default async function HeadSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const screen = params.screen === "tasks" ? "tasks" : "task";
  return <HeadSandbox screen={screen} name={screen === "tasks" ? (params.view ?? "mine") : (params.case ?? "head-new")} staleRoster={params.roster === "stale"} away={params.away === "group" || params.away === "me" ? params.away : null} />;
}
