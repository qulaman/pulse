import { guardDesk } from "@/lib/desk/guard";

// «Объявления» are drawn by errands.css (its @import of ether.css)
import "../errands.css";

/** «Эфир» — the director's and the secretary's: the server turns any other role home before the section is drawn (D-229). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/ether");
  return children;
}
