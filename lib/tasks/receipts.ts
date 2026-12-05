"use client";

import { keepPreviousData } from "@tanstack/react-query";

import { humanAqtobe } from "@/lib/ai/time";
import { heldKeys, whenHeld, type HeldRow } from "@/lib/tasks/held";
import { useRealtimeQuery } from "@/lib/realtime/useRealtimeQuery";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/types";

/**
 * The receipt of the last message the director sent in a thread (принцип 8, D-32):
 * «отправлено / увидел / прочитал», never «не получил» — Web Push does not confirm
 * delivery. The row is the outbox row the trigger queued for the other side.
 */

export type DeliveryRow = Database["public"]["Tables"]["notification_deliveries"]["Row"];

export type ReceiptTone = "ok" | "muted" | "warn";
/** `held` — the words wait for the morning, and the director may send them now (D-129). */
export type Receipt = { text: string; tone: ReceiptTone; held?: true };

export const receiptKeys = (taskId: string) => ["thread-receipt", taskId] as const;

/** «сегодня 09:14» reads as «не открывал с 09:14» once today is dropped. */
function at(iso: string, now: Date): string {
  return humanAqtobe(new Date(iso), now).replace(/^сегодня /, "");
}

/**
 * One line under the director’s last word. Pure — the clock comes in, so the wording
 * is unit-tested. Null when there is nothing honest to say yet (just queued, inside the
 * window: the phone has not been reached and no promise can be made).
 */
export function receiptLine(delivery: DeliveryRow | null | undefined, now: Date = new Date()): Receipt | null {
  if (!delivery) return null;
  if (delivery.acted_at) return { text: `прочитал ${at(delivery.acted_at, now)}`, tone: "ok" };
  if (delivery.seen_at) return { text: `увидел ${at(delivery.seen_at, now)}`, tone: "muted" };
  if (delivery.status === "sent" && delivery.sent_at) {
    return { text: `не открывал с ${at(delivery.sent_at, now)}`, tone: "warn" };
  }
  if (delivery.status === "failed" && delivery.last_error === "no_subscription") {
    return { text: "уведомления не включены", tone: "warn" };
  }
  if (delivery.status === "queued" && delivery.deliver_after && new Date(delivery.deliver_after) > now) {
    // quiet hours (D-38): the words wait for the morning, and the director is told so —
    // «отправлю в 08:00» today, «отправлю завтра 08:00» when a day word comes with it
    return { text: `отправлю ${whenHeld(delivery.deliver_after, now)}`, tone: "muted", held: true };
  }
  return null;
}

/**
 * The newest message receipt of a thread, live. Only the director asks: RLS gives a
 * person their own rows and the director the company’s, so an employee would read
 * their own receipt and mistake it for the other side’s (§0 п.7 — the employee sees
 * no ticks until the owner says otherwise).
 */
export function useThreadReceipt(taskId: string, enabled: boolean, meId: string | undefined) {
  return useRealtimeQuery<DeliveryRow | null, DeliveryRow>({
    queryKey: receiptKeys(taskId),
    queryFn: async () => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase
        .from("notification_deliveries")
        .select("*")
        .eq("task_id", taskId)
        .eq("event_kind", "message")
        // the other side's receipt: after the employee writes, the newest `message` row of
        // the task is the one addressed to the director, and its seen_at is their own
        .neq("user_id", meId ?? "")
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) throw new Error(error.message);
      return data?.[0] ?? null;
    },
    channel: { table: "notification_deliveries", filter: `task_id=eq.${taskId}` },
    enabled: enabled && Boolean(meId),
  });
}

export type TaskDelivery = { receipt: DeliveryRow | null; held: HeldRow[] };

/**
 * The newest «task_sent» delivery of a task and what the task still holds for the morning
 * to its assignee (D-129), live; idle while no task is given. One query, one channel.
 */
export function useTaskDelivery(taskId: string | null, assigneeId: string | null = null) {
  return useRealtimeQuery<TaskDelivery, DeliveryRow>({
    queryKey: [...heldKeys.task(taskId ?? ""), assigneeId ?? ""],
    queryFn: async () => {
      const supabase = createBrowserSupabase();
      const [receipt, held] = await Promise.all([
        supabase
          .from("notification_deliveries")
          .select("*")
          .eq("task_id", taskId as string)
          .eq("event_kind", "task_sent")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        assigneeId
          ? supabase
              .from("notification_deliveries")
              .select("event_kind, deliver_after, created_at")
              .eq("task_id", taskId as string)
              .eq("user_id", assigneeId)
              .eq("status", "queued")
              .gt("deliver_after", new Date().toISOString())
          : Promise.resolve({ data: [] as HeldRow[], error: null }),
      ]);
      if (receipt.error) throw new Error(receipt.error.message);
      if (held.error) throw new Error(held.error.message);
      return { receipt: receipt.data, held: (held.data ?? []) as HeldRow[] };
    },
    channel: { table: "notification_deliveries", filter: `task_id=eq.${taskId ?? ""}` },
    enabled: Boolean(taskId),
  });
}

/**
 * The newest «task_sent» receipt of many tasks at once, by task id — the desk's table asks for
 * every not yet accepted row with one query and one channel instead of one per row (D-153).
 * Live: any change of a «task_sent» delivery takes a fresh read; the rows stay while it lands.
 */
export function useTaskReceipts(taskIds: readonly string[], enabled = true) {
  const ids = [...taskIds].sort();
  return useRealtimeQuery<Record<string, DeliveryRow>, DeliveryRow>({
    queryKey: ["task-receipts", ids.join(",")],
    queryFn: async () => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase
        .from("notification_deliveries")
        .select("*")
        .in("task_id", ids)
        .eq("event_kind", "task_sent")
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return newestByTask(data ?? []);
    },
    // the company's socket, the kind checked here: a socket of one kind was checked against every company (D-255)
    channel: { table: "notification_deliveries", where: { event_kind: "task_sent" } },
    enabled: enabled && ids.length > 0,
    placeholderData: keepPreviousData,
  });
}

/** The first row of each task in a newest-first list. Pure, for the test. */
export function newestByTask(rows: readonly DeliveryRow[]): Record<string, DeliveryRow> {
  const out: Record<string, DeliveryRow> = {};
  for (const row of rows) {
    if (row.task_id && !(row.task_id in out)) out[row.task_id] = row;
  }
  return out;
}
