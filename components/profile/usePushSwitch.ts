"use client";

import { useEffect, useState } from "react";

import { pushState, type PushState } from "@/lib/push/client";
import { enablePushAndSay } from "@/lib/push/enable";

/**
 * This browser's push (D-114), the phone's row and the desk's alike: where it stands — read after
 * the first paint, the server knows nothing of it — and `enable`, which asks the browser and says
 * how it went.
 */
export function usePushSwitch() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setState(pushState()), 0);
    return () => clearTimeout(timer);
  }, []);

  const enable = async () => {
    setBusy(true);
    try {
      const next = await enablePushAndSay();
      if (next) setState(next);
    } finally {
      setBusy(false);
    }
  };
  return { state, busy, enable };
}
