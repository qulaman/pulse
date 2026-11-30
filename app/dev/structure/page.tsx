import { StructureSandbox } from "./StructureSandbox";
import { CASES, type StructureCase } from "./fixtures";

/**
 * /dev/structure?case=empty|one|four|fifty[&theme=light][&phone=1] — «Команда → Структура» (D-221)
 * on a made-up company (dev only): the desk's tree with its dialogs, or the phone's list.
 */
export default async function StructureSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const which = CASES.some((c) => c.key === params.case) ? (params.case as StructureCase) : "four";
  return <StructureSandbox initialCase={which} phone={params.phone === "1"} theme={params.theme === "light" ? "light" : "dark"} />;
}
