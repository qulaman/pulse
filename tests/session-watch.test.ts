import { afterEach, describe, expect, it, vi } from "vitest";

import { signedOut, watchesSession } from "@/components/auth/SessionWatch";

describe("SessionWatch (D-135)", () => {
  it("watches the app's screens, including the wall", () => {
    for (const path of ["/pulse", "/feed", "/tasks/1", "/tv", "/profile", "/people/1/edit"]) {
      expect(watchesSession(path)).toBe(true);
    }
  });

  it("leaves the sign-in screens alone — a 401 there would send the screen to itself", () => {
    for (const path of ["/", "/login", "/c/wag", "/dev/tasks"]) {
      expect(watchesSession(path)).toBe(false);
    }
  });
});

describe("signedOut — the server's plain «no» (D-135, D-265)", () => {
  afterEach(() => vi.unstubAllGlobals());

  const answers = (status: number) => vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status })));

  it("a session taken away (401) and a person out of the team (403) are signed out", async () => {
    answers(401);
    expect(await signedOut()).toBe(true);
    answers(403);
    expect(await signedOut()).toBe(true);
  });

  it("a live sign-in is not", async () => {
    answers(200);
    expect(await signedOut()).toBe(false);
  });

  it("a server that fails or a lost network says nothing: the wall stays (D-255)", async () => {
    answers(503);
    expect(await signedOut()).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    expect(await signedOut()).toBe(false);
  });
});
