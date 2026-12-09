"use client";

import { Row, RowGroup } from "@/components/ui/Row";
import { ExitIcon } from "@/components/profile/icons";
import { useSignOut } from "@/components/profile/useSignOut";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";

/**
 * Signing out is one tap away from the tab bar, so it asks first: on a shared phone a
 * stray tap would cost the person their password. The action itself is the server
 * action from the page — the sheet only confirms it.
 */
export function SignOutRow({ action, userId, className = "" }: { action: () => Promise<void>; userId: string; className?: string }) {
  const { open, show, close, pending, held, deviceKept, form, submit, eraseAndLeave } = useSignOut(userId);

  return (
    <>
      <RowGroup className={className}>
        <Row icon={<ExitIcon />} title="Выйти" tone="danger" onClick={show} />
      </RowGroup>

      <Sheet open={open} onClose={() => !pending && close()} title="Выйти из аккаунта?">
        <p className="text-[16px] leading-[22px] text-muted">
          Задачи, сообщения и очки останутся на месте. Чтобы вернуться, понадобится код входа или пароль.
        </p>
        {held ? (
          // unsent recordings are not lost by a sign-out (principle 5): they wait for the person
          // to come back; on a shared phone they can be wiped instead (D-130 §9)
          <p className="mt-3 text-[16px] leading-[22px]" data-testid="signout-waiting">
            Ещё не отправлено: {held}. Отправлю сам, когда вы снова войдёте; другой человек на этом телефоне этого не увидит.
          </p>
        ) : null}
        {deviceKept ? (
          <p role="alert" className="mt-3 text-[15px] leading-[21px] text-warn" data-testid="signout-device-kept">
            {deviceKept}
          </p>
        ) : null}
        <form ref={form} action={action} onSubmit={submit} className="mt-4 flex flex-col gap-2">
          <Button block type="submit" variant="danger" loading={pending}>
            {held ? "Выйти, отправить потом" : "Выйти"}
          </Button>
          {held ? (
            <Button
              block
              variant="secondary"
              disabled={pending}
              onClick={eraseAndLeave}
            >
              Стереть и выйти
            </Button>
          ) : null}
          <Button block variant="ghost" disabled={pending} onClick={close}>
            Отмена
          </Button>
        </form>
      </Sheet>
    </>
  );
}
