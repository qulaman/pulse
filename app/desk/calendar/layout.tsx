import { guardDesk } from "@/lib/desk/guard";

/**
 * «Календарь» — the director's and the secretary's, and a head's to read (D-245, its access in
 * `lib/desk/routes.ts`): the server turns any other role home before the section is drawn (D-229).
 */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/calendar");
  return children;
}
