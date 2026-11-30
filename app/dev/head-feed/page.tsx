"use client";

import FeedPage from "@/app/(employee)/feed/page";

/**
 * /dev/head-feed — the real Лента (`app/(employee)/feed/page.tsx`) outside its shell, for a head of
 * a department (D-222): who the reader is, the people, the departments and the tasks come from the
 * network, so the check that drives this page answers them itself (Playwright `page.route`: `/api/me`,
 * `rest/v1/*`, `/api/voice/*`) — nothing is read from or written to a real database. Dev only.
 */
export default function HeadFeedSandbox() {
  return (
    <div className="app-shell flex min-h-dvh flex-col">
      <FeedPage />
    </div>
  );
}
