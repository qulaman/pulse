import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { LAG_COOKIE } from "../world";

/**
 * The task's layout of the sandbox. The real one (`TabShell`) reads the session before it answers;
 * this one waits as long as the cookie says, so the move can be watched over a slow answer too.
 */
export default async function SandboxTaskLayout({ children }: { children: ReactNode }) {
  const lag = Math.min(5_000, Number((await cookies()).get(LAG_COOKIE)?.value) || 0);
  if (lag > 0) await new Promise((resolve) => setTimeout(resolve, lag));
  return children;
}
