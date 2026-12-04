import { describe, expect, it } from "vitest";

import { statsByModel } from "./format";
import type { LabCall, LabRow } from "./rows";

function call(model: string, ok: boolean, tokens = 0): LabCall {
  return { model, provider: "test", ok, input_tokens: tokens, cache_read_tokens: 1, cache_write_tokens: 2, output_tokens: 3, reasoning_tokens: 4, latency_ms: 100, cost: 0.5 };
}

function row(calls: LabCall[]): LabRow {
  return { parse: { calls } } as unknown as LabRow;
}

describe("the lab's comparison per model (D-63)", () => {
  it("sums the calls that answered, counts the failed apart, most used first", () => {
    const stats = statsByModel([row([call("a", true, 10), call("b", true, 5)]), row([call("b", true, 7), call("b", false), call("a", false)])]);
    expect(stats.map((stat) => stat.model)).toEqual(["b", "a"]);
    expect(stats[0]).toEqual({ model: "b", calls: 2, failed: 1, input: 12, cache: 2, cacheWrite: 4, output: 6, reasoning: 8, ms: 200, cost: 1 });
    expect(stats[1]).toEqual({ model: "a", calls: 1, failed: 1, input: 10, cache: 1, cacheWrite: 2, output: 3, reasoning: 4, ms: 100, cost: 0.5 });
  });

  it("nothing priced yet — nothing to compare", () => {
    expect(statsByModel([])).toEqual([]);
  });
});
