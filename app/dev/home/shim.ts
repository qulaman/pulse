import { staysWithDoer } from "@/lib/tasks/chain";
import type { TaskStatus } from "@/lib/tasks/status-text";

import { BOSS_ID, type HomeDay, type Row } from "./fixtures";

/**
 * The sandbox's network (D-264): `window.fetch` answered in the browser from the made-up day, so the
 * screen's own hooks of `lib/` run as they are and NOTHING reaches the database — neither a read nor
 * a write. A write is recorded (`calls`) and kept in the day, as the server would keep it: the next
 * read of the board sees «Принял». Everything that is not the app's API or PostgREST (the page's own
 * chunks, the dev server's sockets) goes to the real `fetch`.
 */
export type ShimCall = { method: string; path: string; body: unknown };

export type Shim = {
  calls: ShimCall[];
  /** no network from now on: every call the shim would answer fails as a dead network does */
  setOffline: (offline: boolean) => void;
  /** the reads of the orders answer with the server's error (or stop doing so) */
  setFailing: (failing: boolean) => void;
  restore: () => void;
};

type Answer = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

declare global {
  interface Window {
    __homeRealFetch?: typeof fetch;
    __homeAnswer?: Answer | null;
  }
}

/**
 * The gate stands in `window.fetch` from the moment this module is evaluated — before the page
 * hydrates, so before anything creates the Supabase client: that client keeps the `fetch` it found
 * when it was made, and one made first would talk to the real project past the sandbox. While no day
 * is installed the gate lets everything through. The sandbox is opened by a full page load.
 */
if (typeof window !== "undefined" && !window.__homeRealFetch) {
  const real = window.fetch.bind(window);
  window.__homeRealFetch = real;
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => (window.__homeAnswer ? window.__homeAnswer(input, init) : real(input, init));
}

/** The doer's board as `DOER_BOARD_FILTER` reads it: on the board, or accepted by the head with the order above open (D-269). */
const onDoerBoard = (row: Row) => staysWithDoer({ status: row.status as TaskStatus, above_status: (row.above_status ?? null) as TaskStatus | null, above_lane: (row.above_lane ?? null) as string | null });

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/** The few PostgREST filters the home screen's reads use: `eq`, `neq`, `in`, `is.null`, `gt(e)`, `lt(e)`. */
function passes(row: Row, column: string, filter: string): boolean {
  if (!(column in row)) return true;
  const value = row[column];
  const [op, ...rest] = filter.split(".");
  const arg = rest.join(".");
  switch (op) {
    case "eq":
      return String(value) === arg;
    case "neq":
      return String(value) !== arg;
    case "in":
      return arg
        .replace(/^\(|\)$/g, "")
        .split(",")
        .map((item) => item.replace(/^"|"$/g, ""))
        .includes(String(value));
    case "is":
      return arg === "null" ? value === null || value === undefined : String(value) === arg;
    case "gt":
      return String(value) > arg;
    case "gte":
      return String(value) >= arg;
    case "lt":
      return String(value) < arg;
    case "lte":
      return String(value) <= arg;
    default:
      return true;
  }
}

const RESERVED = new Set(["select", "order", "limit", "offset", "or", "and", "on_conflict", "columns"]);

function filtered(rows: Row[], params: URLSearchParams): Row[] {
  let out = rows;
  for (const [column, filter] of params) {
    if (RESERVED.has(column) || column.includes(".")) continue;
    out = out.filter((row) => passes(row, column, filter));
  }
  return out;
}

/** The tab's badge rule (`myMoveFilter`): new, returned, or in work past the deadline. */
function awaitsMove(row: Row, now: number): boolean {
  if (row.status === "sent" || row.status === "rework") return true;
  return (row.status === "accepted" || row.status === "in_progress") && typeof row.deadline === "string" && new Date(row.deadline).getTime() < now;
}

