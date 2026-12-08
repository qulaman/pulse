"use client";

import { useSetup } from "@/components/setup/useSetup";

/**
 * Whether a push reaches this phone, as the home dashboard needs to know it (D-264) — read where
 * the line «Настроить телефон» reads it (`useSetup`, D-190), so the two never disagree.
 *   on       the phone is subscribed and the server knows it: «я позову» is true
 *   off      it is not: the home puts the line about the phone right under the words on top (the
 *            line draws itself only while it has something to say) and promises nothing it cannot keep
 *   unknown  not read yet: the home stays as it is
 */
export type Notifications = "on" | "off" | "unknown";

export function useNotifications(): Notifications {
  const setup = useSetup();
  if (!setup) return "unknown";
  const push = setup.steps.find((step) => step.id === "push");
  if (!push || push.state === "checking") return "unknown";
  return push.state === "done" ? "on" : "off";
}
