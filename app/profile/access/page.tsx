import { AccessRows } from "@/components/profile/AccessRows";
import { PageHead } from "@/components/ui/PageHead";

/** Профиль → «Вход и устройства» (D-244): the password and the person's other sign-ins (D-135). */
export default function AccessPage() {
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-36 pt-5">
      <PageHead back={{ href: "/profile", label: "Профиль" }} title="Вход и устройства" sub="Пароль, вход на втором устройстве и выход с остальных." />
      <AccessRows />
    </main>
  );
}
