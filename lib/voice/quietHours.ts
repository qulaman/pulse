import { aqtobeMinutes } from "@/lib/ai/time";
import { useDeliveryWindow } from "@/lib/points/queries";
import { useHydrated } from "@/lib/useHydrated";

/**
 * Delivery window 08:00–21:00 Asia/Aqtobe (D-38). The authority is the RPC; this copy
 * only decides what /confirm promises the director before the batch leaves.
 * Aqtobe is a fixed +05:00 all year, so the offset is arithmetic, not a timezone lookup.
 */

export const WINDOW_OPEN_HOUR = 8;
export const WINDOW_CLOSE_HOUR = 21;

/** The company's window as stored in `company.settings.delivery_window` («HH:MM» strings). */
export type DeliveryWindow = { from?: string | null; to?: string | null };

/**
 * Minutes since midnight for «HH:MM»; a malformed value falls back to the default hour. «24:00»
 * is the end of the day (lib/settings.ts accepts it for «до конца суток»): 1440, never past it.
 */
export function minutesOf(value: string | null | undefined, fallbackHour: number): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value ?? "");
  if (!match) return fallbackHour * 60;
  const hours = Math.min(24, Number(match[1]));
  const minutes = Math.min(59, Number(match[2]));
  return Math.min(24 * 60, hours * 60 + minutes);
}

export function isWithinDeliveryWindow(now: Date = new Date(), window?: DeliveryWindow): boolean {
  const minute = aqtobeMinutes(now);
  const open = minutesOf(window?.from, WINDOW_OPEN_HOUR);
  const close = minutesOf(window?.to, WINDOW_CLOSE_HOUR);
  return minute >= open && minute < close;
}

/**
 * Outside the company's delivery window a batch waits for the morning (D-38): `quiet`, and the hour
 * the window opens. Read after hydration — the server knows neither the hour nor the window.
 */
export function useQuietHours(): { quiet: boolean; opensAt: string } {
  const hydrated = useHydrated();
  const window = useDeliveryWindow().data ?? undefined;
  return { quiet: hydrated && !isWithinDeliveryWindow(new Date(), window), opensAt: window?.from ?? `0${WINDOW_OPEN_HOUR}:00` };
}

/**
 * The hold policy itself lives in the database (D-51 §2): trigger
 * `notification_deliveries_deliver_after` stamps every outbox row with the moment it may
 * leave, from the company window, for the kinds an employee should not hear at night. This
 * module only mirrors the window for what /confirm promises before the batch goes.
 */
