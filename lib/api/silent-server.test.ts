import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { uploadPhotoBlob } from "@/lib/files/photo";
import { bindOutboxOwner, bindOutboxTapper, outboxHolds } from "@/lib/outbox";
import { reassignTask, revokeTask } from "@/lib/people/card-queries";
import { fetchMe } from "@/lib/people/me";
import { mutationRetryDelay, retryMutation } from "@/lib/query-retry";
import { moveWords, OFFLINE_WORDS, SENDING_WORDS, SILENT_SHORT_WORDS, SILENT_WORDS } from "@/lib/tasks/in-flight";

import { postJson } from "./client";
import { callStateOf, FILE_TIMEOUT_MS, REQUEST_TIMEOUT_MS, RequestTimeout, SILENT_SERVER, SLOW_SERVER } from "./deadline";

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

/** A server that takes every call and never answers; the call's own signal still ends it, as fetch does. */
function silentServer() {
  return vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")));
    });
  });
}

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

describe("a silent server: the person is told after the first 20 s, the tries come with growing pauses (D-266)", () => {
  /** The app's mutation defaults (components/providers/QueryProvider.tsx). */
  function client() {
    return new QueryClient({ defaultOptions: { mutations: { networkMode: "offlineFirst", retry: retryMutation, retryDelay: mutationRetryDelay } } });
  }

  it("a move kept in the outbox: «Отправляю…» for its first 20 s, then «Сервер не отвечает», and the next try only after a pause", async () => {
    const server = silentServer();
    vi.stubGlobal("fetch", server);
    const queryClient = client();
    const tap = new MutationObserver(queryClient, { mutationFn: () => postJson("/api/tasks/t1/transition", { client_request_id: "k1", to_status: "accepted" }) });
    void tap.mutate().catch(() => undefined);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(callStateOf(tap.getCurrentResult())).toBe("sending");
    expect(moveWords({ state: callStateOf(tap.getCurrentResult()) })).toBe(SENDING_WORDS);

    await vi.advanceTimersByTimeAsync(20_000);
    // 25 s: the first try got nothing, the next waits out its 5 s pause — said honestly meanwhile
    const at25 = tap.getCurrentResult();
    expect(at25.status).toBe("pending");
    expect(at25.failureCount).toBe(1);
    expect(callStateOf(at25)).toBe("silent");
    expect(moveWords({ state: callStateOf(at25) })).toBe(SILENT_WORDS);
    expect(outboxHolds("k1")).toBe(true);

    await vi.advanceTimersByTimeAsync(35_000);
    // 60 s: still told, still kept; two more tries went out with the same key, not two in a row
    expect(callStateOf(tap.getCurrentResult())).toBe("silent");
    const starts = server.mock.calls.length;
    expect(starts).toBe(3);
    const keys = server.mock.calls.map((call) => JSON.parse(String(call[1]?.body)).client_request_id);
    expect(new Set(keys)).toEqual(new Set(["k1"]));
    queryClient.clear();
  });

  it("the pauses grow — 5, 10, 20, 40, 80, 160 s — where a dead network keeps short even ones; six tries at most", () => {
    const silent = new RequestTimeout(SILENT_SERVER, true);
    expect([0, 1, 2, 3, 4, 5].map((n) => mutationRetryDelay(n, silent))).toEqual([5_000, 10_000, 20_000, 40_000, 80_000, 160_000]);
    const dead = new TypeError("Failed to fetch");
    expect([0, 1, 2, 5, 9].map((n) => mutationRetryDelay(n, dead))).toEqual([2_000, 4_000, 6_000, 12_000, 15_000]);
    expect(retryMutation(5, silent)).toBe(true);
    expect(retryMutation(6, silent)).toBe(false);
    expect(retryMutation(0, dead)).toBe(true);
    expect(retryMutation(0, new Error("Так нельзя"))).toBe(false);
  });

  it("a call nothing keeps is said once, at 20 s: the person's own «Повторить» is the retry", async () => {
    vi.stubGlobal("fetch", silentServer());
    const queryClient = client();
    const tap = new MutationObserver(queryClient, { mutationFn: () => postJson("/api/visits", { client_request_id: "v1" }, { outbox: false }) });
    const done = tap.mutate().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    const error = await done;
    expect(error).toBeInstanceOf(RequestTimeout);
    expect((error as Error).message).toBe(SLOW_SERVER);
    expect(retryMutation(0, error)).toBe(false);
    expect(tap.getCurrentResult().status).toBe("error");
    queryClient.clear();
  });

  it("the three states of a call on its way, and their words", () => {
    expect(callStateOf({ isPaused: true, failureCount: 0 })).toBe("offline");
    expect(callStateOf({ failureCount: 0 })).toBe("sending");
    expect(callStateOf({ failureCount: 2, failureReason: new TypeError("Failed to fetch") })).toBe("offline");
    expect(callStateOf({ failureCount: 1, failureReason: new RequestTimeout(SILENT_SERVER, true) })).toBe("silent");
    expect(moveWords({ state: "offline" })).toBe(OFFLINE_WORDS);
    expect(moveWords(null)).toBe(SENDING_WORDS);
    expect(SILENT_WORDS).toBe("Сервер не отвечает — отправлю, как ответит");
    // a card's one-line status place: the rest is the queue's line's to say
    expect(moveWords({ state: "silent" }, true)).toBe(SILENT_SHORT_WORDS);
    expect(moveWords({ state: "offline" }, true)).toBe(OFFLINE_WORDS);
  });
});

describe("the direct calls past the common client have their deadline too (D-266)", () => {
  it("a photo: its address waits 20 s, the photo itself 75 s — then a RequestTimeout, a NetworkError the keeper takes as «later»", async () => {
    vi.stubGlobal("fetch", silentServer());
    const address = uploadPhotoBlob(new Blob(["x"]), "jpg", "c1").catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expect(await address).toBeInstanceOf(RequestTimeout);

    const fetch = silentServer();
    fetch.mockImplementationOnce(async () => new Response(JSON.stringify({ path: "c/u/c1.jpg", signed_url: "https://storage.invalid/put" }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    let settled = false;
    const photo = uploadPhotoBlob(new Blob(["x"]), "jpg", "c1").catch((error: unknown) => ((settled = true), error));
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(FILE_TIMEOUT_MS - REQUEST_TIMEOUT_MS);
    expect(await photo).toBeInstanceOf(RequestTimeout);
  });

  it("«Передать» and «Отозвать» from a person's card: 20 s, then the honest words beside the task", async () => {
    vi.stubGlobal("fetch", silentServer());
    const pass = reassignTask("t1", "p2", "r1").catch((error: unknown) => error);
    const take = revokeTask("t2", "r2").catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    for (const error of [await pass, await take]) {
      expect(error).toBeInstanceOf(RequestTimeout);
      expect((error as Error).message).toBe(SLOW_SERVER);
    }
  });

  it("who is signed in (/api/me): a failed read at 20 s, not a read on its way for ever", async () => {
    vi.stubGlobal("fetch", silentServer());
    const me = fetchMe().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expect(await me).toBeInstanceOf(RequestTimeout);
  });
});
