import { StructureSandbox } from "./StructureSandbox";
import { CASES, type StructureCase } from "./fixtures";

/**
 * /dev/structure?case=empty|one|four|fifty|eight[&theme=light][&phone=1][&as=head] — «Команда →
 * Структура» (D-221) on a made-up company (dev only): the desk's tree with its dialogs, the phone's
 * list, or a head's own «Команда» (D-229) — the desk's very screen with Марат as the viewer.
 */
export default async function StructureSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const which = CASES.some((c) => c.key === params.case) ? (params.case as StructureCase) : "four";
  return <StructureSandbox initialCase={which} phone={params.phone === "1"} theme={params.theme === "light" ? "light" : "dark"} asHead={params.as === "head"} />;
}
