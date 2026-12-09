import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env.public", () => ({ getPublicEnv: () => ({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: "BOk" }) }));

const registration = vi.hoisted(() => ({
  pushManager: { getSubscription: async () => ({ endpoint: "https://push.example/abc", options: {} }) as unknown },
}));
vi.mock("@/lib/offline/worker", () => ({ registerServiceWorker: async () => registration }));

import { FORGET_DEVICE_MS, forgetThisDevice } from "./client";

/** A browser that has notifications allowed and a subscription of this server's key. */
function stubBrowser(permission: NotificationPermission = "granted") {
  const store = new Map<string, string>([["pulse.push.synced", "1"]]);
  const Notification = { permission };
  vi.stubGlobal("Notification", Notification);
  vi.stubGlobal("window", {
    PushManager: class {},
    Notification,
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
  });
  vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve(registration) }, userAgent: "test" });
  return store;
}

beforeEach(() => {
  registration.pushManager.getSubscription = async () => ({ endpoint: "https://push.example/abc", options: {} });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("forgetThisDevice — a sign-out lets go of this device's pushes (D-266)", () => {
  it("the server said yes: forgotten, and the sync stamp goes", async () => {
    const store = stubBrowser();
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    expect(await forgetThisDevice()).toBe("forgotten");
    expect(fetch).toHaveBeenCalledWith("/api/push/subscribe", expect.objectContaining({ method: "DELETE" }));
    expect(store.has("pulse.push.synced")).toBe(false);
  });

  it("the server refused or the network is dead: failed — never taken for done", async () => {
    stubBrowser();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    expect(await forgetThisDevice()).toBe("failed");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await forgetThisDevice()).toBe("failed");
  });

  it("waits up to 5 s for the answer, then says failed and aborts the call", async () => {
    vi.useFakeTimers();
    stubBrowser();
    let aborted = false;
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(new DOMException("aborted", "AbortError"));
        });
      })),
    );
    let outcome: string | null = null;
    void forgetThisDevice().then((value) => {
      outcome = value;
    });
    await vi.advanceTimersByTimeAsync(FORGET_DEVICE_MS - 1);
    expect(outcome).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(outcome).toBe("failed");
    expect(aborted).toBe(true);
  });

  it("nothing to let go: no permission, or no subscription in this browser", async () => {
    stubBrowser("default");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await forgetThisDevice()).toBe("none");
    stubBrowser();
    registration.pushManager.getSubscription = async () => null;
    expect(await forgetThisDevice()).toBe("none");
    expect(fetch).not.toHaveBeenCalled();
  });
});
