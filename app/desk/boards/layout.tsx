import { guardDesk } from "@/lib/desk/guard";

// «Доски» (D-177): the wall's bezel a board is shown in (planning.css), then the boards' own sheet, so it wins a tie
import "../planning.css";
import "../boards.css";

/** «Доски» — the director's: the server turns any other role home before the section is drawn (D-229). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/boards");
  return children;
}
