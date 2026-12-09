import { HOME_CASES, type HomeCase } from "../home/fixtures";
import { HomeSandbox } from "../home/HomeSandbox";
import { HEAD_HOME_CASES, type HeadHomeCase } from "../home-head/fixtures";
import { HomeHeadSandbox } from "../home-head/HomeHeadSandbox";

import { HomeSide } from "./HomeSide";

/**
 * /dev/home-task — the home dashboard and the screen of one of its tasks as two real routes, without
 * a sign-in and on made-up days: a tap on a card opens `/dev/home-task/<id>` (the app's own task page
 * over the sandbox's cache), «Назад» comes back. For the move between the two (the card growing
 * into the task's screen) and for what it costs.
 *   ?case=… — the employee's day of `/dev/home` (`mix` by default), `&role=manager` as there;
 *   ?who=head&case=… — a head's day of `/dev/home-head` (`own` by default);
 *   &look=calm — the calm look of the home (`kit/look`), as on those two sandboxes;
 *   the cookie `home_task_lag=<ms>` — how long the task's layout holds its answer, as the real one
 *   does while it reads the session.
 * Nothing is read from the database or written to it. Dev only.
 */
export default async function HomeTaskSandboxPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const look = params.look === "calm" ? "calm" : params.look === "glow" ? "glow" : undefined;
  if (params.who === "head") {
    const which = (HEAD_HOME_CASES as readonly string[]).includes(params.case ?? "") ? (params.case as HeadHomeCase) : "own";
    return (
      <HomeSide who="head">
        <HomeHeadSandbox which={which} bare points={params.points !== "0"} look={look} />
      </HomeSide>
    );
  }
  const which = (HOME_CASES as readonly string[]).includes(params.case ?? "") ? (params.case as HomeCase) : "mix";
  return (
    <HomeSide who="employee">
      <HomeSandbox which={which} bare role={params.role === "manager" ? "manager" : "employee"} skeleton={false} push={params.push === "on"} look={look} />
    </HomeSide>
  );
}
