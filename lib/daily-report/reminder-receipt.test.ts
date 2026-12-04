import { describe, expect, it } from "vitest";

import { reminderReceipt } from "./format";
import type { DailyReportReminder } from "./types";

// 17:32 Aqtobe (UTC+5)
const reminder = (patch: Partial<DailyReportReminder> = {}): DailyReportReminder => ({ at: "2026-11-18T12:32:00Z", by: "director", sent_at: null, seen_at: null, ...patch });
const DIRECTOR = { role: "director" as const };

describe("reminderReceipt — one receipt of a report reminder, phone and desk", () => {
  it("says what reached the person, never «не получил»", () => {
    expect(reminderReceipt(reminder({ seen_at: "2026-11-18T12:40:00Z", sent_at: "2026-11-18T12:33:00Z" }), DIRECTOR)).toBe("напомнил 17:32 · увидел");
    expect(reminderReceipt(reminder({ sent_at: "2026-11-18T12:33:00Z" }), DIRECTOR)).toBe("напомнил 17:32 · не открывал");
    expect(reminderReceipt(reminder({ by: "auto" }), DIRECTOR)).toBe("авто 17:32 · в очереди");
  });

  it("a reminder queued before the window opens waits for it — said where the window is known (the desk)", () => {
    expect(reminderReceipt(reminder(), DIRECTOR, "08:00")).toBe("напомнил 17:32 · уйдёт в 8:00");
    // the phone does not read the window: the same reminder stays «в очереди»
    expect(reminderReceipt(reminder(), DIRECTOR)).toBe("напомнил 17:32 · в очереди");
    // once sent, the window no longer matters
    expect(reminderReceipt(reminder({ sent_at: "2026-11-19T03:00:00Z" }), DIRECTOR, "08:00")).toBe("напомнил 17:32 · не открывал");
  });
});
