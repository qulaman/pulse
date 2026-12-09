import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REQUEST_TIMEOUT_MS } from "./api/deadline";
import {
  bindOutboxOwner,
  bindOutboxTapper,
  dequeue,
  dropOutboxOf,
  enqueue,
  laneOf,
  MAX_AGE_MS,
  outboxCountOf,
  outboxSize,
  REFUSED_KEEP_MS,
  refusedMessagesOf,
  replayOutbox,
  REVOKED_WORDS,
  staleWords,
  takeStale,
  withRefusedMessages,
} from "./outbox";
import type { TaskMessage } from "./tasks/query-core";
import { messageState } from "./tasks/thread";

/** A browser's localStorage, enough for the outbox. */
function stubStorage() {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    },
  });
  return data;
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  stubStorage();
  // a session is known unless a test says otherwise; nobody on the screen
  bindOutboxOwner("u-a");
  bindOutboxTapper(() => null);
  takeStale();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the outbox", () => {
  it("keeps an entry per key and lets it go by key", () => {
    enqueue({ id: "k1", path: "/api/tasks/t1/transition", payload: { client_request_id: "k1" } });
    enqueue({ id: "k1", path: "/api/tasks/t1/transition", payload: { client_request_id: "k1" } });
    enqueue({ id: "k2", path: "/api/tasks/t2/transition", payload: { client_request_id: "k2" } });
    expect(outboxSize()).toBe(2);
    dequeue("k1");
    expect(outboxSize()).toBe(1);
  });

  it("drops what waited more than a day — and counts it, once, to be said out loud (D-130)", () => {
    vi.useFakeTimers();
    enqueue({ id: "old", path: "/api/tasks/t1/transition", payload: {} });
    vi.advanceTimersByTime(MAX_AGE_MS + 1);
    enqueue({ id: "new", path: "/api/tasks/t2/transition", payload: {} });

    expect(outboxSize()).toBe(1);
    expect(takeStale()).toEqual({ offline: 1, server: 0 });
    expect(takeStale()).toEqual({ offline: 0, server: 0 });
  });

  it("«без связи» only when there was none: a tap the server kept failing for a day is said so (D-266)", async () => {
    vi.useFakeTimers();
    enqueue({ id: "failed", path: "/api/tasks/t1/transition", payload: { client_request_id: "failed" } });
    enqueue({ id: "offline", path: "/api/tasks/t2/transition", payload: { client_request_id: "offline" } });
    // the server answers the first with 500, then the network dies on the second
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json(500, {})).mockRejectedValueOnce(new TypeError("Failed to fetch")));
    await replayOutbox();
    vi.advanceTimersByTime(MAX_AGE_MS + 1);

    expect(outboxSize()).toBe(0);
    const gone = takeStale();
    expect(gone).toEqual({ offline: 1, server: 1 });
    expect(staleWords(gone)).toBe("Не отправил 2 действия: больше суток без связи или сервер не принимал. Сделай ещё раз, если нужно");
  });

  it("a server that answered at last, then a dead network: the tap went for no network", async () => {
    vi.useFakeTimers();
    enqueue({ id: "k", path: "/api/tasks/t1/transition", payload: { client_request_id: "k" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json(503, {})).mockRejectedValueOnce(new TypeError("Failed to fetch")));
    await replayOutbox();
    await replayOutbox();
    vi.advanceTimersByTime(MAX_AGE_MS + 1);
    outboxSize();
    expect(takeStale()).toEqual({ offline: 1, server: 0 });
  });

  it("the words: no network, the server, or both — and nothing when nothing went", () => {
    expect(staleWords({ offline: 0, server: 0 })).toBeNull();
    expect(staleWords({ offline: 1, server: 0 })).toBe("Не отправил 1 действие: больше суток без связи. Сделай ещё раз, если нужно");
    expect(staleWords({ offline: 0, server: 5 })).toBe("Не отправил 5 действий: сервер больше суток не принимал. Сделай ещё раз, если нужно");
  });
});

