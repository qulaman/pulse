import { describe, expect, it } from "vitest";

import { QUEUE_CAP_MS, queueBudgetMs, SWEEP_MARGIN_MS } from "./budget";

describe("queueBudgetMs — the push queue gets min(40 s, deadline − elapsed)", () => {
  it("fast ticks: the whole 40 s", () => {
    expect(queueBudgetMs(0, 60)).toBe(QUEUE_CAP_MS);
    expect(queueBudgetMs(1_200, 60)).toBe(QUEUE_CAP_MS);
    expect(queueBudgetMs(5_000, 60)).toBe(QUEUE_CAP_MS);
  });

  it("slow ticks: only what is left before the margin", () => {
    // 60 s − 15 s margin = 45 s deadline
    expect(queueBudgetMs(20_000, 60)).toBe(25_000);
    expect(queueBudgetMs(44_000, 60)).toBe(1_000);
  });

  it("past the deadline: nothing, never negative", () => {
    expect(queueBudgetMs(60_000 - SWEEP_MARGIN_MS, 60)).toBe(0);
    expect(queueBudgetMs(59_000, 60)).toBe(0);
    expect(queueBudgetMs(120_000, 60)).toBe(0);
  });

  it("ends before the kill with the margin to spare", () => {
    for (const elapsed of [0, 3_000, 10_000, 30_000, 44_999]) {
      expect(elapsed + queueBudgetMs(elapsed, 60) + SWEEP_MARGIN_MS).toBeLessThanOrEqual(60_000);
    }
  });

  it("follows the route's own limit", () => {
    expect(queueBudgetMs(0, 300)).toBe(QUEUE_CAP_MS);
    expect(queueBudgetMs(0, 30)).toBe(15_000);
    expect(queueBudgetMs(-5, 60)).toBe(QUEUE_CAP_MS);
  });
});
