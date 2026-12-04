/** The lab's numbers in one style (D-63, D-138): the models tab, the parser tab and its API. */

import type { LabRow } from "@/lib/lab/rows";

export function usd(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (value === 0) return "$0";
  return value < 0.001 ? `$${value.toFixed(5)}` : `$${value.toFixed(4)}`;
}

/** A share as «97,6 %». */
export function pct(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `${(value * 100).toFixed(1).replace(".", ",")} %`;
}

/** One model's calls summed: tokens, time and cost of the calls that answered, and how many failed. */
export type ModelStat = { model: string; calls: number; failed: number; input: number; cache: number; cacheWrite: number; output: number; reasoning: number; ms: number; cost: number };

/** Per model across every priced call: the comparison the lab exists for. Most used first. */
export function statsByModel(rows: LabRow[]): ModelStat[] {
  const map = new Map<string, ModelStat>();
  for (const row of rows) {
    for (const call of row.parse.calls) {
      const stat = map.get(call.model) ?? { model: call.model, calls: 0, failed: 0, input: 0, cache: 0, cacheWrite: 0, output: 0, reasoning: 0, ms: 0, cost: 0 };
      if (call.ok) {
        stat.calls += 1;
        stat.input += call.input_tokens;
        stat.cache += call.cache_read_tokens;
        stat.cacheWrite += call.cache_write_tokens;
        stat.output += call.output_tokens;
        stat.reasoning += call.reasoning_tokens;
        stat.ms += call.latency_ms;
        stat.cost += call.cost ?? 0;
      } else stat.failed += 1;
      map.set(call.model, stat);
    }
  }
  return [...map.values()].sort((a, b) => b.calls - a.calls);
}

/** «20.10, 14:05» on the company's wall clock. */
export function whenAqtobe(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    timeZone: "Asia/Aqtobe",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
