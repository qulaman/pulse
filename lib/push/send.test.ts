import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({
  env: {} as Record<string, string | undefined>,
  service: null as unknown,
  sent: [] as string[],
}));

vi.mock("@/lib/env", () => ({ getServerEnv: () => state.env }));
vi.mock("@/lib/supabase/service", () => ({ createServiceSupabase: () => state.service }));
vi.mock("web-push", () => ({
  default: {
    setVapidDetails: () => undefined,
    sendNotification: async (sub: { endpoint: string }) => {
      state.sent.push(sub.endpoint);
      return {};
    },
  },
}));

const { sweepDeliveries } = await import("./send");

const KEYS = { NEXT_PUBLIC_VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv", VAPID_SUBJECT: "mailto:x@example.com" };

function row(id: string, userId: string) {
  return {
    id,
    user_id: userId,
    company_id: "c1",
    task_id: null,
    attempts: 0,
    status: "queued",
    channel: "push",
    mode: "now",
    event_kind: "task_sent",
    category: "task",
    private: false,
    meta: { title: "Новая задача", body: "Ерлан, отчёт" },
    created_at: new Date().toISOString(),
    deliver_after: new Date().toISOString(),
    claimed_at: new Date().toISOString(),
  };
}

type Write = { table: string; payload: unknown; filters: [string, unknown][] };

/** A service client: the claim answers `rows` once, the devices read answers `subs`; writes are recorded. */
function fakeService(rows: unknown[], subs: { data: unknown[] | null; error: { message: string } | null }) {
  const writes: Write[] = [];
  let claimed = false;
  const writer = (table: string, payload: unknown) => {
    const write: Write = { table, payload, filters: [] };
    writes.push(write);
    const chain: Record<string, unknown> = {};
    for (const method of ["in", "eq"]) {
      chain[method] = (column: string, value: unknown) => {
        write.filters.push([`${method}:${column}`, value]);
        return chain;
      };
    }
    chain.then = (resolve: (value: unknown) => unknown) => resolve({ error: null });
    return chain;
  };
  const reader = () => {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "in", "eq", "order"]) chain[method] = () => chain;
    chain.then = (resolve: (value: unknown) => unknown) => resolve(subs);
    return chain;
  };
  return {
    writes,
    client: {
      rpc: async () => {
        const answer = claimed ? [] : rows;
        claimed = true;
        return { data: answer, error: null };
      },
      from: (table: string) => ({
        select: reader().select,
        update: (payload: unknown) => writer(table, payload),
        delete: () => writer(table, "delete"),
      }),
    },
  };
}

beforeEach(() => {
  state.env = { ...KEYS };
  state.sent = [];
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sweepDeliveries — a failed read of the devices is not «no devices»", () => {
  it("gives the claimed rows back with no attempt spent and fails no row", async () => {
    const fake = fakeService([row("d1", "u1"), row("d2", "u2")], { data: null, error: { message: "db timeout" } });
    state.service = fake.client;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(sweepDeliveries()).rejects.toThrow("outbox devices read failed: db timeout");

    const deliveries = fake.writes.filter((write) => write.table === "notification_deliveries");
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].payload).toEqual({ claimed_at: null });
    expect(deliveries[0].filters).toEqual([
      ["in:id", ["d1", "d2"]],
      ["eq:status", "queued"],
    ]);
    // nothing is marked failed, no attempt is counted, nothing is sent
    expect(JSON.stringify(fake.writes)).not.toContain("no_subscription");
    expect(JSON.stringify(fake.writes)).not.toContain("attempts");
    expect(state.sent).toEqual([]);
  });

  it("an empty list read without an error still fails the row as «уведомления не включены»", async () => {
    const fake = fakeService([row("d1", "u1")], { data: [], error: null });
    state.service = fake.client;

    expect(await sweepDeliveries()).toEqual({ sent: 0, failed: 1, skipped: 0 });
    expect(fake.writes[0]).toMatchObject({
      table: "notification_deliveries",
      payload: { status: "failed", last_error: "no_subscription" },
    });
  });
});

describe("sweepDeliveries — without VAPID keys", () => {
  it("leaves the queue alone and says so in the server log on every run", async () => {
    state.env = {};
    const fake = fakeService([row("d1", "u1")], { data: [], error: null });
    state.service = fake.client;
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(await sweepDeliveries()).toEqual({ sent: 0, failed: 0, skipped: 0 });
    expect(await sweepDeliveries()).toEqual({ sent: 0, failed: 0, skipped: 0 });

    expect(log).toHaveBeenCalledTimes(2);
    expect(String(log.mock.calls[0][0])).toMatch(/VAPID/);
    expect(fake.writes).toEqual([]);
  });

  it("a run with no time left says nothing: it was not going to send anyway", async () => {
    state.env = {};
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await sweepDeliveries({ budgetMs: 0 })).toEqual({ sent: 0, failed: 0, skipped: 0 });
    expect(log).not.toHaveBeenCalled();
  });
});
