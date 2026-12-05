import { guardDesk } from "@/lib/desk/guard";

// «Календарь»'s own sheets (D-180): the faces and the shared planning parts, the week grid, the side (day
// and meeting), the month and «Окна директора». The desk's shared sheets come first (app/desk/layout.tsx).
import "../planning.css";
import "../cal-grid.css";
import "../cal-side.css";
import "../cal-month.css";

/**
 * «Календарь» — the director's and the secretary's, and a head's to read (D-245, its access in
 * `lib/desk/routes.ts`): the server turns any other role home before the section is drawn (D-229).
 */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/calendar");
  return children;
}
