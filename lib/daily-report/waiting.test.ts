import { describe, expect, it } from "vitest";

import { NetworkError } from "@/lib/net";

import { submitWaiting, type SubmitState } from "./waiting";

const input = (date: string, key = `k-${date}`) => ({ date, summary: "сделал", client_request_id: key, arrived_at: null, left_at: null });

function state(overrides: Partial<SubmitState> & { variables: unknown }): SubmitState {
  return { status: "pending", isPaused: false, failureReason: null, error: null, ...overrides };
}

const keptAll = () => true;
const keptNone = () => false;

describe("submitWaiting — «Сдан · ждёт связи» (D-130, D-266)", () => {
  it("a submit paused offline, or retrying a dead network, is handed in on the phone", () => {
    expect(submitWaiting([state({ isPaused: true, variables: input("2026-12-09") })], "2026-12-09", keptNone)).toBe(true);
    expect(submitWaiting([state({ failureReason: new NetworkError(), variables: input("2026-12-09") })], "2026-12-09", keptNone)).toBe(true);
  });

  it("yesterday's hand-in that never got through is not today's report", () => {
    const yesterday = state({ status: "error", error: new NetworkError(), variables: input("2026-12-08") });
    expect(submitWaiting([yesterday], "2026-12-09", keptAll)).toBe(false);
    // and on its own day it still is
    expect(submitWaiting([yesterday], "2026-12-08", keptAll)).toBe(true);
  });

  it("given up on for this session: waiting only while the outbox still keeps its key", () => {
    const given = state({ status: "error", error: new NetworkError(), variables: input("2026-12-09", "k1") });
    expect(submitWaiting([given], "2026-12-09", (key) => key === "k1")).toBe(true);
    // sent on a replay, refused or a day old — the outbox let it go: not «сдан»
    expect(submitWaiting([given], "2026-12-09", keptNone)).toBe(false);
  });

  it("a refusal or a landed submit is not waiting; the latest submit of the day decides", () => {
    expect(submitWaiting([state({ status: "error", error: new Error("Так нельзя"), variables: input("2026-12-09") })], "2026-12-09", keptAll)).toBe(false);
    const states = [
      state({ status: "error", error: new NetworkError(), variables: input("2026-12-09", "a") }),
      state({ status: "success", variables: input("2026-12-09", "b") }),
    ];
    expect(submitWaiting(states, "2026-12-09", keptAll)).toBe(false);
  });

  it("without a day it reads the latest submit of any day (the row's own check of its provisional report)", () => {
    expect(submitWaiting([state({ isPaused: true, variables: input("2026-12-08") })], undefined, keptNone)).toBe(true);
    expect(submitWaiting([], undefined, keptAll)).toBe(false);
  });
});
