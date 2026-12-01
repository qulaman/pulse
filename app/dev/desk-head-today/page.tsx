import { CASES, type HeadCase } from "./fixtures";
import { HeadTodaySandbox } from "./HeadTodaySandbox";

/**
 * /dev/desk-head-today?case=group|one|eight|big|nobody|none[&theme=light][&points=0][&missing=1][&p=<id>]
 * — «Сегодня» of a head of a department (D-245) in the desk's own frame, on made-up companies (dev
 * only). `points=0` — the company does not play; `missing=1` — the branch's reads (S1–S3) are not
 * answered by the sandbox: on a database without them their cards stay away.
 */
export default async function HeadTodaySandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const which = CASES.some((c) => c.key === params.case) ? (params.case as HeadCase) : "group";
  return <HeadTodaySandbox which={which} theme={params.theme === "light" ? "light" : "dark"} points={params.points !== "0"} missing={params.missing === "1"} />;
}
