"use client";

import { useMutation, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";

import { toast } from "@/components/ui/Toast";
import { kickPush } from "@/lib/push/client";
import type { EventRepeat } from "@/lib/recurrence/schedule";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { voiceApi, VoiceApiError } from "@/lib/voice/api";
import { calendarKeys, type CalendarEvent } from "./queries";
import { DIRECTOR_BUSY_ROOT, secretaryRefusal, SPENT_KEY } from "./secretary";

/**
 * What a meeting can be told (D-78, D-94). Every command here is absolute — the answer of
 * one person, the whole form of one meeting, «its row is gone» — so a repeat writes the
 * same state and none carries a `client_request_id` (the exception of D-76 §3). Creation
 * is the one exception to the exception: it goes through the voice pipeline's own
 * `confirm_voice_batch`, which is idempotent by the id the form was opened with.
 */

/**
 * The words of the toasts. The phone says «мероприятие» (its own screens do); the desk says
 * «встреча» on every screen (D-158 §5) and has no taps to promise — it passes `DESK_WORDS`.
 */
export type CalendarWords = {
  error: string;
  created: string;
  deleted: string;
  gone: string;
  saved: string;
};

export const PHONE_WORDS: CalendarWords = {
  error: "Не получилось. Попробую ещё раз по тапу",
  created: "Мероприятие в календаре",
  deleted: "Удалил мероприятие",
  gone: "Этого мероприятия уже нет",
  saved: "Сохранил",
};

export const DESK_WORDS: CalendarWords = {
  error: "Не получилось — попробуйте ещё раз",
  created: "Встреча в календаре",
  deleted: "Удалил встречу",
  gone: "Этой встречи уже нет",
  saved: "Сохранил",
};

/** Every calendar the screen may hold — Пульс's ribbon, the months of /calendar, one event. */
type Snapshot = [QueryKey, unknown][];

/**
 * After a write the calendar is read again — and the director's busy spans the secretary's desk
 * draws (`director_busy`, components/desk/calendar/useDirectorBusy.ts): a meeting moved or deleted
 * must not stand on as «Занят · личное время» at its old place until the next minute's poll.
 */
function settle(queryClient: QueryClient): Promise<unknown> {
  return Promise.all([queryClient.invalidateQueries({ queryKey: calendarKeys.root }), queryClient.invalidateQueries({ queryKey: [DIRECTOR_BUSY_ROOT] })]);
}

function patchEverywhere(
  queryClient: QueryClient,
  id: string,
  change: (event: CalendarEvent) => CalendarEvent | null,
): Snapshot {
  const snapshot = queryClient.getQueriesData({ queryKey: calendarKeys.root });
  queryClient.setQueriesData<unknown>({ queryKey: calendarKeys.root }, (data: unknown) => {
    if (Array.isArray(data)) {
      return (data as CalendarEvent[]).flatMap((event) => {
        if (event.id !== id) return [event];
        const next = change(event);
        return next ? [next] : [];
      });
    }
    if (data && (data as CalendarEvent).id === id) return change(data as CalendarEvent);
    return data;
  });
  return snapshot;
}

function restore(queryClient: QueryClient, snapshot: Snapshot | undefined) {
  for (const [key, data] of snapshot ?? []) queryClient.setQueryData(key, data);
}

function fail(queryClient: QueryClient, snapshot: Snapshot | undefined, words: CalendarWords) {
  restore(queryClient, snapshot);
  toast(words.error);
}

/** «Буду» / «Не смогу» — the two buttons of a participant. */
export function useRespondEvent(meId: string | undefined, words: CalendarWords = PHONE_WORDS) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      eventId,
      status,
      reason,
    }: {
      eventId: string;
      status: "going" | "declined";
      reason?: string | null;
    }) => {
      const supabase = createBrowserSupabase();
      const { error } = await supabase.rpc("respond_event", {
        p_event: eventId,
        p_status: status,
        p_reason: reason ?? undefined,
      });
      if (error) throw new Error(error.message);
      kickPush();
    },
    onMutate: ({ eventId, status, reason }) => {
      const snapshot = patchEverywhere(queryClient, eventId, (event) => ({
        ...event,
        participants: event.participants.map((person) =>
          person.user_id === meId
            ? { ...person, status, reason: status === "declined" ? (reason ?? null) : null }
            : person,
        ),
      }));
      return { snapshot };
    },
    onError: (_error, _vars, context) => fail(queryClient, context?.snapshot, words),
    onSettled: () => queryClient.invalidateQueries({ queryKey: calendarKeys.root }),
  });
}

