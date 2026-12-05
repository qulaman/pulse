"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/components/ui/Toast";
import { peopleKeys, type Person } from "@/lib/people/queries";
import { kickPush } from "@/lib/push/client";
import { useRealtimeListener, useRealtimeQuery } from "@/lib/realtime/useRealtimeQuery";
import { withRequestKey } from "@/lib/request-key";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/types";
import { heldKeys } from "@/lib/tasks/held";

type AnnouncementRow = Database["public"]["Tables"]["announcements"]["Row"];
type AckRow = Database["public"]["Tables"]["announcement_acks"]["Row"];

export type Announcement = AnnouncementRow & {
  author: { full_name: string } | null;
  acks: { user_id: string; created_at: string; user: { full_name: string } | null }[];
};

export const etherKeys = { feed: ["ether", "feed"] as const };

const SELECT =
  "*, author:profiles!announcements_author_id_fkey(full_name), acks:announcement_acks(user_id, created_at, user:profiles!announcement_acks_user_id_fkey(full_name))";

async function fetchFeed(): Promise<Announcement[]> {
  const supabase = createBrowserSupabase();
  const { data, error } = await supabase
    .from("announcements")
    .select(SELECT)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Эфир: announcements newest first, acks embedded; both tables feed the same query. */
export function useEther() {
  const query = useRealtimeQuery<Announcement[]>({
    queryKey: etherKeys.feed,
    queryFn: fetchFeed,
    channel: { table: "announcements" },
  });
  // An ack is a row of another table. It is written into the feed from the event itself: a
  // refetch per ack was the whole feed with every ack and name, on every open phone, times
  // the people acknowledging (D-126). The name comes from the people list when it is loaded.
  const queryClient = useQueryClient();
  useRealtimeListener<AckRow>(
    { table: "announcement_acks", event: "INSERT" },
    (payload) => {
      const ack = payload.new as Partial<AckRow>;
      if (!ack.announcement_id || !ack.user_id) return;
      const person = queryClient.getQueryData<Person[]>(peopleKeys.all)?.find((p) => p.id === ack.user_id);
      queryClient.setQueryData<Announcement[]>(etherKeys.feed, (feed) =>
        feed?.map((a) =>
          a.id === ack.announcement_id && !a.acks.some((known) => known.user_id === ack.user_id)
            ? {
                ...a,
                acks: [
                  ...a.acks,
                  {
                    user_id: ack.user_id as string,
                    created_at: ack.created_at ?? new Date().toISOString(),
                    user: person ? { full_name: person.full_name } : null,
                  },
                ],
              }
            : a,
        ),
      );
    },
    () => void queryClient.invalidateQueries({ queryKey: etherKeys.feed }, { cancelRefetch: false }),
    "ether-acks",
  );
  return query;
}

export function useAcknowledge(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (announcementId: string) => {
      if (!userId) throw new Error("no user");
      const supabase = createBrowserSupabase();
      const { error } = await supabase
        .from("announcement_acks")
        .insert({ announcement_id: announcementId, user_id: userId });
      // a second tap is not an error: the ack is already there
      if (error && !error.message.includes("duplicate")) throw new Error(error.message);
    },
    onMutate: async (announcementId) => {
      await queryClient.cancelQueries({ queryKey: etherKeys.feed });
      const previous = queryClient.getQueryData<Announcement[]>(etherKeys.feed);
      if (previous && userId) {
        queryClient.setQueryData<Announcement[]>(
          etherKeys.feed,
          previous.map((a) =>
            a.id === announcementId && !a.acks.some((ack) => ack.user_id === userId)
              ? { ...a, acks: [...a.acks, { user_id: userId, created_at: new Date().toISOString(), user: null }] }
              : a,
          ),
        );
      }
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(etherKeys.feed, context.previous);
      toast("Не получилось отметить. Попробуйте ещё раз");
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: etherKeys.feed }),
  });
}

/** «Удалить» an announcement: the director takes it back for good, acks go with it (RLS: director only). */
export function useDeleteAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (announcementId: string) => {
      const supabase = createBrowserSupabase();
      const { error } = await supabase.from("announcements").delete().eq("id", announcementId);
      if (error) throw new Error(error.message);
    },
    onMutate: async (announcementId) => {
      await queryClient.cancelQueries({ queryKey: etherKeys.feed });
      const previous = queryClient.getQueryData<Announcement[]>(etherKeys.feed);
      if (previous) queryClient.setQueryData<Announcement[]>(etherKeys.feed, previous.filter((a) => a.id !== announcementId));
      return { previous };
    },
    onSuccess: () => toast("Удалил объявление"),
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(etherKeys.feed, context.previous);
      toast("Не получилось удалить. Попробуйте ещё раз");
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: etherKeys.feed }),
  });
}

