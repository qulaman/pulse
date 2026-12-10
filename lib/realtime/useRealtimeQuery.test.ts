import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Status = "SUBSCRIBED" | "CHANNEL_ERROR" | "TIMED_OUT" | "CLOSED";

/** The fake socket: each join keeps its change handler and its status callback. */
const joins: { name: string; filter?: string; change: (payload: unknown) => void; status: (status: Status) => void }[] = [];
const removed: string[] = [];

vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabase: () => ({
    auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) },
    realtime: { setAuth: async () => {}, isConnected: () => true },
    channel: (name: string) => {
      const join: (typeof joins)[number] = { name, change: () => {}, status: () => {} };
      const channel = {
        state: "joined",
        on: (_type: string, options: { filter?: string }, change: (payload: unknown) => void) => {
          join.filter = options.filter;
          join.change = change;
          return channel;
        },
        subscribe: (status: (status: Status) => void) => {
          join.status = status;
          joins.push(join);
          return channel;
        },
      };
      return channel;
    },
    removeChannel: async (channel: unknown) => {
      void channel;
      removed.push("x");
    },
  }),
}));

const handlers = new Map<string, () => void>();
const target = { addEventListener: (type: string, handler: () => void) => handlers.set(type, handler), removeEventListener: (type: string) => handlers.delete(type) };

const { acquire, registerDeleteJudge, registerUpdateFold } = await import("./useRealtimeQuery");

/** Lets the getSession → setAuth → join chain run. */
const settle = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

let topicNo = 0;

