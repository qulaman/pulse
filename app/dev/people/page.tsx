import { PeopleSandbox, type PeopleView } from "./PeopleSandbox";
import { CASES, type StructureCase } from "../structure/fixtures";

const VIEWS: PeopleView[] = ["team", "roster", "card", "profile", "bulk"];

/**
 * /dev/people?view=team|roster|card|profile|bulk&case=empty|one|four|fifty|eight[&id=p-05] — the
 * phone's people (A-10, D-221) on a made-up company (dev only): the director's «Команда» list, the
 * secretary's, a person's card head and one's own profile, each saying where the person stands; and
 * the desk's «Добавить списком» with its department for the whole list.
 */
export default async function PeopleSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const which = CASES.some((c) => c.key === params.case) ? (params.case as StructureCase) : "four";
  const view = VIEWS.includes(params.view as PeopleView) ? (params.view as PeopleView) : "team";
  return <PeopleSandbox which={which} view={view} personId={params.id ?? null} />;
}
