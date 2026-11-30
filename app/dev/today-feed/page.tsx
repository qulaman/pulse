import { FeedSandbox, type SandboxAir } from "./FeedSandbox";

const AIRS: readonly SandboxAir[] = ["reach", "all", "held", "none"];

/**
 * /dev/today-feed?air=reach|all|held|none[&day=busy|quiet][&theme=light] — «Эфир» and «Лента дня» of the
 * desk's «Сегодня» (D-235) on a made-up day, at the side column's width and at the page's. Dev only;
 * nothing is read or written.
 */
export default async function FeedSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  return <FeedSandbox air={AIRS.find((air) => air === params.air) ?? "reach"} quietDay={params.day === "quiet"} theme={params.theme === "light" ? "light" : "dark"} />;
}