describe("a channel's reads around a (re)subscribe (D-255)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    joins.length = 0;
    handlers.clear();
    vi.stubGlobal("document", { ...target, visibilityState: "visible" });
    vi.stubGlobal("window", target);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const listen = (table = "errands") => {
    const onResync = vi.fn();
    const onEvent = vi.fn();
    const leave = acquire(`t${++topicNo}`, { table, filter: "company_id=eq.c1", event: "*" }, { onEvent, onResync, client: new QueryClient() });
    return { onResync, onEvent, leave };
  };

  it("a join reads once, after the settle", async () => {
    const { onResync, leave } = listen();
    await settle();
    expect(joins).toHaveLength(1);
    expect(joins[0]!.filter).toBe("company_id=eq.c1");
    joins[0]!.status("SUBSCRIBED");
    vi.advanceTimersByTime(2_499);
    expect(onResync).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onResync).toHaveBeenCalledTimes(1);
    leave();
  });

  it("a return to the app reads once — after the new join settles, not at once and again", async () => {
    const { onResync, leave } = listen();
    await settle();
    joins[0]!.status("SUBSCRIBED");
    vi.advanceTimersByTime(2_500);
    onResync.mockClear();

    handlers.get("online")!();
    await settle();
    expect(onResync).not.toHaveBeenCalled();
    expect(joins).toHaveLength(2);
    joins[1]!.status("SUBSCRIBED");
    vi.advanceTimersByTime(2_500);
    expect(onResync).toHaveBeenCalledTimes(1);
    // the fallback does not read a second time
    vi.advanceTimersByTime(10_000);
    expect(onResync).toHaveBeenCalledTimes(1);
    leave();
  });

  it("back after a long stay away: the screen reads at once, then once more after the new join settles (D-255)", async () => {
    const doc = { ...target, visibilityState: "visible" };
    vi.stubGlobal("document", doc);
    const { onResync, leave } = listen();
    await settle();
    joins[0]!.status("SUBSCRIBED");
    vi.advanceTimersByTime(2_500);
    onResync.mockClear();

    doc.visibilityState = "hidden";
    handlers.get("visibilitychange")!();
    vi.advanceTimersByTime(5 * 60_000);
    doc.visibilityState = "visible";
    handlers.get("visibilitychange")!();
    // at once, before any socket answers
    expect(onResync).toHaveBeenCalledTimes(1);
    await settle();
    joins.at(-1)!.status("SUBSCRIBED");
    vi.advanceTimersByTime(2_500);
    expect(onResync).toHaveBeenCalledTimes(2);
    // no fallback read on top
    vi.advanceTimersByTime(10_000);
    expect(onResync).toHaveBeenCalledTimes(2);
    leave();
  });

  it("back after a short stay with the socket gone: only the settle read, no read at once", async () => {
    const doc = { ...target, visibilityState: "visible" };
    vi.stubGlobal("document", doc);
    const { onResync, leave } = listen();
    await settle();
    joins[0]!.status("SUBSCRIBED");
    vi.advanceTimersByTime(2_500);
    onResync.mockClear();

    doc.visibilityState = "hidden";
    handlers.get("visibilitychange")!();
    vi.advanceTimersByTime(20_000);
    doc.visibilityState = "visible";
    handlers.get("visibilitychange")!();
    expect(onResync).not.toHaveBeenCalled();
    await settle();
    joins.at(-1)!.status("SUBSCRIBED");
    vi.advanceTimersByTime(2_500);
    expect(onResync).toHaveBeenCalledTimes(1);
    leave();
  });

  it("a socket that does not come back: the read goes anyway — at once on an error, or after the fallback", async () => {
    const first = listen();
    await settle();
    first.onResync.mockClear();
    handlers.get("online")!();
    await settle();
    joins.at(-1)!.status("CHANNEL_ERROR");
    expect(first.onResync).toHaveBeenCalledTimes(1);
    first.leave();
    vi.advanceTimersByTime(60_000);

    const second = listen();
    await settle();
    handlers.get("online")!();
    await settle();
    vi.advanceTimersByTime(5_999);
    expect(second.onResync).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(second.onResync).toHaveBeenCalledTimes(1);
    second.leave();
  });

  it("a delete of a row nobody here holds reaches no listener (D-255)", async () => {
    registerDeleteJudge("tasks", (_client, id) => id === "held");
    const { onEvent, leave } = listen("tasks");
    await settle();
    joins[0]!.change({ eventType: "DELETE", old: { id: "elsewhere" } });
    expect(onEvent).not.toHaveBeenCalled();
    joins[0]!.change({ eventType: "DELETE", old: { id: "held" } });
    joins[0]!.change({ eventType: "UPDATE", new: { id: "x" }, old: {} });
    expect(onEvent).toHaveBeenCalledTimes(2);
    leave();
  });

  it("a table that folds hands a row written twice by one transaction on once, as it ended up (М-3)", async () => {
    registerUpdateFold("folded_rows");
    const { onEvent, leave } = listen("folded_rows");
    await settle();
    joins.at(-1)!.change({ eventType: "UPDATE", new: { id: "t1", status: "accepted" }, old: {} });
    joins.at(-1)!.change({ eventType: "UPDATE", new: { id: "t1", status: "pending_review" }, old: {} });
    expect(onEvent).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent.mock.calls[0]![0]).toMatchObject({ new: { status: "pending_review" } });
    leave();
  });

  it("a figure with no rows to tell by hears every delete; the other listeners only the held ones (D-255)", async () => {
    registerDeleteJudge("tasks", (_client, id) => id === "held");
    const topic = `t${++topicNo}`;
    const list = vi.fn();
    const figures = vi.fn();
    const client = new QueryClient();
    const leaveList = acquire(topic, { table: "tasks", filter: undefined, event: "DELETE" }, { onEvent: list, onResync: vi.fn(), client });
    const leaveFigures = acquire(topic, { table: "tasks", filter: undefined, event: "DELETE" }, { onEvent: figures, onResync: vi.fn(), client, everyDelete: true });
    await settle();
    joins.at(-1)!.change({ eventType: "DELETE", old: { id: "elsewhere" } });
    expect(list).not.toHaveBeenCalled();
    expect(figures).toHaveBeenCalledTimes(1);
    joins.at(-1)!.change({ eventType: "DELETE", old: { id: "held" } });
    expect(list).toHaveBeenCalledTimes(1);
    expect(figures).toHaveBeenCalledTimes(2);
    leaveList();
    leaveFigures();
  });
});
