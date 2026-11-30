import { ReportsSandbox } from "./ReportsSandbox";

/**
 * /dev/reports?as=director|head&n=0|1|8|25[&long=1][&view=desk|phone|entry][&refused=1] — the team's
 * daily reports as the director and as a head of a department read them (Q6b), on fixtures; `entry` —
 * the head's own `/report` with the way into his branch's. Dev only.
 */
export default async function ReportsSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const n = Number(params.n);
  return (
    <ReportsSandbox
      as={params.as === "director" ? "director" : "head"}
      n={Number.isFinite(n) && n >= 0 ? Math.min(n, 30) : 8}
      long={params.long === "1"}
      view={params.view === "phone" ? "phone" : params.view === "entry" ? "entry" : "desk"}
      refused={params.refused === "1"}
    />
  );
}
