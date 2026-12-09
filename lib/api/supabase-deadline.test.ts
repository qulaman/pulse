import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isNetworkError } from "@/lib/net";
import { retryQuery } from "@/lib/query-retry";
import { FILE_TIMEOUT_MS, isRequestTimeout, REQUEST_TIMEOUT_MS, RequestTimeout, supabaseDeadlineOf, supabaseFetch } from "./deadline";

const BASE = "https://example.supabase.co";

/** A server that takes the call and never answers; the call's signal still cancels it, as a real fetch. */
function silentServer() {
  return vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) reject(signal.reason);
      signal?.addEventListener("abort", () => reject(signal.reason ?? new DOMException("aborted", "AbortError")));
    });
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the browser supabase client's deadline, by where the call goes (D-266)", () => {
  it("tables, functions and sign-in wait 20 s; Storage 75 s; the live channel is not cut", () => {
    expect(supabaseDeadlineOf(`${BASE}/rest/v1/tasks?select=id`)).toBe(REQUEST_TIMEOUT_MS);
    expect(supabaseDeadlineOf(`${BASE}/rest/v1/rpc/transition_task`)).toBe(REQUEST_TIMEOUT_MS);
    expect(supabaseDeadlineOf(`${BASE}/auth/v1/token?grant_type=refresh_token`)).toBe(REQUEST_TIMEOUT_MS);
    expect(supabaseDeadlineOf(`${BASE}/storage/v1/object/voice/a.webm`)).toBe(FILE_TIMEOUT_MS);
    expect(supabaseDeadlineOf(`${BASE}/storage/v1/object/sign/photos/b.jpg`)).toBe(FILE_TIMEOUT_MS);
    expect(supabaseDeadlineOf(`${BASE}/realtime/v1/api/broadcast`)).toBeNull();
    expect(REQUEST_TIMEOUT_MS).toBe(20_000);
    expect(FILE_TIMEOUT_MS).toBe(75_000);
  });

  it("a table read with no answer fails at 20 s, not before; a Storage call holds on to 75 s", async () => {
    vi.stubGlobal("fetch", silentServer());
    const read = supabaseFetch(`${BASE}/rest/v1/tasks?select=id`, { method: "GET" });
    const readFailed = expect(read).rejects.toBeInstanceOf(RequestTimeout);
    const file = supabaseFetch(`${BASE}/storage/v1/object/voice/a.webm`, { method: "POST", body: "x" });
    let fileFailed = false;
    file.catch(() => (fileFailed = true));

    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    await vi.advanceTimersByTimeAsync(1);
    await readFailed;
    expect(fileFailed).toBe(false);
    await vi.advanceTimersByTimeAsync(FILE_TIMEOUT_MS - REQUEST_TIMEOUT_MS);
    await expect(file).rejects.toBeInstanceOf(RequestTimeout);
  });

  it("the caller's own cancel stays its own — not a passed deadline", async () => {
    vi.stubGlobal("fetch", silentServer());
    const controller = new AbortController();
    const call = supabaseFetch(`${BASE}/rest/v1/tasks`, { signal: controller.signal });
    controller.abort();
    const error = await call.catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(RequestTimeout);
    expect((error as Error).name).toBe("AbortError");
  });

  it("the live channel's HTTP side goes to fetch untouched: no signal of ours, no timer", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    const init = { method: "POST", body: "{}" };
    await supabaseFetch(`${BASE}/realtime/v1/api/broadcast`, init);
    expect(fetch).toHaveBeenCalledWith(`${BASE}/realtime/v1/api/broadcast`, init);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("through supabase-js itself", () => {
  function client(options: Parameters<typeof createClient>[2] = {}) {
    return createClient(BASE, "anon-key", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: supabaseFetch },
      ...options,
    });
  }

  it("a read past its deadline is an ordinary failed request at 20 s — asked once, not again by PostgREST nor by TanStack", async () => {
    const server = silentServer();
    vi.stubGlobal("fetch", server);
    const answer = client().from("tasks").select("id");
    let settled = false;
    const done = Promise.resolve(answer).then((value) => ((settled = true), value));

    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const { data, error, status } = await done;

    expect(data).toBeNull();
    expect(status).toBe(0);
    expect(error?.message).toMatch(/^RequestTimeout: /);
    expect(isRequestTimeout(error)).toBe(true);
    // an ordinary failure to the screens (Не удалось загрузить · Повторить), not «нет связи»
    expect(isNetworkError(error)).toBe(false);
    expect(server).toHaveBeenCalledTimes(1);
    // the screens' readers wrap it; the query is not asked a second time
    expect(retryQuery(0, new Error(error?.message, { cause: error }))).toBe(false);
    expect(retryQuery(0, error)).toBe(false);
  });

  it("a write keeps its body — its idempotency key — and is not repeated on its own", async () => {
    const server = silentServer();
    vi.stubGlobal("fetch", server);
    const call = Promise.resolve(client().rpc("transition_task" as never, { p_client_request_id: "k-1" } as never));
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    const { error } = await call;

    expect(isRequestTimeout(error)).toBe(true);
    expect(server).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(server.mock.calls[0][1]?.body))).toEqual({ p_client_request_id: "k-1" });
  });

  it("a Storage upload waits 75 s, then fails as a passed deadline", async () => {
    vi.stubGlobal("fetch", silentServer());
    const call = client().storage.from("voice").upload("a.webm", new Blob(["x"]));
    let settled = false;
    const done = call.then((value) => ((settled = true), value));
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(FILE_TIMEOUT_MS - REQUEST_TIMEOUT_MS);
    const { error } = await done;
    expect(isRequestTimeout(error)).toBe(true);
  });

  it("the live channel's socket never passes through the deadline", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    const opened: string[] = [];
    class FakeSocket {
      static readonly CONNECTING = 0;
      static readonly OPEN = 1;
      static readonly CLOSING = 2;
      static readonly CLOSED = 3;
      readyState = 0;
      binaryType = "arraybuffer";
      onopen: (() => void) | null = null;
      onclose: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onmessage: (() => void) | null = null;
      constructor(url: string) {
        opened.push(url);
      }
      send() {}
      close() {}
    }
    const supabase = client({ realtime: { transport: FakeSocket as unknown as typeof WebSocket } });
    const channel = supabase.channel("board").subscribe();
    await vi.advanceTimersByTimeAsync(10);

    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatch(/^wss:\/\/example\.supabase\.co\/realtime\/v1\/websocket/);
    expect(fetch).not.toHaveBeenCalled();
    await supabase.removeChannel(channel);
    supabase.realtime.disconnect();
  });
});
