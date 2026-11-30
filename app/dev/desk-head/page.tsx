import { DeskHeadSandbox } from "./DeskHeadSandbox";

/**
 * /dev/desk-head?view=mine|department[&id=…][&new=1][&theme=light][&role=secretary] — the desk of a
 * head of a department (D-229) on fixtures: his frame, «Задачи» in two parts, «Новая задача». Dev only.
 */
export default async function DeskHeadSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  return <DeskHeadSandbox role={params.role === "secretary" ? "secretary" : "manager"} theme={params.theme === "light" ? "light" : "dark"} />;
}