export function installShim(
  day: HomeDay,
  { hang = false, fail = false, push = false, slow = 0 }: { hang?: boolean; fail?: boolean; push?: boolean; /** ms the reads of the orders take */ slow?: number } = {},
): Shim {
  const real = window.__homeRealFetch ?? window.fetch;
  const calls: ShimCall[] = [];
  let offline = false;
  let failing = fail;
  const stamp = () => new Date().toISOString();
  const taskOf = (id: string) => day.tasks.find((row) => row.id === id);

  const rest = (table: string, method: string, params: URLSearchParams, body: unknown, accept: string): Response | Promise<Response> => {
    const single = accept.includes("vnd.pgrst.object");
    const answer = (rows: Row[]) => {
      if (!single) return json(rows);
      return rows[0] ? json(rows[0]) : json({ code: "PGRST116", details: "The result contains 0 rows", hint: null, message: "JSON object requested, multiple (or no) rows returned" }, 406);
    };
    if (method !== "GET" && method !== "HEAD") {
      // a write: kept in the day where the screen reads it back, and answered as PostgREST does
      if (table === "announcement_acks" && body && typeof body === "object") {
        const ack = body as { announcement_id?: string; user_id?: string };
        const item = day.announcements.find((row) => row.id === ack.announcement_id);
        if (item) (item.acks as Row[]).push({ user_id: ack.user_id, created_at: stamp(), user: { full_name: day.me.fullName } });
      }
      return json([], 201);
    }
    switch (table) {
      case "tasks": {
        const select = params.get("select") ?? "";
        // the board of a screen that is «loading» never answers
        if (hang) return new Promise<Response>(() => {});
        // the board of a screen whose read «failed» is answered as a broken server answers
        if (failing) return json({ code: "XX000", details: null, hint: null, message: "sandbox: the read failed" }, 500);
        if (method === "HEAD") {
          const count = day.tasks.filter((row) => awaitsMove(row, Date.now())).length;
          return new Response(null, { status: 200, headers: { "content-range": `*/${count}` } });
        }
        // a head's department: the rows that are not the head's own
        if ((params.get("assignee_id") ?? "").startsWith("neq.") || params.has("delegated_from") || params.has("department_id")) return answer(filtered(day.subtasks, params));
        if (params.has("id")) return answer(filtered([...day.tasks, ...day.subtasks], params));
        const rows = filtered(day.tasks, params);
        const read = answer(select.includes("notes:task_messages") ? rows.filter(onDoerBoard) : rows);
        // the server answers late (`slow`): the phone's copy stands until it does
        return slow > 0 ? new Promise<Response>((done) => setTimeout(() => done(read), slow)) : read;
      }
      case "task_messages": {
        const rows = filtered(day.threads, params);
        const desc = (params.get("order") ?? "").includes("desc");
        return answer([...rows].sort((a, b) => (desc ? Number(b.seq) - Number(a.seq) : Number(a.seq) - Number(b.seq))));
      }
      case "task_reads": {
        const task = taskOf((params.get("task_id") ?? "").replace(/^eq\./, ""));
        return answer(((task?.reads as Row[] | undefined) ?? []).slice(0, 1));
      }
      case "announcements":
        return answer(day.announcements);
      case "events":
        return answer(day.events);
      case "companies":
        return answer([{ id: day.me.companyId, settings: day.settings }]);
      case "profiles":
        return answer(filtered(day.people, params));
      case "departments":
        return answer(day.departments);
      case "point_balances":
        return answer([{ user_id: day.me.userId, balance: day.balance }]);
      case "push_subscriptions":
        // this phone's own row: known to the server and the last push went through — or no row at all
        return answer(push ? [{ enabled: true, last_ok_at: stamp(), last_error_at: null }] : []);
      default:
        return answer([]);
    }
  };

  const rpc = (name: string, body: unknown): Response => {
    const args = (body ?? {}) as Record<string, unknown>;
    switch (name) {
      case "my_daily_report":
        return json(day.report);
      case "respond_event": {
        const event = day.events.find((row) => row.id === args.p_event);
        const mine = (event?.participants as Row[] | undefined)?.find((person) => person.user_id === day.me.userId);
        if (mine) Object.assign(mine, { status: args.p_status, reason: args.p_reason ?? null, responded_at: stamp() });
        return json(null);
      }
      case "mark_thread_read": {
        const task = taskOf(String(args.task_id));
        if (task) task.reads = [{ last_seq: Number(args.seq) }];
        return json(null);
      }
      case "departments_overview":
      case "fn_rating":
      case "push_health":
      case "my_daily_report_history":
        return json([]);
      default:
        return json(null);
    }
  };

  const api = (path: string, method: string, body: unknown): Response => {
    if (path === "/api/me") return json({ profile: day.me });
    if (method === "GET") return path.startsWith("/api/voice/") ? json({ error: "sandbox" }, 404) : json({});
    const args = (body ?? {}) as Record<string, unknown>;
    const moved = /^\/api\/tasks\/([^/]+)\/([a-z-]+)$/.exec(path);
    const task = moved ? taskOf(moved[1]) : undefined;
    if (moved && task) {
      const [, , door] = moved;
      if (door === "transition" && typeof args.to_status === "string") {
        const to = args.to_status;
        Object.assign(task, { status: to, updated_at: stamp() });
        if (to === "accepted" && !task.accepted_at) task.accepted_at = stamp();
        if (to === "pending_review") {
          task.completed_at = stamp();
          day.report.tasks = [...day.report.tasks, { id: task.id, title: task.title, status: to, completed_at: task.completed_at, closed_at: null, on_time: true }];
        }
      }
      if (door === "deadline-request" && typeof args.proposed_iso === "string") {
        // «Нужно больше времени»: the request is a note of the thread the board reads; a new order is taken by it
        task.notes = [{ id: `note-${calls.length}`, content: args.words ?? null, meta: { time_request: true, proposed_deadline: args.proposed_iso, words: args.words ?? null }, created_at: stamp(), sender_id: day.me.userId }, ...((task.notes as Row[]) ?? [])];
        if (task.status === "sent") Object.assign(task, { status: "accepted", accepted_at: stamp() });
      }
      if (door === "delegate") task.updated_at = stamp();
    }
    if (path === "/api/daily-report") {
      const now = stamp();
      day.report.report = {
        id: "5e0000r1",
        user_id: day.me.userId,
        report_date: day.report.date,
        status: "submitted",
        arrived_at: args.arrived_at ?? null,
        left_at: args.left_at ?? null,
        summary: args.summary ?? "",
        tasks: day.report.tasks,
        submitted_at: now,
        updated_at: now,
        points: 1,
      };
      return json({ report: day.report.report, points_awarded: 1 });
    }
    return json({});
  };

  const answer: Answer = async (input, init) => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request ? request.url : String(input), window.location.href);
    const path = url.pathname;
    const isApi = url.origin === window.location.origin && path.startsWith("/api/") && !path.startsWith("/api/auth/");
    const isRest = path.startsWith("/rest/v1/");
    const isAuth = path.startsWith("/auth/v1/");
    if (!isApi && !isRest && !isAuth) return real(input, init);
    const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers ?? request?.headers);
    let body: unknown = null;
    const raw = init?.body ?? (request && method !== "GET" && method !== "HEAD" ? await request.clone().text() : null);
    if (typeof raw === "string" && raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }
    if (method !== "GET" && method !== "HEAD") calls.push({ method, path, body });
    // a dead network: the browser's own failure, as `isNetworkError` reads it
    if (offline) throw new TypeError("Failed to fetch");
    // nobody is signed in here, and nobody is signed out
    if (isAuth) return json({});
    if (isApi) return api(path, method, body);
    if (path.startsWith("/rest/v1/rpc/")) return rpc(path.slice("/rest/v1/rpc/".length), body);
    return rest(path.slice("/rest/v1/".length), method, url.searchParams, body, headers.get("accept") ?? "");
  };

  window.__homeAnswer = answer;

  return {
    calls,
    setOffline: (next) => {
      offline = next;
    },
    setFailing: (next) => {
      failing = next;
    },
    restore: () => {
      if (window.__homeAnswer === answer) window.__homeAnswer = null;
    },
  };
}

