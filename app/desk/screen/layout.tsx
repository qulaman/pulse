import { guardDesk } from "@/lib/desk/guard";

// «Экран», the monitor of the room, is drawn by planning.css: the wall in its bezel, the scenes, the remote
import "../planning.css";

/** «Экран» — the director's: the server turns any other role home before the section is drawn (D-229). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/screen");
  return children;
}