describe("replayOutbox", () => {
  it("sends oldest first, closes what landed and brings back the server's words for a refusal", async () => {
    enqueue({ id: "a", path: "/api/tasks/t1/transition", payload: { client_request_id: "a" } });
    enqueue({ id: "b", path: "/api/tasks/t2/transition", payload: { client_request_id: "b" } });
    const fetch = vi.fn()
      .mockResolvedValueOnce(json(200, { result: {}, duplicate: false }))
      .mockResolvedValueOnce(json(409, { error: { code: "invalid_transition", message_ru: "Так нельзя: статус уже изменился" } }));
    vi.stubGlobal("fetch", fetch);

    const result = await replayOutbox();

    expect(fetch.mock.calls.map((call) => call[0])).toEqual(["/api/tasks/t1/transition", "/api/tasks/t2/transition"]);
    expect(result).toEqual({ sent: 1, left: 0, refused: ["Так нельзя: статус уже изменился"] });
  });

  it("a move refused on a task revoked meanwhile is said «задачу отозвали», not «статус уже изменился» (D-266)", async () => {
    const moved = () => json(409, { error: { code: "invalid_transition", message_ru: "Так нельзя: статус уже изменился" } });
    enqueue({ id: "a", path: "/api/tasks/t1/transition", payload: { client_request_id: "a" } });
    enqueue({ id: "b", path: "/api/tasks/t2/transition", payload: { client_request_id: "b" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(moved()).mockResolvedValueOnce(moved()));
    const status = vi.fn(async (taskId: string) => (taskId === "t1" ? "revoked" : "done"));

    const result = await replayOutbox(undefined, status);

    expect(status.mock.calls.map((call) => call[0])).toEqual(["t1", "t2"]);
    expect(result).toEqual({ sent: 0, left: 0, refused: [REVOKED_WORDS, "Так нельзя: статус уже изменился"] });
  });

  it("another refusal asks nothing; a status that cannot be read, or no reader, leaves the server's words", async () => {
    enqueue({ id: "a", path: "/api/tasks/t1/transition", payload: { client_request_id: "a" } });
    enqueue({ id: "b", path: "/api/tasks/t2/transition", payload: { client_request_id: "b" } });
    enqueue({ id: "c", path: "/api/tasks/t3/transition", payload: { client_request_id: "c" } });
    vi.stubGlobal(
      "fetch",
      vi.fn()
        .mockResolvedValueOnce(json(403, { error: { code: "forbidden", message_ru: "Нет доступа" } }))
        .mockResolvedValueOnce(json(409, { error: { code: "invalid_transition", message_ru: "Так нельзя: статус уже изменился" } }))
        .mockResolvedValueOnce(json(409, { error: { code: "invalid_transition", message_ru: "Так нельзя: статус уже изменился" } })),
    );
    const status = vi.fn(async (taskId: string): Promise<string | null> => {
      if (taskId === "t2") throw new Error("Failed to fetch");
      return null;
    });

    const result = await replayOutbox(undefined, status);

    expect(status.mock.calls.map((call) => call[0])).toEqual(["t2", "t3"]);
    expect(result.refused).toEqual(["Нет доступа", "Так нельзя: статус уже изменился", "Так нельзя: статус уже изменился"]);

    enqueue({ id: "d", path: "/api/tasks/t4/transition", payload: { client_request_id: "d" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json(409, { error: { code: "invalid_transition", message_ru: "Так нельзя: статус уже изменился" } })));
    expect((await replayOutbox()).refused).toEqual(["Так нельзя: статус уже изменился"]);
  });

  it("a server that failed (5xx) did not refuse: the entry waits for the next start, and so does what comes after it in the same task", async () => {
    enqueue({ id: "a", path: "/api/tasks/t1/transition", payload: {} });
    enqueue({ id: "b", kind: "message", path: "task_messages", payload: { id: "b", task_id: "t1", content: "оставил у Серика" } });
    enqueue({ id: "c", path: "/api/tasks/t1/transition", payload: {} });
    const fetch = vi.fn().mockResolvedValue(json(503, {}));
    vi.stubGlobal("fetch", fetch);
    const write = vi.fn().mockResolvedValue({ error: null });

    const result = await replayOutbox(write);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(write).not.toHaveBeenCalled();
    expect(result).toEqual({ sent: 0, left: 3, refused: [] });
  });

  it("one stuck entry does not hold another task's taps (D-266)", async () => {
    enqueue({ id: "a", path: "/api/tasks/t1/transition", payload: {} });
    enqueue({ id: "b", path: "/api/tasks/t2/transition", payload: {} });
    enqueue({ id: "c", kind: "message", path: "task_messages", payload: { id: "c", task_id: "t3", content: "готово" } });
    enqueue({ id: "d", path: "/api/tasks/t1/transition", payload: {} });
    const fetch = vi.fn(async (path: string) => (path === "/api/tasks/t1/transition" ? json(500, {}) : json(200, { result: {} })));
    vi.stubGlobal("fetch", fetch);
    const write = vi.fn().mockResolvedValue({ error: null });

    const result = await replayOutbox(write);

    // t1 tried once, its second tap waits behind it; t2 and t3 went
    expect(fetch.mock.calls.map((call) => call[0])).toEqual(["/api/tasks/t1/transition", "/api/tasks/t2/transition"]);
    expect(write).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ sent: 2, left: 2, refused: [] });
  });

  it("an entry the server does not answer in time holds only its own task; a dead network still stops the pass", async () => {
    vi.useFakeTimers();
    enqueue({ id: "a", path: "/api/tasks/t1/transition", payload: {} });
    enqueue({ id: "b", path: "/api/tasks/t2/transition", payload: {} });
    const fetch = vi.fn((path: string, init?: RequestInit) =>
      path === "/api/tasks/t1/transition"
        ? new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))
        : Promise.resolve(json(200, { result: {} })),
    );
    vi.stubGlobal("fetch", fetch);

    const pass = replayOutbox();
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expect(await pass).toEqual({ sent: 1, left: 1, refused: [] });

    // a message write that hangs holds its own task only, too
    enqueue({ id: "m", kind: "message", path: "task_messages", payload: { id: "m", task_id: "t9", content: "тут" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(200, { result: {} })));
    const hanging = replayOutbox(() => new Promise(() => undefined));
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    // «a» (t1) went this time; «m» stays for the next pass
    expect(await hanging).toEqual({ sent: 1, left: 1, refused: [] });

    // the browser client's own deadline answers first: «RequestTimeout: …» — not a refusal, the words wait
    const late = vi.fn().mockResolvedValue({ error: { message: "RequestTimeout: Сервер не ответил вовремя" } });
    expect(await replayOutbox(late)).toEqual({ sent: 0, left: 1, refused: [] });
    expect(refusedMessagesOf("t9")).toEqual([]);

    // no network at all: nothing is tried past the first
    enqueue({ id: "c", path: "/api/tasks/t3/transition", payload: {} });
    const dead = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", dead);
    expect(await replayOutbox()).toEqual({ sent: 0, left: 2, refused: [] });
    expect(dead).toHaveBeenCalledTimes(1);
  });

  it("still no network: everything stays, in order", async () => {
    enqueue({ id: "a", path: "/api/tasks/t1/transition", payload: {} });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    expect(await replayOutbox()).toEqual({ sent: 0, left: 1, refused: [] });
  });

  it("signed out: nothing more is tried", async () => {
    enqueue({ id: "a", path: "/api/tasks/t1/transition", payload: {} });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(401, {})));

    expect((await replayOutbox()).left).toBe(1);
  });

  it("a message that did land (duplicate id) counts as sent; another refusal is said", async () => {
    enqueue({ id: "m1", kind: "message", path: "task_messages", payload: { id: "m1" } });
    enqueue({ id: "m2", kind: "message", path: "task_messages", payload: { id: "m2" } });
    const write = vi.fn()
      .mockResolvedValueOnce({ error: { message: 'duplicate key value violates unique constraint "task_messages_pkey"' } })
      .mockResolvedValueOnce({ error: { message: "new row violates row-level security policy" } });

    const result = await replayOutbox(write);

    expect(result).toEqual({ sent: 1, left: 0, refused: ["сообщение из переписки не принято — текст остался в задаче"] });
  });
});

