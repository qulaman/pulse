import { RELAY_STEPS } from "./fixtures";
import { Sandbox } from "./Sandbox";

/**
 * /dev/tasks?role=director|employee[&empty=1][&departments=1] — the task screens on fixtures (dev
 * only); `departments=1` — a company with three departments (D-224) and a task passed down;
 * `away=1` with it — the head of «Стройка» on vacation (D-236); `relay=sent|accepted|rework|pending_review|declined`
 * with it — the step of the task Марат passed down to Мади, «Делегирована» (D-269).
 */
export default async function TasksSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const role = params.role === "employee" ? "employee" : "director";
  const departments = params.departments === "1";
  const relay = RELAY_STEPS.find((step) => step === params.relay) ?? "accepted";
  return (
    <Sandbox
      key={`${role}-${params.empty ?? ""}-${departments ? "d" : ""}-${params.away ?? ""}-${relay}`}
      role={role}
      empty={params.empty === "1"}
      departments={departments}
      away={params.away === "1"}
      relay={relay}
    />
  );
}
