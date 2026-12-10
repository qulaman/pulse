import { describe, expect, it } from "vitest";

import { STATE_COLORS } from "@/lib/brand-color";
import { colors } from "@/lib/design/tokens";

import type { TaskStatus } from "./status-text";
import { deadlineToneOf, toneOf, TONE_VAR, type Tone } from "./tone";

const OPEN: TaskStatus[] = ["sent", "accepted", "rework", "pending_review"];

describe("toneOf — the one map of states (D-194, D-267)", () => {
  it("whoever gave the task: grey until somebody answers, amber once it needs him, green in work, amber to check, orange returned", () => {
    expect(toneOf("sent", false)).toBe("muted");
    expect(toneOf("sent", false, { attention: true })).toBe("warn");
    expect(toneOf("accepted", false)).toBe("ok");
    expect(toneOf("in_progress", false)).toBe("ok");
    expect(toneOf("pending_review", false)).toBe("warn");
    expect(toneOf("rework", false)).toBe("redo");
    expect(toneOf("done", false)).toBe("gold");
    expect(toneOf("declined", false)).toBe("danger");
    expect(toneOf("revoked", false)).toBe("muted");
    expect(toneOf("scheduled", false)).toBe("muted");
  });

  it("the holder: a new order blue, a return orange, work green, handed in grey — four stages, four colours", () => {
    const mine = { mine: true };
    expect(toneOf("sent", false, mine)).toBe("fresh");
    expect(toneOf("rework", false, mine)).toBe("redo");
    expect(toneOf("accepted", false, mine)).toBe("ok");
    expect(toneOf("pending_review", false, mine)).toBe("muted");
    expect(new Set(OPEN.map((status) => toneOf(status, false, mine))).size).toBe(OPEN.length);
  });

  it("past the deadline everything is red, except the holder's two that wait for a tap and the work already handed in", () => {
    for (const status of OPEN) expect(toneOf(status, true)).toBe("danger");
    expect(toneOf("accepted", true, { mine: true })).toBe("danger");
    // the card keeps the colour of its stage: the deadline's own pill says it is late
    expect(toneOf("sent", true, { mine: true })).toBe("fresh");
    expect(toneOf("rework", true, { mine: true })).toBe("redo");
    expect(toneOf("pending_review", true, { mine: true })).toBe("muted");
  });

  it("«Принял» repaints the task for its holder at any deadline", () => {
    for (const overdue of [false, true]) expect(toneOf("accepted", overdue, { mine: true })).not.toBe(toneOf("sent", overdue, { mine: true }));
  });

  it("the brand colour never says a state", () => {
    const statuses: TaskStatus[] = ["scheduled", "sent", "accepted", "in_progress", "pending_review", "rework", "done", "declined", "revoked"];
    for (const status of statuses) {
      for (const overdue of [false, true]) {
        for (const mine of [false, true]) {
          for (const attention of [false, true]) expect(toneOf(status, overdue, { mine, attention })).not.toBe("accent");
        }
      }
    }
  });

  it("the deadline's pill: grey far, amber inside a day, red past it — never the colour of a stage", () => {
    const now = new Date("2026-12-07T06:00:00Z");
    const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();
    expect(deadlineToneOf({ deadline: null, status: "sent" }, now)).toBe("muted");
    expect(deadlineToneOf({ deadline: at(72), status: "sent" }, now)).toBe("muted");
    expect(deadlineToneOf({ deadline: at(3), status: "sent" }, now)).toBe("warn");
    expect(deadlineToneOf({ deadline: at(-2), status: "rework" }, now)).toBe("danger");
  });
});

describe("the tokens of the map", () => {
  it("every tone has a variable of its own", () => {
    const tones = Object.keys(TONE_VAR) as Tone[];
    expect(tones.sort()).toEqual(["accent", "danger", "fresh", "gold", "muted", "ok", "redo", "relay", "warn"]);
    expect(new Set(Object.values(TONE_VAR)).size).toBe(tones.length);
  });

  it("the brand guard keeps away from the very colours the tokens hold", () => {
    const token: Record<(typeof STATE_COLORS)[number]["state"], string> = { ok: colors.ok, warn: colors.warn, danger: colors.danger, fresh: colors.fresh, redo: colors.redo, relay: colors.relay };
    for (const state of STATE_COLORS) expect(state.hex.toUpperCase()).toBe(token[state.state].toUpperCase());
  });
});
