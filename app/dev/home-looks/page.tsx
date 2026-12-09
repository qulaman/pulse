import { Looks } from "./Looks";

/**
 * /dev/home-looks — the two looks of the home dashboard (`kit/look`) side by side: «как сейчас» on
 * the left, the calm one on the right, the same made-up day in both, two phones a look — the first
 * screen and the screen under it (the looks part below the top of a home). A page for a wide monitor.
 *   ?who=employee|head — whose screen (the employee's by default);
 *   &case=mix|busy|soon|new|empty (employee) or own|overdue|decisions|quiet (head) — that pair alone;
 *   &w=412 — the width of a phone (393 by default);
 *   &due=90s|50m — passed on to the employee's phones: the last hour of a deadline in both looks.
 * Every phone is the ordinary sandbox (/dev/home, /dev/home-head) in a frame; the four of a day scroll as one.
 * Nothing is read from the database or written to it. Dev only.
 */
export default async function HomeLooksPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  return <Looks who={params.who === "head" ? "head" : "employee"} only={params.case ?? null} width={params.w === "412" ? 412 : 393} due={params.due ?? null} />;
}
