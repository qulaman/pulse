import { ReportsSandbox } from "./ReportsSandbox";

const WIDTHS = [386, 558] as const;

/**
 * /dev/today-reports?w=386|558[&theme=light] — «Отчёты» of the desk's «Сегодня» with «Напомнить»
 * (D-251) on made-up days, at the «День» column's widths. Dev only; «Напомнить» is answered by the
 * page itself and never reaches the server.
 */
export default async function ReportsSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const width = WIDTHS.find((w) => String(w) === params.w) ?? 386;
  return <ReportsSandbox width={width} theme={params.theme === "light" ? "light" : "dark"} />;
}
