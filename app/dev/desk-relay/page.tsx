import { RelaySandbox } from "./RelaySandbox";

/**
 * /dev/desk-relay?w=744|1000|1400[&theme=light] — the director's «Сегодня» lists with orders his heads
 * passed down (D-269): every step of «Делегирована» on the cards, a late one red. Dev only; nothing is
 * read or written.
 */
export default async function RelaySandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const width = Number(params.w);
  return <RelaySandbox width={[744, 1000, 1400].includes(width) ? width : 1000} theme={params.theme === "light" ? "light" : "dark"} />;
}
