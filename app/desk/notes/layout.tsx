import { NotesDesk } from "@/components/desk/notes/NotesDesk";
import { guardDesk } from "@/lib/desk/guard";

// «Заметки» (D-177): the notes' own sheet, then the boards' — a board opens inside the notes too
// (`notes/b/[id]`). The desk's shared sheets come first (app/desk/layout.tsx).
import "../notes.css";
import "../boards.css";

/**
 * «Заметки» of the desk (D-153): the list stays on the left while the note or the board on the right
 * changes. The director's: the server turns any other role home before it is drawn (D-229).
 */
export default async function DeskNotesLayout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/notes");
  return <NotesDesk>{children}</NotesDesk>;
}
