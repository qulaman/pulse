import { afterEach, describe, expect, it, vi } from "vitest";

import { seenSet } from "./seenSet";

const DAY = 24 * 60 * 60_000;

function stubStorage(): Map<string, string> {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    },
  });
  return data;
}

describe("seenSet — what this browser has already rung", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("keeps the keys under its own storage key, as { key: when }, and reads them back", () => {
    vi.useFakeTimers();
    vi.setSystemTime(10 * DAY);
    const data = stubStorage();
    const rang = seenSet("pulse.test.rang", 2 * DAY);
    rang.add(["a", "b"]);
    expect(JSON.parse(data.get("pulse.test.rang")!)).toEqual({ a: 10 * DAY, b: 10 * DAY });
    // another page of the same browser sees them
    expect(seenSet("pulse.test.rang", 2 * DAY).all()).toEqual(new Set(["a", "b"]));
    // another caller's key is another memory
    expect(seenSet("pulse.test.other", 2 * DAY).all()).toEqual(new Set());
  });

  it("forgets what rang longer ago than it keeps, and drops it on the next write", () => {
    vi.useFakeTimers();
    vi.setSystemTime(10 * DAY);
    const data = stubStorage();
    data.set("pulse.test.rang", JSON.stringify({ old: 7 * DAY, fresh: 9 * DAY, junk: "x" }));
    const rang = seenSet("pulse.test.rang", 2 * DAY);
    expect(rang.all()).toEqual(new Set(["fresh"]));
    rang.add(["new"]);
    expect(Object.keys(JSON.parse(data.get("pulse.test.rang")!)).sort()).toEqual(["fresh", "new"]);
  });

  it("a browser that keeps nothing still never rings twice in this page", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("SecurityError");
        },
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
      },
    });
    const rang = seenSet("pulse.test.rang", 2 * DAY);
    expect(rang.all()).toEqual(new Set());
    rang.add(["a"]);
    expect(rang.all()).toEqual(new Set(["a"]));
  });
});
