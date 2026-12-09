import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Two routes that must answer the truth when their second read or write fails (D-266): the
 * director's «отправить сейчас» of an announcement and the read of his push rules. The auth layer
 * is replaced by a fixed director; the database by a fake that answers what each case needs.
 */

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({
  client: null as unknown,
  afterQueue: [] as (() => unknown)[],
}));

vi.mock("@/lib/api/handler", () => ({
  withAuth:
    (_roles: unknown, fn: (ctx: unknown) => Promise<Response>, schema?: { parse: (raw: unknown) => unknown }) =>
    async (req: Request) => {
      const body = schema ? schema.parse(await req.json()) : undefined;
      return fn({ req, profile: { userId: "u-director", companyId: "c-1", role: "director" }, body, params: {} });
    },
  userSupabase: async () => state.client,
}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (fn: () => unknown) => void state.afterQueue.push(fn),
}));
vi.mock("@/lib/push/send", () => ({ kickDeliveries: vi.fn(async () => undefined) }));

const confirm = await import("@/app/api/voice/confirm/route");
const notifications = await import("@/app/api/me/notifications/route");

beforeEach(() => {
  state.afterQueue = [];
  vi.restoreAllMocks();
});

function confirmRequest(forceNow: boolean) {
  return new Request("https://app.test/api/voice/confirm", {
    method: "POST",
    body: JSON.stringify({
      client_request_id: "4f6e4c0e-3a1b-4c8e-9f7a-1b2c3d4e5f60",
      source: "typed",
      transcript: "Завтра субботник",
      parsed_entities: [],
      confirmed_entities: [],
      force_now: forceNow,
    }),
  });
}

/** The batch saves an announcement; the release answers `release`. */
function batchClient(release: { error: { message: string } | null }) {
  const rpc = vi.fn(async (name: string) => {
    if (name === "confirm_voice_batch") return { data: { announcement_ids: ["a-1"], duplicate: false }, error: null };
    if (name === "send_announcements_now") return { data: release.error ? null : { released: 3 }, ...release };
    throw new Error(`unexpected rpc ${name}`);
  });
  return { rpc };
}

describe("/api/voice/confirm — «отправить сейчас» of an announcement", () => {
  it("says the announcement waits for the morning when the release failed", async () => {
    const client = batchClient({ error: { message: "statement timeout" } });
    state.client = client;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await confirm.POST(confirmRequest(true));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.result).toMatchObject({ announcement_ids: ["a-1"], announcements_held: true });
    expect(client.rpc).toHaveBeenCalledWith("send_announcements_now", { announcement_ids: ["a-1"] });
  });

  it("says nothing of waiting when the release went through", async () => {
    state.client = batchClient({ error: null });
    const body = await (await confirm.POST(confirmRequest(true))).json();
    expect(body.result.announcements_held).toBeUndefined();
    expect(body.duplicate).toBe(false);
  });

  it("does not release anything without «отправить сейчас»", async () => {
    const client = batchClient({ error: { message: "never called" } });
    state.client = client;
    const body = await (await confirm.POST(confirmRequest(false))).json();
    expect(body.result.announcements_held).toBeUndefined();
    expect(client.rpc).not.toHaveBeenCalledWith("send_announcements_now", expect.anything());
  });
});

/** The rules read answers `answer`. */
function prefsClient(answer: { data: unknown; error: { message: string } | null }) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq"]) chain[method] = () => chain;
  chain.maybeSingle = async () => answer;
  return { from: () => chain };
}

describe("/api/me/notifications — the director's rules", () => {
  it("a failed read is an error, never the defaults", async () => {
    state.client = prefsClient({ data: null, error: { message: "connection reset" } });
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await notifications.GET(new Request("https://app.test/api/me/notifications"));
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body.error.code).toBe("prefs_failed");
    expect(body.prefs).toBeUndefined();
  });

  it("no row yet is the defaults", async () => {
    state.client = prefsClient({ data: null, error: null });
    const response = await notifications.GET(new Request("https://app.test/api/me/notifications"));
    expect(response.status).toBe(200);
    expect((await response.json()).prefs).toBeTruthy();
  });
});
