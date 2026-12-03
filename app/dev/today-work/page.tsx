import { WorkSandbox } from "./WorkSandbox";

const WIDTHS = [540, 560, 744, 1000] as const;

/**
 * /dev/today-work?w=540|560|744|1000|all[&day=quiet][&theme=light][&cursor=<id>][&open=<id>][&limit=N] — the
 * director's five lists of the desk's «Сегодня» as carousels of task cards (D-250, «В работе» D-251), on
 * a made-up day, at the widths the «Дела» column takes; `day=quiet` — nothing waits for him, the team
 * works. Dev only; nothing is read or written.
 */
export default async function WorkSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const width = Number(params.w);
  return (
    <WorkSandbox
      widths={params.w === "all" ? [...WIDTHS] : [WIDTHS.find((w) => w === width) ?? 540]}
      quiet={params.day === "quiet"}
      theme={params.theme === "light" ? "light" : "dark"}
      cursor={params.cursor ?? "d2"}
      open={params.open ?? "d1"}
      limit={Number(params.limit) || 5}
    />
  );
}
