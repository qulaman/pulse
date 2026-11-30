import { Sandbox } from "./Sandbox";

/**
 * /dev/tasks?role=director|employee[&empty=1][&departments=1] — the task screens on fixtures (dev
 * only); `departments=1` — a company with three departments (D-224) and a task passed down;
 * `away=1` with it — the head of «Стройка» on vacation (D-236).
 */
export default async function TasksSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const role = params.role === "employee" ? "employee" : "director";
  const departments = params.departments === "1";
  return <Sandbox key={`${role}-${params.empty ?? ""}-${departments ? "d" : ""}-${params.away ?? ""}`} role={role} empty={params.empty === "1"} departments={departments} away={params.away === "1"} />;
}
