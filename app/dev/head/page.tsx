import { HeadSandbox } from "./HeadSandbox";

/**
 * /dev/head?case=head-new|head-passed|head-refused|child-holder|child-review|dept-director|director-passed|director-up|head-reads
 * — the task's own screen of a department's work (D-222, D-223); /dev/head?screen=tasks&view=mine|department — a head's
 * «Дела». Dev only, on fixtures.
 */
export default async function HeadSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const screen = params.screen === "tasks" ? "tasks" : "task";
  return <HeadSandbox screen={screen} name={screen === "tasks" ? (params.view ?? "mine") : (params.case ?? "head-new")} />;
}
