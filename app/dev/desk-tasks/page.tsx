import { DeskTasksSandbox } from "./DeskTasksSandbox";

/**
 * /dev/desk-tasks?as=director|head[&whose=departments|all][&group=department][&only=director][&id=…][&theme=light]
 * — «Задачи» of the desk on fixtures (D-241, D-242): the director's lanes and groups by department, or a
 * head's «Отдел» with the director's tasks to his people apart. Dev only.
 */
export default async function DeskTasksSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  return <DeskTasksSandbox as={params.as === "head" ? "head" : "director"} onlyDirector={params.only === "director"} theme={params.theme === "light" ? "light" : "dark"} />;
}
