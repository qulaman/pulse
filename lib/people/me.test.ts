import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchMe, retryMe, retryMeDelay } from "./me";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("who is signed in is asked until it answers (D-255)", () => {
  it("a server that did not answer is asked again, ever more rarely, at most once a minute", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 502 })));
    const error = await fetchMe().catch((thrown: unknown) => thrown);
    for (const count of [0, 1, 5, 50]) expect(retryMe(count, error)).toBe(true);
    expect([0, 1, 2, 3, 4, 5, 10].map(retryMeDelay)).toEqual([2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000]);
  });

  it("a refusal of who asks (401, 403) is not asked again", async () => {
    for (const status of [401, 403]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status })));
      const error = await fetchMe().catch((thrown: unknown) => thrown);
      expect(retryMe(0, error)).toBe(false);
    }
  });
});
