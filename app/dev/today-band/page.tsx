import { BandSandbox, type MomentCase, type NextCase, type View } from "./BandSandbox";

const MOMENTS: readonly MomentCase[] = ["calm", "done", "warn", "late", "act"];
const NEXTS: readonly NextCase[] = ["door", "door3", "on", "soon", "event", "due", "none", "failed"];
const VIEWS: readonly View[] = ["band", "moment", "next"];

/**
 * /dev/today-band?m=calm|done|warn|late|act&n=door|door3|on|soon|event|due|none|failed[&view=band|moment|next][&panel=1][&theme=light]
 * — «Момент» and «Дальше» of the desk's «Сегодня» (D-250) on a made-up day, at the band's real widths:
 * 2560 (744 + 558), 1920 (540 + 395), a laptop (560 + 560) and one column (1000). `view=moment` and
 * `view=next` lay every state of one cell side by side. Dev only; nothing is read or written.
 */
export default async function BandSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  return (
    <BandSandbox
      moment={MOMENTS.find((m) => m === params.m) ?? "warn"}
      next={NEXTS.find((n) => n === params.n) ?? "soon"}
      view={VIEWS.find((v) => v === params.view) ?? "band"}
      panel={params.panel === "1"}
      theme={params.theme === "light" ? "light" : "dark"}
    />
  );
}
