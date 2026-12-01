"use client";

import { usePushTest } from "@/components/push/usePushTest";
import { Row } from "@/components/ui/Row";
import { BellIcon, PulseIcon } from "@/components/profile/icons";
import { usePushSwitch } from "@/components/profile/usePushSwitch";
import { toast } from "@/components/ui/Toast";
import { pushPlatform, type PushState } from "@/lib/push/client";
import { pushBlocker } from "@/lib/push/words";

const LABEL: Record<PushState, string> = {
  granted: "включены",
  denied: "запрещены в браузере",
  default: "включить",
  unsupported: "браузер не умеет",
  no_keys: "не настроены",
};

const TONE_COLOR = { ok: "var(--ok)", warn: "var(--danger)", muted: undefined } as const;

/**
 * The profile's row of the push channel (D-114): where push stands for this browser, one tap to
 * switch it on. The director's row leads to his own rules (/profile/notifications), where his
 * devices and «Проверить уведомления» are; nobody else has rules — the system decides for them.
 * A real test push is a step of «Проверить телефон» right under this row (D-190), so the profile
 * says «уведомления» once (D-244); a computer has no such row, and there the test stays here.
 */
export function NotificationsRow({ director = false }: { director?: boolean }) {
  const { state, busy, enable: switchOn } = usePushSwitch();
  const test = usePushTest();

  const canEnable = state === "default";
  // read with the state, after the first paint: the server knows nothing of the device
  const computer = state !== null && pushPlatform().platform === "other";

  const enable = async () => {
    if (!canEnable) {
      const blocker = state ? pushBlocker(state, pushPlatform()) : null;
      if (blocker) toast(blocker);
      return;
    }
    await switchOn();
  };

  const value = state ? LABEL[state] : "";
  const valueColor = state === "granted" ? "var(--ok)" : state === "denied" ? "var(--danger)" : undefined;

  return (
    <>
      {/* the director always reaches his rules; the screen itself switches this device on */}
      {director ? (
        <Row icon={<BellIcon />} title="Уведомления" value={value} valueColor={valueColor} href="/profile/notifications" />
      ) : (
        <Row
          icon={<BellIcon />}
          title="Уведомления"
          tone={state === "denied" ? "danger" : "accent"}
          value={value}
          valueColor={valueColor}
          busy={busy}
          disabled={state !== "default" && state !== "denied" && state !== "unsupported"}
          onClick={() => void enable()}
        />
      )}
      {state === "granted" && computer && !director ? (
        <Row
          icon={<PulseIcon />}
          title="Проверить уведомления"
          value={test.verdict?.text ?? "прислать пробное"}
          valueColor={test.verdict ? TONE_COLOR[test.verdict.tone] : undefined}
          busy={false}
          disabled={test.busy}
          onClick={() => void test.run()}
        />
      ) : null}
    </>
  );
}
