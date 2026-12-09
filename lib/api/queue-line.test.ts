import { MutationObserver, onlineManager, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bindOutboxOwner, bindOutboxTapper, outboxSilentSize, outboxSize } from "@/lib/outbox";
import { mutationRetryDelay, retryMutation } from "@/lib/query-retry";
import { moveWords, OFFLINE_WORDS, SENDING_WORDS } from "@/lib/tasks/in-flight";

import { postJson } from "./client";
import { callStateOf, notePausedCalls, queueStateOf, queueWords, saysSent, type CallState } from "./deadline";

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

beforeEach(() => {
  stubStorage();
  bindOutboxOwner("u-a");
  bindOutboxTapper(() => "u-a");
});

afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the queue's line: one short line (D-266)", () => {
  it("its words by state — the number never takes it to a second line", () => {
    expect(queueWords("silent", 1)).toBe("Сервер не отвечает · 1 в очереди");
    expect(queueWords("offline", 3)).toBe("Нет связи · 3 в очереди");
    expect(queueWords("sending", 2)).toBe("Отправляю · 2 в очереди");
    // the longest of them with a four-digit count: shorter than the line that went to two lines on a
    // 393 px phone («Сервер не отвечает — отправлю, как ответит (1 в очереди)»), and the line is nowrap
    expect(queueWords("silent", 1234).length).toBeLessThan("Сервер не отвечает — отправлю, как ответит (1 в очереди)".length);
    for (const state of ["silent", "offline", "sending"] as const) expect(queueWords(state, 12)).not.toMatch(/\n/);
  });
});

describe("the line and the card speak from one state (D-266)", () => {
  const line = (isOnline: boolean, calls: CallState[], kept = { silent: 0, offline: 0 }) => queueStateOf({ isOnline, calls, kept });

  it("no network on the phone: waiting for it, whatever the calls last heard", () => {
    expect(line(false, ["silent"], { silent: 1, offline: 0 })).toBe("offline");
    expect(line(false, [])).toBe("offline");
  });

  it("online: a silent server first, then a call whose last try found no network, else on its way", () => {
    expect(line(true, ["sending", "silent"])).toBe("silent");
    expect(line(true, [], { silent: 1, offline: 0 })).toBe("silent");
    // the network «is there» and the tries fail: the card says «Ждёт связи», so does the line
    expect(line(true, ["offline"], { silent: 0, offline: 1 })).toBe("offline");
    // the kept copy of a call on its way again speaks through that call
    expect(line(true, ["sending"], { silent: 0, offline: 1 })).toBe("sending");
    // more kept than calls in memory: a tap of an earlier session waits for the network, as its card says
    expect(line(true, ["sending"], { silent: 0, offline: 2 })).toBe("offline");
  });

  /** The app's mutation defaults and its cache listener (components/providers/QueryProvider.tsx). */
  function client() {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { networkMode: "offlineFirst", retry: retryMutation, retryDelay: mutationRetryDelay } } });
    queryClient.getMutationCache().subscribe(notePausedCalls);
    queryClient.mount();
    return queryClient;
  }

  it("a tap that paused without network is on its way again when the network is back — then a failing «online» network is «нет связи» on both", async () => {
    vi.useFakeTimers();
    let fail: (error: unknown) => void = () => undefined;
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockImplementationOnce(() => new Promise((_resolve, reject) => (fail = reject)))
      .mockImplementation(() => new Promise(() => undefined));
    vi.stubGlobal("fetch", fetch);
    const queryClient = client();
    onlineManager.setOnline(false);
    const tap = new MutationObserver(queryClient, { mutationFn: () => postJson("/api/tasks/t1/transition", { client_request_id: "q1", to_status: "accepted" }) });
    void tap.mutate().catch(() => undefined);

    const say = () => {
      const state = callStateOf(tap.getCurrentResult());
      const kept = { silent: outboxSilentSize(), offline: outboxSize() - outboxSilentSize() };
      const queue = queueStateOf({ isOnline: onlineManager.isOnline(), calls: [state], kept });
      return { card: moveWords({ state }), line: queueWords(queue, Math.max(state === "sending" ? 0 : 1, outboxSize())) };
    };

    await vi.advanceTimersByTimeAsync(3_000);
    expect(tap.getCurrentResult().isPaused).toBe(true);
    expect(say()).toEqual({ card: OFFLINE_WORDS, line: "Нет связи · 1 в очереди" });

    // the network is back: the paused tap goes again — on its way, on the card and in the line
    onlineManager.setOnline(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(say()).toEqual({ card: SENDING_WORDS, line: "Отправляю · 1 в очереди" });

    // the phone counts itself online, and the try fails for the network: «Ждёт связи» and «Нет связи»
    fail(new TypeError("Failed to fetch"));
    await vi.advanceTimersByTimeAsync(10);
    expect(tap.getCurrentResult().isPaused).toBe(false);
    expect(say()).toEqual({ card: OFFLINE_WORDS, line: "Нет связи · 1 в очереди" });
    queryClient.unmount();
  });
});

describe("«Отправил» only when all of it was taken (D-266)", () => {
  it("the queue emptied on a phone online, nothing turned down since it began to go", () => {
    expect(saysSent({ was: true, draining: false, isOnline: true, turnedDown: 4, since: 4 })).toBe(true);
  });

  it("its last tap refused or failed: the line says nothing — the refusal says itself", () => {
    expect(saysSent({ was: true, draining: false, isOnline: true, turnedDown: 5, since: 4 })).toBe(false);
  });

  it("not a moment of sending: back online with nothing waiting, or still going, or offline", () => {
    expect(saysSent({ was: false, draining: false, isOnline: true, turnedDown: 0, since: 0 })).toBe(false);
    expect(saysSent({ was: true, draining: true, isOnline: true, turnedDown: 0, since: 0 })).toBe(false);
    expect(saysSent({ was: true, draining: false, isOnline: false, turnedDown: 0, since: 0 })).toBe(false);
  });
});
