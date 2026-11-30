import { guardDesk } from "@/lib/desk/guard";

/** «Календарь» — the director's and the secretary's: the server turns any other role home before the section is drawn (D-229). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/calendar");
  return children;
}