/** Everything the form holds: the meeting's own fields and who is invited. */
export type EventDraft = {
  title: string;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  body: string | null;
  remind_before_min: number;
  everyone: boolean;
  /** Without the author — the author is always in, the server keeps them. */
  participant_ids: string[];
  /** A new meeting may become a series (D-148); an edit never changes it. */
  repeat?: EventRepeat;
  /**
   * «Личное» (D-256): the director's form says it; a secretary's never does. Left out of an edit —
   * kept as it is (a move, «+15 мин», a secretary's change).
   */
  private?: boolean;
};

/** What the server says no to, in words — the form stays open with the text still in it. */
function editError(message: string, words: CalendarWords): string {
  if (message.includes("event_end_before_start")) return "Конец раньше начала";
  if (message.includes("event_title_required")) return "Без названия не сохранить";
  if (message.includes("event_time_required")) return "Без времени не сохранить";
  if (message.includes("event_bad_reminder")) return "Такого напоминания нет — выберите другое";
  if (message.includes("not_a_director")) return "Этот человек не директор";
  if (message.includes("event_not_found") || message.includes(SPENT_KEY)) return words.gone;
  const limit = secretaryRefusal(message);
  if (limit) return limit;
  if (message.includes("forbidden")) return "Нет доступа";
  return words.error;
}

/** The answer of the secretary's put: its own word for a wrong «Чей календарь», the form's codes, the rest — the generic one. */
function putError(message: string, words: CalendarWords): string {
  if (message.includes("not_a_director")) return "Этот человек не директор";
  for (const code of ["event_end_before_start", "event_title_required", "event_time_required", "event_bad_reminder", "event_not_found", SPENT_KEY]) {
    if (message.includes(code)) return editError(message, words);
  }
  return secretaryRefusal(message) ?? words.error;
}

/**
 * The meeting is not there for this person: deleted — or, for the secretary, just made «Личное» by
 * the director (D-256: the server answers her `event_not_found`, as if absent), or her put repeated
 * after its meeting was deleted (a spent key). Either way it leaves every calendar the screen holds;
 * the caller closes what it had open on it — a press again would only hear the same.
 */
export function isGoneError(error: unknown): boolean {
  return error instanceof Error && (error.message.includes("event_not_found") || error.message.includes(SPENT_KEY));
}

/**
 * «Сохранить» in the form (D-94): one RPC for the fields and the guest list, so a lost
 * network never leaves a meeting half-edited. The card under the form changes at once;
 * the server's answer settles who got invited. `toast` — the caller's own words for a
 * success (a move says who hears «Перенос», «+15 мин» says the new end).
 */
export function useEditEvent(words: CalendarWords = PHONE_WORDS) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId, draft }: { eventId: string; draft: EventDraft; toast?: string }) => {
      const supabase = createBrowserSupabase();
      const { error } = await supabase.rpc("edit_event", {
        p_event: eventId,
        p_title: draft.title,
        p_starts_at: draft.starts_at,
        p_ends_at: draft.ends_at ?? undefined,
        p_location: draft.location ?? undefined,
        p_body: draft.body ?? undefined,
        p_remind_before_min: draft.remind_before_min,
        p_everyone: draft.everyone,
        p_participant_ids: draft.participant_ids,
        // left out (undefined — not even false) unless the director's form says it: absent keeps it,
        // and any value at all from a secretary is `forbidden` (D-256)
        p_private: draft.private,
      });
      if (error) throw new Error(error.message);
      kickPush();
    },
    onMutate: ({ eventId, draft }) => ({
      snapshot: patchEverywhere(queryClient, eventId, (event) => ({
        ...event,
        title: draft.title,
        starts_at: draft.starts_at,
        ends_at: draft.ends_at,
        location: draft.location,
        body: draft.body,
        remind_before_min: draft.remind_before_min,
        everyone: draft.everyone,
        private: draft.private ?? event.private,
      })),
    }),
    onSuccess: (_data, vars) => toast(vars.toast ?? words.saved),
    onError: (error, vars, context) => {
      restore(queryClient, context?.snapshot);
      // gone for this person (deleted, or made «Личное» under the secretary's hands): out of every list,
      // its own read says «none» — the next read agrees
      if (isGoneError(error)) patchEverywhere(queryClient, vars.eventId, () => null);
      toast(editError(error.message, words));
    },
    onSettled: () => settle(queryClient),
  });
}