/** The person's own hand-in as it lands from their other phone, for the sandbox's «события»: the order in hand that today asks for first. */
export function handInNext(day: HomeDay): Row | null {
  const inHand = day.tasks.filter((row) => row.status === "accepted" || row.status === "rework");
  const task = inHand.filter((row) => typeof row.deadline === "string").sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)))[0] ?? inHand[0];
  if (!task) return null;
  Object.assign(task, { status: "pending_review", completed_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  return task;
}

/** Points awarded to the person, as the day's balance has them after the socket's word. */
export function awardPoints(day: HomeDay, amount: number): void {
  Object.assign(day, { balance: day.balance + amount });
}

/** What the director's side does to the day, for the sandbox's «события»: each returns the changed row. */
export const fromDirector = {
  rework: (day: HomeDay): Row | null => {
    const task = day.tasks.find((row) => row.status === "pending_review") ?? day.tasks.find((row) => row.status === "accepted");
    if (!task) return null;
    Object.assign(task, { status: "rework", updated_at: new Date().toISOString(), notes: [{ id: `note-r-${Date.now()}`, content: "Переделай: не хватает подписи и печати.", meta: { rework_comment: true }, created_at: new Date().toISOString(), sender_id: BOSS_ID }] });
    return task;
  },
  approve: (day: HomeDay): Row | null => {
    const task = day.tasks.find((row) => row.status === "pending_review");
    if (!task) return null;
    Object.assign(task, { status: "done", closed_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    return task;
  },
  revoke: (day: HomeDay): Row | null => {
    const task = day.tasks.find((row) => row.status === "accepted" || row.status === "sent");
    if (!task) return null;
    Object.assign(task, { status: "revoked", closed_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    return task;
  },
  moveDeadline: (day: HomeDay): Row | null => {
    const task = day.tasks.find((row) => (row.status === "accepted" || row.status === "rework") && typeof row.deadline === "string");
    if (!task) return null;
    task.deadline = new Date(new Date(String(task.deadline)).getTime() + 3 * 3_600_000 + (new Date(String(task.deadline)).getTime() < Date.now() ? 6 * 3_600_000 : 0)).toISOString();
    task.updated_at = new Date().toISOString();
    return task;
  },
  /** the director accepts the order above the person's accepted work: the chain closes (D-269) */
  closeAbove: (day: HomeDay): Row | null => moveAbove(day, null),
  /** the director sends the order above back to the person's head (D-269) */
  returnAbove: (day: HomeDay): Row | null => moveAbove(day, "rework"),
};

/** The order above the person's accepted work moves; the database writes it on that work in the same transaction (D-269). */
function moveAbove(day: HomeDay, to: string | null): Row | null {
  const task = day.tasks.find((row) => row.status === "done" && onDoerBoard(row));
  if (!task) return null;
  Object.assign(task, { above_status: to, above_lane: to === null ? null : task.above_lane, updated_at: new Date().toISOString() });
  return task;
}

/** What the person's head does (D-222, D-269): accepts the work handed in while the order above waits for the director. */
export const fromHead = {
  accept: (day: HomeDay): Row | null => {
    const task = day.tasks.find((row) => row.status === "pending_review" && row.department_id);
    if (!task) return null;
    const now = new Date().toISOString();
    // one write: the status and where the order above stands (`transition_task`, D-269)
    Object.assign(task, { status: "done", closed_at: now, updated_at: now, above_status: "pending_review", above_lane: "director" });
    return task;
  },
};

/**
 * The person hands in a returned order from their other phone: one transaction, two writes of the row
 * (rework → accepted → pending_review), as the socket brings them. Returns both states, in order.
 */
export function handInReturned(day: HomeDay): [Row, Row] | null {
  const task = day.tasks.find((row) => row.status === "rework");
  if (!task) return null;
  const now = new Date().toISOString();
  const first = { ...task, status: "accepted", updated_at: now };
  Object.assign(task, { status: "pending_review", completed_at: now, updated_at: now });
  return [first, { ...task }];
}
