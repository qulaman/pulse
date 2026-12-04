import type { Database } from "@/lib/supabase/types";
import { counted, DAYS_FORMS, MINUTES_FORMS, pluralRu, POINTS_FORMS, TIMES_FORMS } from "@/lib/text/plural";

type OrderStatus = Database["public"]["Enums"]["order_status"];

/** Chip tones the shop uses; a subset of components/ui/Chip's palette. */
export type ShopTone = "warn" | "accent" | "ok" | "muted";

/**
 * What an order's status means to a person. The employee and the storekeeper are shown the same
 * word — «подтверждён» means to both that the points are taken and the thing is not in hand yet.
 */
export const ORDER_STATUS: Record<OrderStatus, { text: string; tone: ShopTone }> = {
  pending: { text: "Ждёт подтверждения", tone: "warn" },
  approved: { text: "Подтверждён", tone: "accent" },
  delivered: { text: "Выдан", tone: "ok" },
  cancelled: { text: "Отменён", tone: "muted" },
};

/** Declension: 1 очко, 2 очка, 5 очков. */
export function pointsWord(n: number): string {
  return pluralRu(n, POINTS_FORMS);
}

/** How much more to save for the item; 0 — enough already. */
export function shortfall(price: number, balance: number): number {
  return Math.max(0, price - balance);
}

/** How full the saving bar is, 0…100. */
export function progressPct(price: number, balance: number): number {
  if (price <= 0) return 100;
  const pct = (balance / price) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

/** The order can still be cancelled by its author: until the storekeeper confirms it (D-37). */
export function cancellableByOwner(status: OrderStatus): boolean {
  return status === "pending";
}

/** The order is still the storekeeper's work — it waits in the hand-out queue. */
/** The orders that wait for the one looking at them: open, and not their own. */
export function ordersWaiting<T extends { status: OrderStatus; user_id: string }>(orders: readonly T[], meId: string | undefined): T[] {
  return orders.filter((order) => isOpenOrder(order.status) && order.user_id !== meId);
}

export function isOpenOrder(status: OrderStatus): boolean {
  return status === "pending" || status === "approved";
}

/**
 * How long the order has waited — in words, as a person would say it: «только что», «12 минут»,
 * «3 часа», «2 дня». The director cares not when it was ordered but how long it hangs.
 */
export function waitingRu(created: Date, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - created.getTime()) / 60_000);
  if (minutes < 2) return "только что";
  if (minutes < 60) return counted(minutes, MINUTES_FORMS);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${pluralRu(hours, ["час", "часа", "часов"])}`;
  const days = Math.floor(hours / 24);
  return counted(days, DAYS_FORMS);
}

/** The nearest reward by price that this balance cannot afford yet. */
export function nearestGoal(
  balance: number,
  items: { title: string; price: number; is_active: boolean }[],
): { title: string; missing: number } | null {
  const ahead = items
    .filter((item) => item.is_active && item.price > balance)
    .sort((a, b) => a.price - b.price)[0];
  return ahead ? { title: ahead.title, missing: ahead.price - balance } : null;
}

/* -------------------------------------------------------------------------- */
/* The shop's life: what is taken, what was handed out                            */
/* -------------------------------------------------------------------------- */

export type OrderFact = {
  item_id: string;
  status: OrderStatus;
  created_at: string;
  delivered_at: string | null;
};

/** How many times a reward was taken: every order counts but a cancelled one. */
export function takenCounts(orders: OrderFact[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const order of orders) {
    if (order.status === "cancelled") continue;
    counts[order.item_id] = (counts[order.item_id] ?? 0) + 1;
  }
  return counts;
}

/** How many rewards were handed out over the last `days` days — the screen's hero figure. */
export function deliveredInPeriod(orders: OrderFact[], now: Date = new Date(), days = 30): number {
  const from = now.getTime() - days * 86_400_000;
  return orders.filter(
    (order) => order.status === "delivered" && order.delivered_at !== null && new Date(order.delivered_at).getTime() >= from,
  ).length;
}

/** The latest hand-outs, the fresh ones first — the «кому что досталось» feed. */
export function recentDeliveries<T extends OrderFact>(orders: T[], limit = 3): T[] {
  return orders
    .filter((order) => order.status === "delivered" && order.delivered_at !== null)
    .sort((a, b) => new Date(b.delivered_at as string).getTime() - new Date(a.delivered_at as string).getTime())
    .slice(0, limit);
}

/** «взяли 3 раза» / «пока не брали» — the caption under the price on a tile. */
export function takenLabel(count: number): string {
  if (count === 0) return "пока не брали";
  return `взяли ${counted(count, TIMES_FORMS)}`;
}

/** The icons a reward is given in one tap — the phone's editor and the desk's alike, so an icon chosen on one is chosen on the other. */
export const ITEM_ICONS: readonly string[] = ["🎁", "🧥", "🦺", "🏖️", "💰", "☕", "🎟️", "🍽️", "🎧", "⛽", "📱", "🎫"];

/** The prices offered in one tap beside the price field. */
export const ITEM_PRICES: readonly number[] = [100, 200, 500, 1000, 2000];
