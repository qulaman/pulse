import type { Metadata } from "next";

export const metadata: Metadata = { title: "Пульс — ТВ" };

/**
 * The kiosk: a layout of its own without a header, tab bar or voice button — nothing on the wall
 * is pressed (docs/FRONTEND.md «ТВ-режим»). The cursor is hidden: a mouse is plugged into the
 * mini-PC only while it is set up.
 *
 * Who may in — the `tv` role, and the director from a laptop — is checked by the page, not here:
 * a failure of a layout falls past the segment's own error page to the app's, which waits for a
 * click, while the page's failure lands on `app/tv/error.tsx`, which brings the wall back by itself.
 */
export default function TvLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-dvh overflow-hidden bg-bg" style={{ cursor: "none" }}>
      {children}
    </div>
  );
}
