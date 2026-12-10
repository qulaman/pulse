import { DOERS, SUBS } from "./subs";
import { TaskSandbox } from "./TaskSandbox";

/**
 * /dev/task?id=fx-1&role=director|employee — one task's own screen on fixtures (dev only).
 * `sub=sent|accepted|rework|review|declined|done` — the task as its holder delegated it: a subtask in that state
 * («Делегирована», D-269): `role=director` reads it from above, `role=employee` as its holder.
 * `doer=handed|review|returned|settled` — the subtask itself, read by the person doing it (D-269).
 */
export default async function TaskSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const role = params.role === "employee" ? "employee" : "director";
  const id = params.id ?? "fx-1";
  const sub = SUBS.find((one) => one === params.sub) ?? null;
  const doer = DOERS.find((one) => one === params.doer) ?? null;
  return <TaskSandbox key={`${role}-${id}-${sub}-${doer}`} role={role} id={id} sub={sub} doer={doer} />;
}
