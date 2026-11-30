import { StructureSandbox, type SandboxViewer } from "./StructureSandbox";
import { CASES, type StructureCase } from "./fixtures";

const VIEWERS: readonly SandboxViewer[] = ["head", "director", "secretary"];

/**
 * /dev/structure?case=empty|one|four|fifty|eight[&theme=light][&phone=1][&as=head|director|secretary]
 * — «Команда → Структура» (D-221) on a made-up company (dev only): the desk's tree with its dialogs,
 * the phone's list, or the desk's very «Команда» of a viewer — a head's own (D-229) with Марат as the
 * viewer, the director's, the secretary's (R17: whose red is whose).
 */
export default async function StructureSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const which = CASES.some((c) => c.key === params.case) ? (params.case as StructureCase) : "four";
  const as = VIEWERS.find((viewer) => viewer === params.as) ?? null;
  return <StructureSandbox initialCase={which} phone={params.phone === "1"} theme={params.theme === "light" ? "light" : "dark"} as={as} />;
}
