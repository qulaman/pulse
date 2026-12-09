import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * «Стереть и выйти» while a call is still on its way (D-266): after the wipe no late retry, error
 * handler or replay pass puts the person's call back into the queue — nor sends it.
 */
const seen = vi.hoisted(() => ({ options: null as null | { mutationFn: (input: unknown) => Promise<void>; onError: (error: unknown, input: unknown, context: unknown) => void }, insert: vi.fn() }));

vi.mock("react", async (actual) => ({ ...(await actual<typeof import("react")>()), useRef: (value: unknown) => ({ current: value }), useEffect: () => undefined }));
vi.mock("@tanstack/react-query", async (actual) => ({
  ...(await actual<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ setQueryData: vi.fn(), getQueryData: vi.fn() }),
  useMutation: (options: typeof seen.options) => {
    seen.options = options;
    return { mutate: () => undefined };
  },
}));
vi.mock("@/components/ui/Toast", () => ({ toast: vi.fn(), dismissToast: vi.fn() }));
vi.mock("@/lib/push/client", () => ({ kickPush: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createBrowserSupabase: () => ({ from: () => ({ insert: seen.insert }) }) }));
vi.mock("@/lib/tasks/failure-plaques", () => ({ clearFailure: vi.fn(), sayFailure: vi.fn() }));

import { sayFailure } from "@/lib/tasks/failure-plaques";
import { useSendMessage } from "@/lib/tasks/thread-mutations";
import { retryMutation } from "@/lib/query-retry";

import { ErasedCall, postJson } from "./api/client";
import {
  bindOutboxOwner,
  bindOutboxTapper,
  dropOutboxOf,
  enqueue,
  hold,
  outboxCountOf,
  outboxHolds,
  refusedMessagesOf,
  replayOutbox,
  startCall,
  wasErased,
} from "./outbox";

function stubStorage() {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    },
    location: { origin: "http://x", assign: vi.fn() },
  });
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A fetch held until the test lets it go — with an answer, or with a dead network. */
function heldFetch() {
  let answer: (res: Response) => void = () => undefined;
  let fail: (error: unknown) => void = () => undefined;
  const fetch = vi.fn(
    () =>
      new Promise<Response>((resolve, reject) => {
        answer = resolve;
        fail = reject;
      }),
  );
  return { fetch, answer: (res: Response) => answer(res), fail: (error: unknown) => fail(error) };
}

