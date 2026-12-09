import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NetworkError } from "@/lib/net";
import { bindOutboxOwner, bindOutboxTapper, outboxHolds, outboxSilentSize, outboxSize } from "@/lib/outbox";

import { postJson, REQUEST_TIMEOUT_MS, RequestTimeout, SPEECH_TIMEOUT_MS } from "./client";
import { fetchWithin, SILENT_SERVER, SLOW_SERVER } from "./deadline";

/** A browser's localStorage, enough for the outbox. */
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

/** A server that never answers: the request hangs until it is aborted, as fetch does. */
function silentServer() {
  return vi.fn((_input: string, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")));
    });
  });
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  stubStorage();
  bindOutboxOwner("u-a");
  bindOutboxTapper(() => null);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the deadline of a call (D-266)", () => {
  it("no answer in 20 s: the same failure as a dead network, and the call waits in the outbox under its key", async () => {
    vi.stubGlobal("fetch", silentServer());
    const call = postJson("/api/tasks/t1/transition", { client_request_id: "k1", to_status: "accepted" }, { offline: "Нет связи. Отправлю, как появится" });
    const failed = expect(call).rejects.toBeInstanceOf(RequestTimeout);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    expect(outboxSize()).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    await failed;
    await expect(call).rejects.toBeInstanceOf(NetworkError);
    // the network is there: the words say the server is silent, and that the call is kept
    await expect(call).rejects.toThrow(SILENT_SERVER);
    await expect(call).rejects.toMatchObject({ queued: true });
    expect(outboxHolds("k1")).toBe(true);
    // the queue's line says «Сервер не отвечает» for it — until a try finds no network at all
    expect(outboxSilentSize()).toBe(1);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(postJson("/api/tasks/t1/transition", { client_request_id: "k1", to_status: "accepted" })).rejects.not.toBeInstanceOf(RequestTimeout);
    expect(outboxSilentSize()).toBe(0);
    expect(outboxSize()).toBe(1);
  });

  it("the call that timed out lands exactly once: the retry carries the same key, and its answer closes the entry", async () => {
    const fetch = silentServer();
    vi.stubGlobal("fetch", fetch);
    const payload = { client_request_id: "k1", to_status: "accepted" };
    const first = postJson("/api/tasks/t1/transition", payload);
    const firstFailed = expect(first).rejects.toBeInstanceOf(RequestTimeout);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    await firstFailed;

    // the mutation's retry: the same variables, so the same key — the server dedupes (principle 7)
    fetch.mockImplementationOnce(async () => json(200, { result: {}, duplicate: true }));
    await postJson("/api/tasks/t1/transition", payload);
    const bodies = fetch.mock.calls.map((call) => JSON.parse(String(call[1]?.body)).client_request_id);
    expect(bodies).toEqual(["k1", "k1"]);
    expect(outboxHolds("k1")).toBe(false);
    expect(outboxSize()).toBe(0);
  });

  it("a call without an outbox fails the same way and keeps nothing — said for the person's own «Повторить»", async () => {
    vi.stubGlobal("fetch", silentServer());
    const call = postJson("/api/voice/confirm", { client_request_id: "v1" }, { outbox: false });
    const failed = expect(call).rejects.toBeInstanceOf(RequestTimeout);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    await failed;
    await expect(call).rejects.toThrow(SLOW_SERVER);
    await expect(call).rejects.toMatchObject({ queued: false });
    expect(outboxSize()).toBe(0);
  });

  it("the speech routes wait 75 s, not 20", async () => {
    vi.stubGlobal("fetch", silentServer());
    let settled = false;
    const call = postJson("/api/voice/parse", { client_request_id: "p1" }, { outbox: false, timeoutMs: SPEECH_TIMEOUT_MS }).catch((error: unknown) => {
      settled = true;
      return error;
    });
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(SPEECH_TIMEOUT_MS - REQUEST_TIMEOUT_MS);
    expect(await call).toBeInstanceOf(RequestTimeout);
  });

  it("a dead network is still a dead network, not a timeout", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const call = postJson("/api/tasks/t1/transition", { client_request_id: "k2" });
    await expect(call).rejects.toBeInstanceOf(NetworkError);
    await expect(call).rejects.not.toBeInstanceOf(RequestTimeout);
    expect(outboxHolds("k2")).toBe(true);
  });

  it("an answer in time clears the deadline: nothing aborts it later", async () => {
    const fetch = vi.fn(async (_input: string, init?: RequestInit) => {
      expect(init?.signal?.aborted).toBe(false);
      return json(200, { ok: true });
    });
    vi.stubGlobal("fetch", fetch);
    const res = await fetchWithin("/api/x", { method: "POST" });
    expect(res.status).toBe(200);
    expect(vi.getTimerCount()).toBe(0);
  });
});
