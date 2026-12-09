import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A thread message the base did not answer in time (the browser client's deadline, D-266) goes to the
 * outbox like one written without network, and is sent again under its own id — once. The hook's
 * mutation is taken from `useMutation` here: no React is needed to run its `mutationFn`.
 */
const seen = vi.hoisted(() => ({ options: null as null | { mutationFn: (input: unknown) => Promise<void> }, insert: vi.fn() }));

vi.mock("react", async (actual) => ({ ...(await actual<typeof import("react")>()), useRef: (value: unknown) => ({ current: value }), useEffect: () => undefined }));
vi.mock("@tanstack/react-query", async (actual) => ({
  ...(await actual<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({}),
  useMutation: (options: typeof seen.options) => {
    seen.options = options;
    return { mutate: () => undefined };
  },
}));
vi.mock("@/components/ui/Toast", () => ({ toast: vi.fn(), dismissToast: vi.fn() }));
vi.mock("@/lib/push/client", () => ({ kickPush: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createBrowserSupabase: () => ({ from: () => ({ insert: seen.insert }) }) }));

import { RequestTimeout, SILENT_SERVER } from "@/lib/api/deadline";
import { bindOutboxOwner, bindOutboxTapper, outboxHolds, outboxSilentSize } from "@/lib/outbox";
import { retryMutation } from "@/lib/query-retry";

import { useSendMessage } from "./thread-mutations";

function stubStorage() {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    },
  });
}

const me = { userId: "u-a", fullName: "Лука" } as Parameters<typeof useSendMessage>[0];
const input = { id: "m1", taskId: "t1", companyId: "c1", text: "оставил на складе" };

beforeEach(() => {
  stubStorage();
  bindOutboxOwner("u-a");
  bindOutboxTapper(() => null);
  seen.insert.mockReset();
  useSendMessage(me);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a message the base did not answer in time (D-266)", () => {
  it("waits in the outbox under its id, said as a silent server, and is tried again by itself", async () => {
    seen.insert.mockResolvedValueOnce({ error: { message: "RequestTimeout: Сервер не ответил вовремя", code: "" } });
    const error = await seen.options!.mutationFn(input).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(RequestTimeout);
    expect((error as RequestTimeout).queued).toBe(true);
    expect((error as Error).message).toBe(SILENT_SERVER);
    expect(retryMutation(0, error)).toBe(true);
    expect(outboxHolds("m1")).toBe(true);
    expect(outboxSilentSize()).toBe(1);
  });

  it("the next try with the same id lands — or finds it landed (a duplicate) — and the outbox lets it go: once", async () => {
    seen.insert.mockResolvedValueOnce({ error: { message: "RequestTimeout: Сервер не ответил вовремя", code: "" } });
    await seen.options!.mutationFn(input).catch(() => undefined);
    seen.insert.mockResolvedValueOnce({ error: { message: "duplicate key value violates unique constraint", code: "23505" } });
    await seen.options!.mutationFn(input);

    expect(seen.insert.mock.calls.map(([row]) => (row as { id: string }).id)).toEqual(["m1", "m1"]);
    expect(outboxHolds("m1")).toBe(false);
  });

  it("a refusal of the base is still a refusal: not kept for a replay", async () => {
    seen.insert.mockResolvedValueOnce({ error: { message: "new row violates row-level security policy", code: "42501" } });
    const error = await seen.options!.mutationFn(input).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(RequestTimeout);
    expect(outboxHolds("m1")).toBe(false);
  });
});
