import { NotesDesk } from "@/components/desk/notes/NotesDesk";
import { guardDesk } from "@/lib/desk/guard";

/**
 * «Заметки» of the desk (D-153): the list stays on the left while the note or the board on the right
 * changes. The director's: the server turns any other role home before it is drawn (D-229).
 */
export default async function DeskNotesLayout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/notes");
  return <NotesDesk>{children}</NotesDesk>;
}
