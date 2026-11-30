import { guardDesk } from "@/lib/desk/guard";

/** «Ждут вас» — the director's: the server turns any other role home before the section is drawn (D-229). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guardDesk("/desk/inbox");
  return children;
}
