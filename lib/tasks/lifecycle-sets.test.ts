import { describe, expect, it } from "vitest";

import { CLOSED_STATUSES, IN_HAND, IN_PLAY, isClosed, isWorking, LIVE_SUBTASK, ON_BOARD, ON_WALL, TAKEN_UP, TO_DO, WORKING } from "./lifecycle";
import type { TaskStatus } from "./status-text";

const sorted = (statuses: Iterable<string>) => [...statuses].sort();

// the sets must agree with SQL (`transition_task`'s `subtask_open`, `tv_control`, the paged closed lists):
// membership is pinned here, order is not
describe("task status sets", () => {
  it("say each status once, by what it means", () => {
    expect(sorted(WORKING)).toEqual(["accepted", "in_progress", "rework", "sent"]);
    expect(sorted(TAKEN_UP)).toEqual(["accepted", "in_progress", "rework"]);
    expect(sorted(IN_HAND)).toEqual(["accepted", "in_progress", "pending_review", "rework", "sent"]);
    expect(sorted(ON_BOARD)).toEqual(["accepted", "declined", "in_progress", "pending_review", "rework", "sent"]);
    expect(sorted(TO_DO)).toEqual(["accepted", "in_progress", "rework", "scheduled", "sent"]);
    expect(sorted(IN_PLAY)).toEqual(["accepted", "declined", "in_progress", "pending_review", "rework", "scheduled", "sent"]);
    expect(sorted(LIVE_SUBTASK)).toEqual(["accepted", "in_progress", "pending_review", "rework", "scheduled", "sent"]);
    expect(sorted(CLOSED_STATUSES)).toEqual(["declined", "done", "revoked"]);
    expect(sorted(ON_WALL)).toEqual(["accepted", "done", "in_progress", "pending_review", "rework", "sent"]);
  });

  it("an open task is never closed, and in play is everything but done and recalled", () => {
    const all: TaskStatus[] = ["scheduled", "sent", "accepted", "in_progress", "pending_review", "done", "rework", "declined", "revoked"];
    for (const status of all) {
      expect(IN_PLAY.includes(status)).toBe(status !== "done" && status !== "revoked");
      if (isWorking(status)) expect(isClosed(status)).toBe(false);
    }
    expect(isClosed("whatever")).toBe(false);
  });
});
