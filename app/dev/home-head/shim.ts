import type { Me } from "@/lib/tasks/query-core";

/**
 * The sandbox's network (dev only). The blocks the head's home mounts as they are — the employee's
 * own work and day, «Эфир», the sheets — read by themselves, and nobody is signed in here: a read
 * would come back empty over what the sandbox has put into the query cache, and a write must never
 * reach the database. So the browser answers them itself:
 *  - who is signed in — the fixture's head; the people and the departments — the fixture's own;
 *  - his own day's report (`my_daily_report`) — the one the sandbox was opened with, or none;
 *  - the tasks and the announcements — never answered: the cache the sandbox filled stays as it is;
 *  - any other read — no rows; any write, any function, any other API call — an empty «ok»;
 *  - «Делегировать» (`/api/tasks/:id/delegate`) — «ok», and the page is told (`home-head:delegated`):
 *    the sandbox makes the subtask the server would make.
 * Everything that is not the app's API or PostgREST (the page's chunks, the dev server) goes on.
 */
type Row = { id: string };

export function shimNetwork({ me, people, departments, report = null }: { me: Me; people: readonly Row[]; departments: readonly Row[]; report?: unknown }): void {
  const scope = window as unknown as { __homeHeadShim?: boolean };
  if (scope.__homeHeadShim) return;
  scope.__homeHeadShim = true;
  const real = window.fetch.bind(window);
  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
  const never = () => new Promise<Response>(() => {});

  /** A table read: one row when the caller asked for one (`.single()`), the rows otherwise. */
  const rowsOf = (rows: readonly Row[], url: URL, accept: string): Response => {
    if (!accept.includes("vnd.pgrst.object")) return json(rows);
    const id = (url.searchParams.get("id") ?? "").replace(/^eq\./, "");
    const one = rows.find((row) => row.id === id);
    return one ? json(one) : json({ code: "PGRST116", details: "The result contains 0 rows", hint: null, message: "no rows" }, 406);
  };

  window.fetch = async (input, init) => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request ? request.url : String(input), window.location.origin);
    const path = url.pathname;
    const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
    const reads = method === "GET" || method === "HEAD";
    if (url.origin === window.location.origin && path.startsWith("/api/")) {
      if (path === "/api/me") return json({ profile: me });
      // the build's own version check is the page's, not the screen's
      if (path === "/api/version") return real(input, init);
      const delegated = /^\/api\/tasks\/([^/]+)\/delegate$/.exec(path);
      if (delegated && method === "POST") {
        const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { assignee_id?: string };
        window.dispatchEvent(new CustomEvent("home-head:delegated", { detail: { taskId: delegated[1], assigneeId: body.assignee_id ?? "" } }));
      }
      return json({});
    }
    if (path.startsWith("/auth/v1/")) return json({});
    if (path.startsWith("/storage/v1/")) return json({});
    if (path === "/rest/v1/rpc/my_daily_report") return json(report);
    if (path.startsWith("/rest/v1/rpc/")) return json(null);
    if (path.startsWith("/rest/v1/")) {
      if (!reads) return json([], 201);
      const table = path.slice("/rest/v1/".length);
      const accept = new Headers(init?.headers ?? request?.headers).get("accept") ?? "";
      if (table === "profiles") return rowsOf(people, url, accept);
      if (table === "departments") return rowsOf(departments, url, accept);
      // what the sandbox has put into the cache is not read over
      if (table === "tasks" || table === "announcements") return method === "HEAD" ? new Response(null, { status: 200, headers: { "content-range": "*/0" } }) : never();
      return json([]);
    }
    return real(input, init);
  };
}
