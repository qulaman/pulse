import { describe, expect, it } from "vitest";

import { heartbeatReceipt, isCommand, NIGHT_REFRESH_MS, pollEvery, rowVersion, type TvState } from "./queries";
import {
  nextRecoverMark,
  probeDelayMs,
  PROBE_MAX_MS,
  readRecoverMark,
  RECOVER_KEY,
  RELOAD_MAX_GAP_MS,
  reloadAllowedAt,
  serverAnswers,
} from "./recover";

type Event = Parameters<typeof rowVersion>[0];

const COMPANY = "11111111-1111-1111-1111-111111111111";
const row = { company_id: COMPANY, version: 7, seen_at: "2026-12-04T09:00:00.000Z", applied_version: 7 } as TvState;

function update(next: Record<string, unknown>): Event {
  return { eventType: "UPDATE", new: next, old: { company_id: COMPANY } } as unknown as Event;
}

describe("стена слышит своё сердцебиение, но не перечитывает всё от него", () => {
  it("команда поднимает версию — перечитать; сердцебиение версию не трогает — нет", () => {
    expect(isCommand(update({ ...row, version: 8 }), 7)).toBe(true);
    expect(isCommand(update({ ...row, seen_at: "2026-12-04T09:01:00Z" }), 7)).toBe(false);
    // an insert, a delete, a version not known yet — always re-read
    expect(isCommand({ eventType: "INSERT", new: row, old: {} } as unknown as Event, 7)).toBe(true);
    expect(isCommand({ eventType: "DELETE", new: {}, old: { company_id: COMPANY } } as unknown as Event, 7)).toBe(true);
    expect(isCommand(update({ ...row }), null)).toBe(true);
    expect(rowVersion(update({ ...row, version: "8" }))).toBeNull();
  });

  it("квитанция сердцебиения ложится на строку без чтения; всё остальное — чтение", () => {
    const beat = update({ ...row, seen_at: "2026-12-04T09:01:00.123456+00:00", applied_version: 7 });
    expect(heartbeatReceipt(beat, row)).toEqual({ seen_at: "2026-12-04T09:01:00.123Z", applied_version: 7 });
    // another command, no row in hand, another company's row, an unreadable time — read anew
    expect(heartbeatReceipt(update({ ...row, version: 8 }), row)).toBeNull();
    expect(heartbeatReceipt(beat, null)).toBeNull();
    expect(heartbeatReceipt(update({ ...row, company_id: "other" }), row)).toBeNull();
    expect(heartbeatReceipt(update({ ...row, seen_at: "вчера" }), row)).toBeNull();
    expect(heartbeatReceipt(update({ ...row, applied_version: "7" }), row)).toBeNull();
  });

  it("ночью опросы реже, днём — свои", () => {
    expect(pollEvery(20_000, false)).toBe(20_000);
    expect(pollEvery(20_000, true)).toBe(NIGHT_REFRESH_MS);
  });
});

describe("страница ошибки стены поднимает её сама", () => {
  it("спрашивает сервер всё реже, но не реже раза в минуту", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(probeDelayMs)).toEqual([5_000, 10_000, 20_000, 40_000, PROBE_MAX_MS, PROBE_MAX_MS, PROBE_MAX_MS]);
  });

  it("база отвечает — и вошедшим, и вышедшим; 5xx и тишина — ещё нет", () => {
    expect(serverAnswers(200)).toBe(true);
    expect(serverAnswers(401)).toBe(true);
    expect(serverAnswers(500)).toBe(false);
    expect(serverAnswers(503)).toBe(false);
    expect(serverAnswers(null)).toBe(false);
  });

  it("перезагрузки подряд ждут всё дольше, до десяти минут", () => {
    expect(reloadAllowedAt(null)).toBe(0);
    let mark = nextRecoverMark(null, 1_000);
    expect(reloadAllowedAt(mark)).toBe(31_000);
    mark = nextRecoverMark(mark, 40_000);
    expect(reloadAllowedAt(mark)).toBe(100_000);
    for (let i = 0; i < 10; i++) mark = nextRecoverMark(mark, 0);
    expect(reloadAllowedAt(mark)).toBe(RELOAD_MAX_GAP_MS);
  });

  it("отметка в sessionStorage читается, испорченная — как её нет", () => {
    const store = (value: string | null) => ({ getItem: (key: string) => (key === RECOVER_KEY ? value : null) });
    expect(readRecoverMark(store(JSON.stringify({ reloads: 2, at: 5 })))).toEqual({ reloads: 2, at: 5 });
    expect(readRecoverMark(store("{"))).toBeNull();
    expect(readRecoverMark(store(null))).toBeNull();
    expect(readRecoverMark(null)).toBeNull();
  });
});
