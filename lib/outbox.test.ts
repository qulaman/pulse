import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bindOutboxOwner, bindOutboxTapper, dequeue, dropOutboxOf, enqueue, MAX_AGE_MS, outboxCountOf, outboxSize, replayOutbox, takeStale } from "./outbox";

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
    expect(takeStale()).toBe(1);
    expect(takeStale()).toBe(0);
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

  it("a server that failed (5xx) did not refuse: the entry waits for the next start", async () => {
    enqueue({ id: "a", path: "/api/tasks/t1/transition", payload: {} });
    enqueue({ id: "b", path: "/api/tasks/t2/transition", payload: {} });
    const fetch = vi.fn().mockResolvedValue(json(503, {}));
    vi.stubGlobal("fetch", fetch);

    const result = await replayOutbox();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ sent: 0, left: 2, refused: [] });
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

    expect(result).toEqual({ sent: 1, left: 0, refused: ["сообщение не прошло"] });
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
    expect(takeStale()).toBe(0);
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
