import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The calls of one task go in the order of the taps, in a live session too (D-266): a later move or
 * message of a task is not sent — neither its first try nor a retry — while an earlier one of the task
 * is unanswered. Any answer lets it go; an earlier one taken back or erased does not hold it for ever.
 */
const seen = vi.hoisted(() => ({ options: null as null | { mutationFn: (input: unknown) => Promise<void> }, insert: vi.fn() }));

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

import { RequestTimeout } from "@/lib/api/deadline";
import { useSendMessage } from "@/lib/tasks/thread-mutations";

import { ApiError, ErasedCall, postJson } from "./api/client";
import {
  aheadOf,
  bindOutboxOwner,
  bindOutboxTapper,
  dequeue,
  dropOutboxOf,
  enqueue,
  hold,
  outboxHolds,
  replayOutbox,
  stateOfCall,
  turnsWaiting,
  waitingCalls,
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

/** The wire: every request held until the test answers it, fails it — or its deadline passes. */
function wire() {
  const calls: { key: string; answer: (res: Response) => void; fail: (error: unknown) => void }[] = [];
  const fetch = vi.fn(
    (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        calls.push({ key: (JSON.parse(String(init?.body ?? "{}")) as { client_request_id: string }).client_request_id, answer: resolve, fail: reject });
      }),
  );
  vi.stubGlobal("fetch", fetch);
  return { calls, keys: () => calls.map((call) => call.key) };
}

