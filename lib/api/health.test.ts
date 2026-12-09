import { describe, expect, it, vi } from "vitest";

import { dbAnswers, HEALTH_CACHE_MS, rememberedFor } from "./health";

describe("rememberedFor — the probe's answer is kept 5 s", () => {
  it("a second ask inside 5 s does not go to the database", async () => {
    let clock = 0;
    const remembered = rememberedFor(HEALTH_CACHE_MS, () => clock);
    const check = vi.fn(async () => true);

    expect(await remembered(check)).toBe(true);
    clock = 4_999;
    expect(await remembered(check)).toBe(true);
    expect(check).toHaveBeenCalledTimes(1);

    clock = 5_000;
    expect(await remembered(check)).toBe(true);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("a failure is kept the same way — a dead database is not asked again and again", async () => {
    let clock = 0;
    const remembered = rememberedFor(HEALTH_CACHE_MS, () => clock);
    const check = vi.fn(async () => false);
    expect(await remembered(check)).toBe(false);
    clock = 3_000;
    expect(await remembered(check)).toBe(false);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("asks while a check runs share it: one query for a burst", async () => {
    const remembered = rememberedFor(HEALTH_CACHE_MS, () => 0);
    let finish: (value: boolean) => void = () => undefined;
    const check = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    const burst = [remembered(check), remembered(check), remembered(check)];
    finish(true);
    expect(await Promise.all(burst)).toEqual([true, true, true]);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("a check that throws counts as down and is kept too", async () => {
    const remembered = rememberedFor(HEALTH_CACHE_MS, () => 0);
    const check = vi.fn(async () => Promise.reject(new Error("boom")));
    expect(await remembered(check)).toBe(false);
    expect(await remembered(check)).toBe(false);
    expect(check).toHaveBeenCalledTimes(1);
  });
});

describe("dbAnswers — the liveness probe of the database", () => {
  it("is true when the query came back without an error", async () => {
    expect(await dbAnswers(async () => ({ error: null }))).toBe(true);
  });

  it("is false when the query came back with an error", async () => {
    expect(await dbAnswers(async () => ({ error: { message: "connection refused" } }))).toBe(false);
  });

  it("is false when the probe throws, even before it returns a promise", async () => {
    expect(
      await dbAnswers(() => {
        throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
      }),
    ).toBe(false);
    expect(await dbAnswers(async () => Promise.reject(new Error("fetch failed")))).toBe(false);
  });

  it("is false past the limit and aborts the hanging query", async () => {
    let signal: AbortSignal | undefined;
    const started = Date.now();
    const answer = await dbAnswers((given) => {
      signal = given;
      return new Promise(() => undefined);
    }, 30);
    expect(answer).toBe(false);
    expect(signal?.aborted).toBe(true);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("does not abort a query that answered in time", async () => {
    let signal: AbortSignal | undefined;
    const answer = await dbAnswers(async (given) => {
      signal = given;
      return { error: null };
    }, 1_000);
    expect(answer).toBe(true);
    expect(signal?.aborted).toBe(false);
  });
});
