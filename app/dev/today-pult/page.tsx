import { PultSandbox, type SandboxScene } from "./PultSandbox";

const SCENES: readonly SandboxScene[] = ["calm", "busy", "question", "alarm", "away", "loading"];

/**
 * /dev/today-pult?keys=5|7|10&scene=calm|busy|question|alarm|away|loading[&theme=light][&part=figures]
 * — «Заявки» of the desk's «Сегодня» (D-250) at the band's cells (657 and 930 px, 232 px tall) and as
 * the laptop's strip (1135 px), on made-up data; `part=figures` — «Отчёты» and «Неделя» at the
 * «День» column's widths. Dev only; the made-up data never leaves the page.
 */
export default async function PultSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const keys = Number(params.keys);
  return (
    <PultSandbox
      keys={keys === 5 || keys === 10 ? keys : 7}
      scene={SCENES.find((scene) => scene === params.scene) ?? "calm"}
      theme={params.theme === "light" ? "light" : "dark"}
      part={params.part === "figures" ? "figures" : "pult"}
    />
  );
}