/** Announcement id → the moment its pushes go, for the ones still waiting for the window. */
export type HeldAnnouncements = Record<string, string>;

/**
 * The director's Эфир at night (D-129): which announcements still wait for the delivery
 * window (D-38, D-51 §2), and from when. Only the director asks — RLS gives the director the
 * company's outbox; an employee would read their own row and have nothing to send.
 */
export function useHeldAnnouncements(enabled: boolean) {
  return useRealtimeQuery<HeldAnnouncements>({
    queryKey: heldKeys.announcements,
    queryFn: async () => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase
        .from("notification_deliveries")
        .select("deliver_after, announcement_id:meta->>announcement_id")
        .eq("event_kind", "announcement")
        .eq("status", "queued")
        .gt("deliver_after", new Date().toISOString());
      if (error) throw new Error(error.message);
      const held: HeldAnnouncements = {};
      for (const row of (data ?? []) as { deliver_after: string; announcement_id: string | null }[]) {
        if (!row.announcement_id) continue;
        const first = held[row.announcement_id];
        if (!first || new Date(row.deliver_after) < new Date(first)) held[row.announcement_id] = row.deliver_after;
      }
      return held;
    },
    // the company's socket, the kind checked here (D-255)
    channel: { table: "notification_deliveries", where: { event_kind: "announcement" } },
    enabled,
  });
}

/** «Отправить сейчас» on an announcement held for the morning (D-129): the team hears it now. */
export function useSendAnnouncementNow() {
  const queryClient = useQueryClient();
  return useMutation({
    // the key is the announcement's: a retry after a lost answer must not push the team twice
    mutationFn: (announcementId: string) =>
      withRequestKey(`ether-now:${announcementId}`, async (client_request_id) => {
        const supabase = createBrowserSupabase();
        const { error } = await supabase.rpc("send_announcements_now", {
          announcement_ids: [announcementId],
          client_request_id,
        });
        if (error) throw new Error(error.message);
        // the rows are due now: the pushes go at once, not on the minute sweep
        kickPush();
      }),
    onMutate: async (announcementId) => {
      await queryClient.cancelQueries({ queryKey: heldKeys.announcements });
      const previous = queryClient.getQueryData<HeldAnnouncements>(heldKeys.announcements);
      if (previous) {
        queryClient.setQueryData<HeldAnnouncements>(
          heldKeys.announcements,
          Object.fromEntries(Object.entries(previous).filter(([id]) => id !== announcementId)),
        );
      }
      toast("Объявление ушло");
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(heldKeys.announcements, context.previous);
      toast("Не получилось отправить. Попробуйте ещё раз");
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: heldKeys.announcements }),
  });
}

/**
 * Public good news on Эфир (D-133, И-46): a reward handed out, the director's praise. Born in the
 * database (`ether_events`), never a minus, no push to the team and nothing to acknowledge — it
 * sits in the same feed as the announcements, by time.
 */
export type EtherEvent = {
  id: string;
  kind: "merch" | "praise";
  user_id: string;
  title: string;
  icon: string | null;
  amount: number | null;
  created_at: string;
  user: { full_name: string } | null;
};

export const etherEventKeys = { feed: ["ether", "events"] as const };

export function useEtherEvents(enabled = true) {
  return useRealtimeQuery<EtherEvent[]>({
    queryKey: etherEventKeys.feed,
    queryFn: async () => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase
        .from("ether_events")
        .select("id, kind, user_id, title, icon, amount, created_at, user:profiles!ether_events_user_id_fkey(full_name)")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw new Error(error.message);
      // `kind` is text in the table, a closed set in the contract
      return (data ?? []) as EtherEvent[];
    },
    channel: { table: "ether_events" },
    enabled,
  });
}

/** The director takes a line off Эфир (RLS: director only); the points stay where they are. */
export function useDeleteEtherEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const supabase = createBrowserSupabase();
      const { error } = await supabase.from("ether_events").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: etherEventKeys.feed });
      const previous = queryClient.getQueryData<EtherEvent[]>(etherEventKeys.feed);
      if (previous) queryClient.setQueryData<EtherEvent[]>(etherEventKeys.feed, previous.filter((item) => item.id !== id));
      return { previous };
    },
    onSuccess: () => toast("Убрал из Эфира"),
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(etherEventKeys.feed, context.previous);
      toast("Не получилось убрать. Попробуйте ещё раз");
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: etherEventKeys.feed }),
  });
}