beforeEach(() => {
  stubStorage();
  bindOutboxOwner("u-a");
  bindOutboxTapper(() => "u-a");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("«Стереть и выйти» with a call still on its way (D-266)", () => {
  it("a move on the wire at the wipe: its dead network does not put it back, and its retry does not go", async () => {
    const wire = heldFetch();
    vi.stubGlobal("fetch", wire.fetch);
    const call = postJson("/api/tasks/t1/transition", { client_request_id: "e-move", to_status: "accepted" }).catch((e: unknown) => e);
    dropOutboxOf("u-a");
    wire.fail(new TypeError("Failed to fetch"));

    const error = await call;
    expect(error).toBeInstanceOf(ErasedCall);
    // a refusal of the device: not a dead network, so nobody retries it
    expect(retryMutation(0, error)).toBe(false);
    expect(outboxHolds("e-move")).toBe(false);
    expect(outboxCountOf("u-a")).toBe(0);

    // a retry already scheduled comes anyway: it is not sent
    await expect(postJson("/api/tasks/t1/transition", { client_request_id: "e-move", to_status: "accepted" })).rejects.toBeInstanceOf(ErasedCall);
    expect(wire.fetch).toHaveBeenCalledTimes(1);
  });

  it("a move kept between its tries: the wipe takes it, the next try neither goes nor comes back", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await postJson("/api/tasks/t2/transition", { client_request_id: "e-kept", to_status: "accepted" }).catch(() => undefined);
    expect(outboxHolds("e-kept")).toBe(true);

    dropOutboxOf("u-a");
    expect(outboxHolds("e-kept")).toBe(false);
    await expect(postJson("/api/tasks/t2/transition", { client_request_id: "e-kept", to_status: "accepted" })).rejects.toBeInstanceOf(ErasedCall);
    // an error handler that tries to keep it again is refused too
    enqueue({ id: "e-kept", path: "/api/tasks/t2/transition", payload: {} });
    expect(outboxHolds("e-kept")).toBe(false);
  });

  it("a 5xx answer to a call erased on its way is not kept for «Повторить»; a tap inside «Отменить» is erased with the queue", async () => {
    const wire = heldFetch();
    vi.stubGlobal("fetch", wire.fetch);
    const call = postJson("/api/tasks/t3/transition", { client_request_id: "e-5xx", to_status: "accepted" }).catch((e: unknown) => e);
    hold({ id: "e-held", path: "/api/tasks/t4/transition", payload: {} });
    dropOutboxOf("u-a");
    wire.answer(json(503, {}));
    expect(await call).toBeInstanceOf(ErasedCall);
    expect(wasErased("e-held")).toBe(true);
    // the window ends after the wipe: the call is not sent
    await expect(postJson("/api/tasks/t4/transition", { client_request_id: "e-held", to_status: "accepted" })).rejects.toBeInstanceOf(ErasedCall);
    expect(wire.fetch).toHaveBeenCalledTimes(1);
  });

  it("a new tap after the wipe goes as any other; another person's call on the wire is not his to erase", async () => {
    bindOutboxTapper(() => "u-b");
    expect(startCall("e-theirs")).toBe(true);
    bindOutboxTapper(() => "u-a");
    dropOutboxOf("u-a");
    expect(wasErased("e-theirs")).toBe(false);

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await postJson("/api/tasks/t5/transition", { client_request_id: "e-new", to_status: "accepted" }).catch(() => undefined);
    expect(outboxHolds("e-new")).toBe(true);
  });

  it("a replay pass on its way: the next entry of the person does not go, a refused message is not kept again", async () => {
    enqueue({ id: "e-m1", kind: "message", path: "task_messages", payload: { id: "e-m1", task_id: "t6", content: "тут" } });
    enqueue({ id: "e-p1", path: "/api/tasks/t7/transition", payload: {} });
    const fetch = vi.fn().mockResolvedValue(json(200, {}));
    vi.stubGlobal("fetch", fetch);
    // the wipe comes while the message is on the wire, and the server then refuses it
    const write = vi.fn(async () => {
      dropOutboxOf("u-a");
      return { error: { message: "new row violates row-level security policy" }, status: 403 };
    });
    await replayOutbox(write);

    expect(refusedMessagesOf("t6")).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
    expect(outboxCountOf("u-a")).toBe(0);
  });

  it("a thread message on the wire at the wipe: not kept again, not tried again, nothing said", async () => {
    useSendMessage({ userId: "u-a", fullName: "Лука" } as Parameters<typeof useSendMessage>[0]);
    let answer: (value: unknown) => void = () => undefined;
    seen.insert.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const input = { id: "e-msg", taskId: "t8", companyId: "c1", text: "оставил на складе" };
    const sent = seen.options!.mutationFn(input).catch((e: unknown) => e);
    // the insert is on the wire
    await Promise.resolve();
    dropOutboxOf("u-a");
    answer({ error: { message: "TypeError: Failed to fetch", code: "" } });

    const error = await sent;
    expect(error).toBeInstanceOf(ErasedCall);
    expect(outboxHolds("e-msg")).toBe(false);
    expect(retryMutation(0, error)).toBe(false);
    // its retry does not reach the base
    await expect(seen.options!.mutationFn(input)).rejects.toBeInstanceOf(ErasedCall);
    expect(seen.insert).toHaveBeenCalledTimes(1);
    // and its error handler says nothing — no plaque with «повторить» for a row the person erased
    seen.options!.onError(error, input, { queryKey: ["task-thread", "t8"] });
    expect(sayFailure).not.toHaveBeenCalled();
  });
});
