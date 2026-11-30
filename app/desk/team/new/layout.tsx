import { guardDesk } from "@/lib/desk/guard";

/** A new person is the director's and the secretary's to add (D-104); a head's address leads to his tasks (D-229). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/team/new");
  return children;
}