/** «Удалить» (D-94): the row leaves every calendar at once; the server tells the invited. */
export function useDeleteEvent(words: CalendarWords = PHONE_WORDS) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ eventId }: { eventId: string }) => {
      const supabase = createBrowserSupabase();
      const { error } = await supabase.rpc("delete_event", { p_event: eventId });
      if (error) throw new Error(error.message);
      kickPush();
    },
    onMutate: ({ eventId }) => ({ snapshot: patchEverywhere(queryClient, eventId, () => null) }),
    // no «Вернуть» on this toast: the notices of the cancellation are already queued
    onSuccess: () => toast(words.deleted),
    onError: (_error, _vars, context) => fail(queryClient, context?.snapshot, words),
    onSettled: () => settle(queryClient),
  });
}

/**
 * «+» on /calendar (D-94): the form's meeting goes through the same confirm route as a
 * spoken one — one writer of `events`, the same invitations, the same idempotency by the
 * `requestId` the form was opened with, so a double tap or a retry creates one meeting.
 */
export function useCreateEvent(words: CalendarWords = PHONE_WORDS) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ requestId, draft }: { requestId: string; draft: EventDraft }): Promise<string | null> => {
      const response = await voiceApi.confirm({
        client_request_id: requestId,
        source: "typed",
        audio_path: null,
        transcript: draft.title,
        // nothing was parsed: the director typed every field by hand
        parsed_entities: [],
        confirmed_entities: [
          {
            kind: "event",
            title: draft.title,
            body: draft.body,
            location: draft.location,
            starts_at_iso: draft.starts_at,
            ends_at_iso: draft.ends_at,
            time_confidence: 1,
            time_source_text: null,
            participant_queries: [],
            participant_names: [],
            participant_ids: draft.participant_ids,
            everyone: draft.everyone,
            remind_before_min: draft.remind_before_min,
            repeat: draft.repeat ?? "none",
            // «Личное» (D-256): written into `events.private` by confirm_voice_batch, absent = false
            private: draft.private ?? false,
            source_span: draft.title,
          },
        ],
      });
      // the new meeting's id, so the screen can open its card
      const ids = response.result.event_ids;
      return Array.isArray(ids) && typeof ids[0] === "string" ? ids[0] : null;
    },
    onSuccess: () => toast(words.created),
    onError: (error) => {
      const body = error instanceof VoiceApiError ? (error.body as { error?: { message_ru?: string } } | null) : null;
      toast(body?.error?.message_ru ?? words.error);
    },
    onSettled: () => settle(queryClient),
  });
}

/**
 * A meeting the secretary puts in a director's calendar (D-256): `secretary_put_event` writes it
 * in his name (`author_id` = him, `set_by` = her) with his invitations and one quiet notice to him.
 * Idempotent by the `requestId` the form or the quick card was opened with: a double press or a
 * retry is the same meeting, one notice. Never a series, never «Личное» — the director's alone.
 */
export function useSecretaryPutEvent(words: CalendarWords = DESK_WORDS) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ requestId, directorId, draft }: { requestId: string; directorId: string; draft: EventDraft }): Promise<string | null> => {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase.rpc("secretary_put_event", {
        p_request_id: requestId,
        p_for: directorId,
        p_title: draft.title,
        p_starts_at: draft.starts_at,
        p_ends_at: draft.ends_at ?? undefined,
        p_location: draft.location ?? undefined,
        p_body: draft.body ?? undefined,
        p_remind_before_min: draft.remind_before_min,
        p_everyone: draft.everyone,
        p_participant_ids: draft.everyone ? [] : draft.participant_ids,
      });
      if (error) throw new Error(error.message);
      kickPush();
      return data?.id ?? null;
    },
    onSuccess: () => toast(words.created),
    onError: (error) => toast(putError(error.message, words)),
    onSettled: () => settle(queryClient),
  });
}