describe("a refused message keeps its words (D-266)", () => {
  const row = (id: string, content: string) => ({ id, task_id: "t1", company_id: "c1", sender_id: "u-a", type: "text", content, file_path: null, meta: {} });

  it("the words stay on the phone and the person hears them", async () => {
    enqueue({ id: "m1", kind: "message", path: "task_messages", payload: row("m1", "оставил на складе у Серика") });
    const write = vi.fn().mockResolvedValue({ error: { message: "new row violates row-level security policy" } });

    const result = await replayOutbox(write);

    expect(result.refused).toEqual(["сообщение «оставил на складе у Серика» не принято — текст остался в задаче"]);
    expect(outboxSize()).toBe(0);
    expect(refusedMessagesOf("t1").map((kept) => kept.row.content)).toEqual(["оставил на складе у Серика"]);
    expect(refusedMessagesOf("t2")).toEqual([]);
  });

  it("they stand in the task's thread as a failed row after what the server has, once", async () => {
    enqueue({ id: "m1", kind: "message", path: "task_messages", payload: row("m1", "оставил на складе у Серика") });
    await replayOutbox(vi.fn().mockResolvedValue({ error: { message: "permission denied" } }));
    const served = [{ id: "s1", task_id: "t1", seq: 7, content: "Принял", meta: {}, created_at: "2026-12-09T05:00:00Z", sender: { full_name: "Нина" } }] as unknown as TaskMessage[];

    const thread = withRefusedMessages("t1", served);

    expect(thread.map((message) => message.id)).toEqual(["s1", "m1"]);
    expect(messageState(thread[1]!)).toBe("failed");
    expect(thread[1]!.content).toBe("оставил на складе у Серика");
    // read again with the row already on screen: not twice
    expect(withRefusedMessages("t1", thread)).toHaveLength(2);
  });

  it("sent at last by «повторить» (the same id), it is forgotten; another person never sees it", async () => {
    enqueue({ id: "m1", kind: "message", path: "task_messages", payload: row("m1", "текст") });
    await replayOutbox(vi.fn().mockResolvedValue({ error: { message: "permission denied" } }));
    bindOutboxOwner("u-b");
    expect(refusedMessagesOf("t1")).toEqual([]);
    bindOutboxOwner("u-a");
    expect(refusedMessagesOf("t1")).toHaveLength(1);
    dequeue("m1");
    expect(refusedMessagesOf("t1")).toEqual([]);
  });

  it("«Стереть и выйти» wipes them too", async () => {
    enqueue({ id: "m1", kind: "message", path: "task_messages", payload: row("m1", "текст") });
    await replayOutbox(vi.fn().mockResolvedValue({ error: { message: "permission denied" } }));
    dropOutboxOf("u-a");
    expect(refusedMessagesOf("t1")).toEqual([]);
  });

  it("they are kept a week, not for ever", async () => {
    vi.useFakeTimers();
    enqueue({ id: "m1", kind: "message", path: "task_messages", payload: row("m1", "текст") });
    await replayOutbox(vi.fn().mockResolvedValue({ error: { message: "permission denied" } }));
    vi.advanceTimersByTime(REFUSED_KEEP_MS + 1);
    expect(refusedMessagesOf("t1")).toEqual([]);
  });
});

