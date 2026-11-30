import { SUBS } from "./subs";
import { TaskSandbox } from "./TaskSandbox";

/**
 * /dev/task?id=fx-1&role=director|employee — one task's own screen on fixtures (dev only).
 * `sub=sent|accepted|review|done|declined` — the task as its holder delegated it: a subtask in that state.
 */
export default async function TaskSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const role = params.role === "employee" ? "employee" : "director";
  const id = params.id ?? "fx-1";
  const sub = SUBS.find((one) => one === params.sub) ?? null;
  return <TaskSandbox key={`${role}-${id}-${sub}`} role={role} id={id} sub={sub} />;
}
