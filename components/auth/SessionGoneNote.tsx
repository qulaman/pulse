"use client";

import { useEffect, useState } from "react";

import { readSessionGone, sessionGoneWords, type SessionGone } from "@/lib/session-gone";

/**
 * On the sign-in screen after a move met a dead sign-in (D-266): why the person is here, and that the
 * words they typed wait on the phone. Read after hydration — the server knows nothing of this tab.
 */
export function SessionGoneNote() {
  const [state, setState] = useState<SessionGone | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one read of the tab's own storage after hydration
    setState(readSessionGone());
  }, []);
  if (!state) return null;
  return (
    <p role="status" className="mt-6 text-[15px] leading-5 text-warn" data-testid="login-session-gone">
      {sessionGoneWords(state)}
    </p>
  );
}