describe("laneOf", () => {
  it("one task's taps share a lane, messages included; a new task and another route have their own", () => {
    expect(laneOf({ id: "a", path: "/api/tasks/t1/transition", payload: {} })).toBe("task:t1");
    expect(laneOf({ id: "b", path: "/api/tasks/t1/deadline-request", payload: {} })).toBe("task:t1");
    expect(laneOf({ id: "c", kind: "message", path: "task_messages", payload: { task_id: "t1" } })).toBe("task:t1");
    expect(laneOf({ id: "d", path: "/api/tasks", payload: {} })).toBe("entry:d");
    expect(laneOf({ id: "e", path: "/api/daily-report", payload: {} })).toBe("path:/api/daily-report");
  });
});
describe("whose taps (D-255)", () => {
  it("a tap is stamped with the person signed in; another person on this device neither counts nor sends it", async () => {
    bindOutboxOwner("u-a");
    enqueue({ id: "of-a", path: "/api/tasks/t1/transition", payload: { client_request_id: "of-a" } });
    expect(outboxSize()).toBe(1);

    bindOutboxOwner("u-b");
    expect(outboxSize()).toBe(0);
    const fetch = vi.fn().mockResolvedValue(json(200, {}));
    vi.stubGlobal("fetch", fetch);
    const result = await replayOutbox();
    expect(fetch).not.toHaveBeenCalled();
    expect(result).toEqual({ sent: 0, left: 0, refused: [] });

    // A signs in again: his tap goes under his session
    bindOutboxOwner("u-a");
    expect(await replayOutbox()).toEqual({ sent: 1, left: 0, refused: [] });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("a tap made with no session to read (offline, an expired token) is the person's on the screen — never the next one's (D-255)", async () => {
    bindOutboxOwner(null);
    bindOutboxTapper(() => "u-a");
    enqueue({ id: "of-a", path: "/api/tasks/t1/transition", payload: {} });
    // B signs in on this phone: A's tap is neither counted nor sent
    bindOutboxTapper(() => "u-b");
    bindOutboxOwner("u-b");
    const fetch = vi.fn().mockResolvedValue(json(200, {}));
    vi.stubGlobal("fetch", fetch);
    expect(outboxSize()).toBe(0);
    expect(await replayOutbox()).toEqual({ sent: 0, left: 0, refused: [] });
    expect(fetch).not.toHaveBeenCalled();
    expect(outboxCountOf("u-a")).toBe(1);
  });

  it("a call kept again under its key stays the tap's person", () => {
    enqueue({ id: "k", path: "/api/tasks/t1/transition", payload: {} });
    bindOutboxOwner("u-b");
    enqueue({ id: "k", path: "/api/tasks/t1/transition", payload: {} });
    expect(outboxCountOf("u-a")).toBe(1);
    expect(outboxCountOf("u-b")).toBe(0);
  });

  it("an entry nobody could be named for waits unsent, then the next bound session takes it and sends it once (D-255)", async () => {
    bindOutboxOwner(null);
    enqueue({ id: "nobody", path: "/api/tasks/t1/transition", payload: {} });
    const fetch = vi.fn().mockResolvedValue(json(200, {}));
    vi.stubGlobal("fetch", fetch);
    expect(await replayOutbox()).toEqual({ sent: 0, left: 0, refused: [] });
    expect(fetch).not.toHaveBeenCalled();
    bindOutboxOwner("u-b");
    expect(outboxCountOf("u-b")).toBe(1);
    expect(await replayOutbox()).toEqual({ sent: 1, left: 0, refused: [] });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(outboxSize()).toBe(0);
  });

  it("an entry kept by a build before the stamp is taken by the session the same way", () => {
    window.localStorage.setItem("pulse.outbox.v1", JSON.stringify([{ id: "old", path: "/api/tasks/t1/transition", payload: {}, at: Date.now() }]));
    bindOutboxOwner("u-a");
    expect(outboxCountOf("u-a")).toBe(1);
    expect(outboxSize()).toBe(1);
  });

  it("another person's stale taps are dropped without a word to the one signed in", () => {
    vi.useFakeTimers();
    bindOutboxOwner("u-a");
    enqueue({ id: "of-a", path: "/api/tasks/t1/transition", payload: {} });
    bindOutboxOwner("u-b");
    vi.advanceTimersByTime(MAX_AGE_MS + 1);
    expect(outboxSize()).toBe(0);
    expect(takeStale()).toEqual({ offline: 0, server: 0 });
    expect(outboxCountOf("u-a")).toBe(0);
  });

  it("the sign-out question counts the person's taps; «Стереть и выйти» wipes them and leaves the others'", () => {
    bindOutboxOwner("u-a");
    enqueue({ id: "a1", path: "/api/tasks/t1/transition", payload: { text: "сдал" } });
    enqueue({ id: "a2", kind: "message", path: "task_messages", payload: { content: "привет" } });
    bindOutboxOwner("u-b");
    enqueue({ id: "b1", path: "/api/tasks/t2/transition", payload: {} });
    expect(outboxCountOf("u-a")).toBe(2);
    expect(outboxCountOf("u-b")).toBe(1);

    dropOutboxOf("u-a");
    expect(outboxCountOf("u-a")).toBe(0);
    expect(outboxCountOf("u-b")).toBe(1);
    expect(outboxSize()).toBe(1);
  });
});
