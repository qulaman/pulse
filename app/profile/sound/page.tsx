import { HapticsChoice } from "@/components/profile/HapticsChoice";
import { SoundRow } from "@/components/profile/SoundRow";
import { PageHead } from "@/components/ui/PageHead";

/**
 * Профиль → «Звук и вибрация» (D-244): the sounds of the person's own actions (D-204), the tick of
 * a tap, and on an iPhone the way that tick is carried — chosen by the person here, not in «Лаб»,
 * which a client's people never see (D-158, D-193). Kept by the device, not by the account.
 */
export default function SoundPage() {
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-36 pt-5">
      <PageHead
        back={{ href: "/profile", label: "Профиль" }}
        title="Звук и вибрация"
        sub="Звук ваших действий и короткий щелчок под пальцем. Настраивается на каждом устройстве отдельно."
      />
      <HapticsChoice lead={<SoundRow />} />
    </main>
  );
}