/** Lets every step already due run: the waiting calls look again, the answers come through. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const move = (task: string, key: string, to: string, timeoutMs?: number) =>
  postJson(`/api/tasks/${task}/transition`, { client_request_id: key, to_status: to }, timeoutMs ? { timeoutMs } : {}).catch((error: unknown) => error);

beforeEach(() => {
  stubStorage();
  bindOutboxOwner("u-a");
  bindOutboxTapper(() => "u-a");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("one task's calls go in the order of the taps (D-266)", () => {
  it("the earlier one silent — on the wire, then kept between its tries: the later goes neither at its tap nor at the earlier's retry", async () => {
    const w = wire();
    const first = move("t1", "a1", "accepted", 30);
    const second = move("t1", "b1", "pending_review");
    await settle();
    expect(w.keys()).toEqual(["a1"]);
    expect(turnsWaiting()).toBe(1);
    expect(aheadOf("b1")).toBe("a1");
    // kept behind the earlier one, so a closed page sends them so too
    expect(waitingCalls().map((entry) => entry.id)).toEqual(["a1", "b1"]);

    // the earlier one's deadline passes: kept for a silent server — the later still waits
    expect(await first).toBeInstanceOf(RequestTimeout);
    await settle();
    expect(w.keys()).toEqual(["a1"]);
    expect(waitingCalls().map((entry) => [entry.id, entry.failed])).toEqual([
      ["a1", "server"],
      ["b1", undefined],
    ]);

    // its retry goes; the later one still waits behind it
    const retry = move("t1", "a1", "accepted");
    await settle();
    expect(w.keys()).toEqual(["a1", "a1"]);

    // the earlier one taken: the later goes at once, after it
    w.calls[1].answer(json(200, {}));
    expect(await retry).toEqual({});
    await settle();
    expect(w.keys()).toEqual(["a1", "a1", "b1"]);
    w.calls[2].answer(json(200, { ok: true }));
    expect(await second).toEqual({ ok: true });
    expect(waitingCalls()).toEqual([]);
    expect(turnsWaiting()).toBe(0);
  });

  it("the earlier one refused (409): the later goes after it and hears its own answer", async () => {
    const w = wire();
    const first = move("t2", "a2", "accepted");
    const second = move("t2", "b2", "pending_review");
    await settle();
    expect(w.keys()).toEqual(["a2"]);

    w.calls[0].answer(json(409, { error: { code: "invalid_transition", message_ru: "Так нельзя: статус уже изменился" } }));
    expect(await first).toBeInstanceOf(ApiError);
    await settle();
    expect(w.keys()).toEqual(["a2", "b2"]);
    w.calls[1].answer(json(409, { error: { code: "invalid_transition", message_ru: "Так нельзя: задача ещё не принята" } }));
    const answer = await second;
    expect(answer).toBeInstanceOf(ApiError);
    expect((answer as ApiError).message).toBe("Так нельзя: задача ещё не принята");
  });

  it("the earlier one on a dead network: the later waits through its pause and goes after its retry", async () => {
    const w = wire();
    const first = move("t3", "a3", "accepted");
    const second = move("t3", "b3", "pending_review");
    await settle();
    w.calls[0].fail(new TypeError("Failed to fetch"));
    await first;
    await settle();
    expect(w.keys()).toEqual(["a3"]);
    expect(outboxHolds("a3")).toBe(true);

    const retry = move("t3", "a3", "accepted");
    await settle();
    w.calls[1].answer(json(200, {}));
    await retry;
    await settle();
    expect(w.keys()).toEqual(["a3", "a3", "b3"]);
    w.calls[2].answer(json(200, {}));
    await second;
  });

  it("the earlier one taken back by «Отменить»: the later does not wait for it", async () => {
    const w = wire();
    // still inside its «Отменить» window (lib/tasks/grace.ts): the later tap waits for it
    hold({ id: "a4", path: "/api/tasks/t4/transition", payload: { client_request_id: "a4", to_status: "accepted" } });
    const second = move("t4", "b4", "pending_review");
    await settle();
    expect(w.keys()).toEqual([]);

    // «Отменить»: the window's call is let go, it never reaches the server
    dequeue("a4");
    await settle();
    expect(w.keys()).toEqual(["b4"]);
    w.calls[0].answer(json(200, {}));
    expect(await second).toEqual({});
  });

  it("«Стереть и выйти» while the later one waits: neither goes, nor stays in the queue", async () => {
    const w = wire();
    const first = move("t5", "a5", "accepted");
    const second = move("t5", "b5", "pending_review");
    await settle();

    dropOutboxOf("u-a");
    expect(await second).toBeInstanceOf(ErasedCall);
    w.calls[0].fail(new TypeError("Failed to fetch"));
    expect(await first).toBeInstanceOf(ErasedCall);
    expect(w.keys()).toEqual(["a5"]);
    expect(outboxHolds("a5")).toBe(false);
    expect(outboxHolds("b5")).toBe(false);
    expect(turnsWaiting()).toBe(0);
  });

  it("another task's call does not wait", async () => {
    const w = wire();
    const first = move("t6", "a6", "accepted");
    const other = move("t7", "c7", "accepted");
    await settle();
    expect(w.keys()).toEqual(["a6", "c7"]);
    expect(turnsWaiting()).toBe(0);
    w.calls[0].answer(json(200, {}));
    w.calls[1].answer(json(200, {}));
    await Promise.all([first, other]);
  });

  it("a message and a move of one task share the order; a refused message lets the move go", async () => {
    const w = wire();
    useSendMessage({ userId: "u-a", fullName: "Лука" } as Parameters<typeof useSendMessage>[0]);
    let answer: (value: unknown) => void = () => undefined;
    seen.insert.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const sent = seen.options!.mutationFn({ id: "m8", taskId: "t8", companyId: "c1", text: "оставил на складе" }).catch((e: unknown) => e);
    const done = move("t8", "b8", "pending_review");
    await settle();
    expect(seen.insert).toHaveBeenCalledTimes(1);
    expect(w.keys()).toEqual([]);

    // refused by the base: answered all the same — its copy kept by the move's wait does not hold the move
    answer({ error: { message: "new row violates row-level security policy", code: "42501" } });
    expect(await sent).toBeInstanceOf(Error);
    await settle();
    expect(w.keys()).toEqual(["b8"]);
    w.calls[0].answer(json(200, {}));
    expect(await done).toEqual({});
  });

  it("the replay sends the earlier one the queue keeps, never the later one waiting for it: one request each", async () => {
    const w = wire();
    // the earlier one's own call gave up: only the queue keeps it
    enqueue({ id: "a9", path: "/api/tasks/t9/transition", payload: { client_request_id: "a9", to_status: "accepted" } });
    const second = move("t9", "b9", "pending_review");
    await settle();
    expect(w.keys()).toEqual([]);
    expect(turnsWaiting()).toBe(1);

    const pass = replayOutbox();
    await settle();
    expect(w.keys()).toEqual(["a9"]);
    w.calls[0].answer(json(200, {}));
    const result = await pass;
    await settle();
    expect(result.sent).toBe(1);
    expect(w.keys()).toEqual(["a9", "b9"]);
    w.calls[1].answer(json(200, {}));
    expect(await second).toEqual({});
    expect(waitingCalls()).toEqual([]);
  });
});

describe("a call waiting for its turn says the earlier one's state (D-266)", () => {
  it("the card and the queue's line read the same: the earlier call's state, until its answer", async () => {
    const w = wire();
    const first = move("t10", "a10", "accepted");
    const second = move("t10", "b10", "pending_review");
    await settle();
    const later = { state: { status: "pending", variables: { requestId: "b10" }, failureCount: 0 } };
    const silent = { state: { status: "pending", variables: { requestId: "a10" }, failureCount: 1, failureReason: new RequestTimeout() } };
    const paused = { state: { status: "pending", variables: { requestId: "a10" }, isPaused: true, failureCount: 1, failureReason: new TypeError("Failed to fetch") } };
    expect(stateOfCall(later, [silent, later])).toBe("silent");
    expect(stateOfCall(later, [paused, later])).toBe("offline");
    // the earlier one on the wire, its call not in the cache: on its way
    expect(stateOfCall(later, [later])).toBe("sending");

    w.calls[0].answer(json(200, {}));
    await first;
    await settle();
    // its own state from now on
    expect(stateOfCall({ state: { ...later.state, failureCount: 1, failureReason: new RequestTimeout() } }, [silent])).toBe("silent");
    expect(aheadOf("b10")).toBeNull();
    w.calls[1].answer(json(200, {}));
    await second;
  });
});
