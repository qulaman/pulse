import { FeedSandbox, type SandboxAir } from "./FeedSandbox";

const AIRS: readonly SandboxAir[] = ["reach", "all", "held", "none"];
const WIDTHS = [2255, 1615, 1135, 700] as const;

/**
 * /dev/today-feed?air=reach|all|held|none[&day=busy|quiet][&theme=light][&w=2255|1615|1135|700][&at=16:40][&land=<ms>][&ask=0]
 * — «Линия дня» over «Лента дня», «Эфир» and «Встречи и сроки» of the desk's «Сегодня» (D-235, D-250)
 * on a made-up day, at the page's widths (2560, 1920, 1440 monitors; one column). `at` — the made-up
 * now; `land` — the day loads for that long and lands on a line already standing; the line asks an
 * hour into the order line (D-251), the text shown in a corner — `ask=0`, a head's screen without
 * one. Dev only; nothing is read or written.
 */
export default async function FeedSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const width = WIDTHS.find((w) => String(w) === params.w) ?? 2255;
  const at = /^\d{2}:\d{2}$/.test(params.at ?? "") ? params.at! : "16:40";
  return (
    <FeedSandbox
      air={AIRS.find((air) => air === params.air) ?? "reach"}
      quietDay={params.day === "quiet"}
      theme={params.theme === "light" ? "light" : "dark"}
      width={width}
      at={at}
      landMs={Math.max(0, Number(params.land) || 0)}
      ask={params.ask !== "0"}
    />
  );
}
