import { CompanyScreen } from "@/components/settings/CompanyScreen";
import { PageHead } from "@/components/ui/PageHead";
import { profileOrLogin } from "@/lib/auth-layout";
import { deskDevTools, labOpen } from "@/lib/lab/access";
import { parseCompanyFocus } from "@/lib/settings-focus";

/**
 * «Компания» (D-244): the sections that have no tab on the phone's bar and every rule that makes
 * this instance this company, as one list. `?focus=` brings a place of the list under the bar and
 * opens its section, so a link from the rating («включить очки») or the errands lands on the rule
 * itself; `?tab=` is the desk's (`deskRouteFor`) and means nothing here.
 * The director and the secretary (D-104); the layout lets nobody else in.
 */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ focus?: string | string[] }> }) {
  const { focus } = await searchParams;
  // the layout renders in parallel and redirects on its own; this only needs the role
  const profile = await profileOrLogin();
  // «Данные» and «Лаборатория» are the developers' tools (D-158): a client never sees their rows
  const [devTools, lab] = await Promise.all([deskDevTools(), labOpen(profile)]);
  const aimed = parseCompanyFocus(focus);
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-36">
      <PageHead title="Компания" />
      {/* keyed by the focus: a link to another place from inside the list opens that one */}
      <CompanyScreen key={aimed ?? "top"} director={profile.role === "director"} devTools={devTools} lab={lab} focus={aimed} />
    </main>
  );
}
