import { guardDesk } from "@/lib/desk/guard";

// «Секретарь»'s own sheets (D-175, D-197): the requests as tiles, the director's remote, its «Кнопки» and
// «Настройки» tabs. The desk's shared sheets come first (app/desk/layout.tsx).
import "../errands.css";
import "../errands-pult.css";
import "../errands-settings.css";

/** «Секретарь» — the director's and the secretary's: the server turns any other role home before the section is drawn (D-229). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/errands");
  return children;
}
