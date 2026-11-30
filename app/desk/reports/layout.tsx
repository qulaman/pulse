import { guardDesk } from "@/lib/desk/guard";

/**
 * «Отчёты» — the director's, and a head's for his branch (Q6b): the server turns any other role home
 * before the section is drawn (D-229, `HEAD_OPEN`); what a head reads is his branch's under RLS.
 */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/reports");
  return children;
}
