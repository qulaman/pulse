import { afterEach, describe, expect, it, vi } from "vitest";

import { codeLeft } from "@/lib/login-code/code";
import { elapsedSince } from "@/lib/voice/stages";

import { clockOfSeconds } from "./duration";

describe("clockOfSeconds", () => {
  it("writes whole seconds as m:ss", () => {
    expect(clockOfSeconds(0)).toBe("0:00");
    expect(clockOfSeconds(7)).toBe("0:07");
    expect(clockOfSeconds(65)).toBe("1:05");
    expect(clockOfSeconds(761)).toBe("12:41");
  });
});

describe("codeLeft — what is left on a sign-in code", () => {
  it("counts a second begun, never below zero", () => {
    expect(codeLeft(900_000)).toBe("15:00");
    expect(codeLeft(1)).toBe("0:01");
    expect(codeLeft(60_001)).toBe("1:01");
    expect(codeLeft(-5_000)).toBe("0:00");
  });
});

describe("elapsedSince — the recording's clock", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts whole seconds since the start; no start — 0:00", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    expect(elapsedSince(null)).toBe("0:00");
    expect(elapsedSince(1_000_000 - 65_900)).toBe("1:05");
    expect(elapsedSince(1_000_000 + 5_000)).toBe("0:00");
  });
});
