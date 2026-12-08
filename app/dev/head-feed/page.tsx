"use client";

import FeedPage from "@/app/(employee)/feed/page";

/**
 * /dev/head-feed — the real `/feed` (`app/(employee)/feed/page.tsx`) outside its shell: for a head of
 * a department it is the team's dashboard (`HeadHome`, D-264) with its own hooks. Who the reader is,
 * the people, the departments and the tasks come from the network, so the check that drives this page
 * answers them itself (`scripts/smoke-home-head.ts`, Playwright `page.route`: `/api/me`,
 * `rest/v1/*`) — nothing is read from or written to a real database. The made-up days of the same
 * screen, with no network to answer, are on `/dev/home-head`. Dev only.
 */
export default function HeadFeedSandbox() {
  return (
    <div className="app-shell flex min-h-dvh flex-col">
      <FeedPage />
    </div>
  );
}
