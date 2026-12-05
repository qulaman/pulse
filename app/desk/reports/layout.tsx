import { guardDesk } from "@/lib/desk/guard";

// «Отчёты» (D-183): «Сводка», «Табель», «Дневник» — one file each, after the desk's shared sheets
// (reports.css among them) so they win a tie; the feed's sheet comes last, from the page
import "../reports-day.css";
import "../reports-tabel.css";
import "../reports-diary.css";

/**
 * «Отчёты» — the director's, and a head's for his branch (Q6b): the server turns any other role home
 * before the section is drawn (D-229, `HEAD_OPEN`); what a head reads is his branch's under RLS.
 */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/reports");
  return children;
}
