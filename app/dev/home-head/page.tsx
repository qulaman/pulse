import { HEAD_HOME_CASES, type HeadHomeCase } from "./fixtures";
import { HomeHeadSandbox } from "./HomeHeadSandbox";

/**
 * /dev/home-head?case=quiet|decisions|overdue|own|big|away|standin|nobody|loading[&bare][&points=0][&evening][&look=calm]
 * — the home of a head of a department (D-264) without a sign-in, on made-up days: the very view of
 * `/feed` from fixtures, its keys working in memory. `bare` hides the strip of cases (screenshots);
 * `points=0` — the company does not play; `evening` — his own report of the day is not in (asked from 17:00). Nothing is read from the database or written to it. Dev only.
 */
export default async function HomeHeadSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const which = (HEAD_HOME_CASES as readonly string[]).includes(params.case ?? "") ? (params.case as HeadHomeCase) : "decisions";
  return <HomeHeadSandbox which={which} bare={params.bare !== undefined} points={params.points !== "0"} evening={params.evening !== undefined} look={params.look === "calm" ? "calm" : params.look === "glow" ? "glow" : undefined} />;
}
