import { TodayPageSandbox } from "./TodayPageSandbox";

/**
 * /dev/today-page?day=busy|quiet|deadline[&theme=light][&w=<px>] — the whole desk «Сегодня» (D-250) on a
 * made-up day: the real blocks in the real grid, in a frame like the live page's (the side menu's
 * room on the left, the work area beside it). `w` caps the frame's width, so a 1920 or a 1440
 * monitor can be seen on a wider window; without it the page takes the window. Dev only: nothing
 * is read from the database or written to it.
 */
export default async function TodayPageSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const width = Math.round(Number(params.w));
  return (
    <TodayPageSandbox
      day={params.day === "quiet" ? "quiet" : params.day === "deadline" ? "deadline" : "busy"}
      theme={params.theme === "light" ? "light" : "dark"}
      width={Number.isFinite(width) && width >= 600 ? width : null}
    />
  );
}
