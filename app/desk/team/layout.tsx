// «Команда»'s own sheets: a person's dashboard (D-172) and «Структура», the departments as a tree
// (D-221). The desk's shared sheets come first (app/desk/layout.tsx).
import "../person-stats.css";
import "../structure.css";

/** «Команда» — every desk role's; a section that is not his turns a role home in its own layout (`team/new`, D-229). */
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
