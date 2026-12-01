"use client";

import { useSyncExternalStore } from "react";

import { usePlatform } from "@/components/profile/HapticsChoice";
import { SoundIcon } from "@/components/profile/icons";
import { useIosHapticMode } from "@/components/ui/HapticSwitch";
import { Row } from "@/components/ui/Row";
import { hapticsOn, iosHapticPicked, subscribeHaptics } from "@/lib/haptics";
import { soundOn, subscribeSound } from "@/lib/sound";

/**
 * «Звук и вибрация» (D-244): one row of the profile for what this device does under the finger —
 * the sounds of the person's own actions (D-204) and the tick of a tap (D-147). The switches and,
 * on an iPhone, the way its tick is carried (D-193) are one tap away on `/profile/sound`; the row
 * says where they stand. An iPhone ticks only after the person has picked a way, so until then the
 * row says «выбрать» in the accent.
 */
export function SoundHapticsRow() {
  const sound = useSyncExternalStore(subscribeSound, soundOn, () => true);
  const haptics = useSyncExternalStore(subscribeHaptics, hapticsOn, () => true);
  const picked = useSyncExternalStore(subscribeHaptics, iosHapticPicked, () => true);
  const mode = useIosHapticMode();
  const platform = usePlatform();

  const choose = platform === "ios" && haptics && !picked;
  const ticks = haptics && (platform === "android" || (platform === "ios" && picked && mode !== "off"));
  // the server and the first frame know nothing of the device: the value comes in with it
  const value =
    platform === null
      ? ""
      : choose
        ? "выбрать"
        : platform === "none"
          ? sound
            ? "звук включён"
            : "звук выключен"
          : sound && ticks
            ? "включены"
            : sound
              ? "только звук"
              : ticks
                ? "только вибрация"
                : "выключены";

  return <Row icon={<SoundIcon />} title="Звук и вибрация" value={value} valueColor={choose ? "var(--accent)" : undefined} href="/profile/sound" />;
}
