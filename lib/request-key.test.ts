import { describe, expect, it } from "vitest";

import { callKey, forgetRequestKey, requestKey, spendRequestKey, withRequestKey } from "./request-key";

describe("requestKey", () => {
  it("keeps one key for the same action until it has landed", () => {
    const first = requestKey("award:u1:5:помощь");
    expect(requestKey("award:u1:5:помощь")).toBe(first);
    expect(requestKey("award:u2:5:помощь")).not.toBe(first);
    forgetRequestKey("award:u1:5:помощь");
    expect(requestKey("award:u1:5:помощь")).not.toBe(first);
  });

  it("is the same action only for a while: the same words an hour later are a new one", () => {
    const at = Date.UTC(2026, 11, 4, 9, 0);
    const first = requestKey("nudge:e7", at);
    expect(requestKey("nudge:e7", at + 9 * 60_000)).toBe(first);
    // counted from the last time it was asked for
    expect(requestKey("nudge:e7", at + 18 * 60_000)).toBe(first);
    expect(requestKey("nudge:e7", at + 80 * 60_000)).not.toBe(first);
  });

  it("is let go by the key itself once the call under it has landed", () => {
    const first = requestKey("assign:n1:u1:false");
    spendRequestKey(first);
    expect(requestKey("assign:n1:u1:false")).not.toBe(first);
  });

  it("a failed call keeps its key for the next tap; a landed one lets it go", async () => {
    const seen: string[] = [];
    await expect(
      withRequestKey("ask:e1:где", async (key) => {
        seen.push(key);
        throw new Error("Failed to fetch");
      }),
    ).rejects.toThrow();
    await withRequestKey("ask:e1:где", async (key) => {
      seen.push(key);
    });
    await withRequestKey("ask:e1:где", async (key) => {
      seen.push(key);
    });
    expect(seen[1]).toBe(seen[0]);
    expect(seen[2]).not.toBe(seen[0]);
  });
});

describe("callKey", () => {
  it("is one per variables object: the retries of a call share it, the next call does not", () => {
    const call = { taskId: "t1", code: "fire" };
    expect(callKey(call)).toBe(callKey(call));
    expect(callKey({ ...call })).not.toBe(callKey(call));
  });
});
