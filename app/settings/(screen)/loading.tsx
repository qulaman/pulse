import { CompanyBonesForRole } from "@/components/settings/CompanyScreen";
import { PageHead } from "@/components/ui/PageHead";

/** Route skeleton: the list as it stands while its settings load — nothing shifts (D-122). */
export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-36">
      <PageHead title="Компания" />
      <CompanyBonesForRole />
    </main>
  );
}
