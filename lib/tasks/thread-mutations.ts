"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { toast } from "@/components/ui/Toast";
import { ErasedCall, GENERIC_ERROR } from "@/lib/api/client";
import { isRequestTimeout, RequestTimeout, SILENT_SERVER } from "@/lib/api/deadline";
import { isNetworkError, NetworkError } from "@/lib/net";
import { callAnswered, dequeue, endCall, enqueue, startCallInTurn, wasErased } from "@/lib/outbox";
import { kickPush } from "@/lib/push/client";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/types";

import { clearFailure, sayFailure } from "./failure-plaques";
import { taskKeys, type Me, type TaskMessage } from "./query-core";
import { cachedTask, invalidateTasks } from "./task-cache";
import { markFailed } from "./thread";

/* -------------------------------------------------------------------------- */
/* Messages — straight into task_messages under RLS                            */
/* -------------------------------------------------------------------------- */

export type SendMessageInput = {
  taskId: string;
  companyId: string;
  text: string;
  /** `{ is_question: true }` for «Уточнить» (D-03). */
  meta?: Record<string, unknown>;
  /** Storage path of the attachment — `photos` for a photo, `voice` for a recording. */
  filePath?: string | null;
  /** Derived from `filePath` when omitted; a voice message says so itself. */
  type?: "text" | "photo" | "voice";
  /** A retry sends the very same row again — same id, so nothing is duplicated (принцип 7). */
  id?: string;
  /** «Спросил. Директор ответит в переписке»: toasted once the row is on the server, never at the tap (D-266). */
  receipt?: string;
};

/** What the person is told when the server failed the row: it did not go, and «Повторить» sends it again. */
export function failedMessageWords(meta: Record<string, unknown> | undefined): string {
  return meta?.is_question === true ? "Вопрос не отправлен — сервер не ответил" : "Сообщение не отправлено — сервер не ответил";
}

function typeOf(input: Pick<SendMessageInput, "type" | "filePath">): "text" | "photo" | "voice" {
  return input.type ?? (input.filePath ? "photo" : "text");
}

/**
 * The id is generated on the client and inserted explicitly, so the optimistic
 * row and the row that comes back are the same row — mergeBySeq dedupes them
 * instead of showing the message twice.
 */
export function useSendMessage(me: Me | undefined) {
  const queryClient = useQueryClient();
  // «Повторить» of a row the server failed: the very same row, its id kept (принцип 7)
  const again = useRef<(input: SendMessageInput & { id: string }) => void>(() => undefined);

  const mutation = useMutation({
    mutationFn: async (input: SendMessageInput & { id: string }) => {
      if (!me) throw new Error(GENERIC_ERROR);
      const supabase = createBrowserSupabase();
      const row = {
        id: input.id,
        task_id: input.taskId,
        company_id: input.companyId,
        sender_id: me.userId,
        type: typeOf(input),
        content: input.text || null,
        file_path: input.filePath ?? null,
        meta: (input.meta ?? {}) as Json,
      };
      // in the order of the taps: not before an earlier move or message of the task is answered; a retry
      // of a row «Стереть и выйти» erased meanwhile does not go (D-266, lib/outbox.ts)
      const turn = startCallInTurn({ id: input.id, kind: "message", path: "task_messages", payload: row });
      if (!(typeof turn === "boolean" ? turn : await turn)) throw new ErasedCall();
      const { error } = await supabase.from("task_messages").insert(row);
      // erased while this try was on its way: not kept again, not tried again
      if (error && wasErased(input.id)) {
        endCall(input.id);
        throw new ErasedCall();
      }
      // no answer in time (the browser client's deadline): the row may yet have landed — it waits in
      // the outbox like an offline one and goes again under its id, a duplicate if it did (D-266)
      const silent = Boolean(error && isRequestTimeout(error));
      if (error && (silent || isNetworkError(error))) {
        // the row waits in the persisted outbox too — a closed tab must not lose the words
        enqueue({ id: input.id, kind: "message", path: "task_messages", payload: row, ...(silent ? { failed: "server" as const } : {}) });
        // off the wire only once kept: a later call of its task never finds it gone unanswered
        endCall(input.id);
        throw silent ? new RequestTimeout(SILENT_SERVER, true) : new NetworkError();
      }
      endCall(input.id);
      // a duplicate id is this very row: it did land, only its answer was lost on the way back
      if (error && error.code !== "23505") {
        // answered all the same: the task's next call goes, though a copy of this row may lie in the outbox
        callAnswered(input.id);
        throw new Error(GENERIC_ERROR);
      }
      dequeue(input.id);
      // the other side hears it now, not on the minute sweep (D-114)
      kickPush();
    },
    onMutate: async (input) => {
      // the row's next try: the failure said for it is over (another row's stays — `of`)
      clearFailure(input.taskId, "message", input.id);
      const queryKey = taskKeys.thread(input.taskId);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<TaskMessage[]>(queryKey);

      // a retry of a failed row replaces it in place; a new row goes to the end
      const withoutRetry = (previous ?? []).filter((message) => message.id !== input.id);

      if (me) {
        const pending: TaskMessage = {
          id: input.id,
          task_id: input.taskId,
          company_id: input.companyId,
          sender_id: me.userId,
          // Placeholder ordering only: pending rows are excluded from the cursor.
          seq: (previous?.length ? previous[previous.length - 1].seq : 0) + 0.5,
          type: typeOf(input),
          content: input.text || null,
          file_path: input.filePath ?? null,
          meta: { ...(input.meta ?? {}), pending: true } as Json,
          created_at: new Date().toISOString(),
          sender: { full_name: me.fullName },
        };
        queryClient.setQueryData<TaskMessage[]>(queryKey, [...withoutRetry, pending]);
      }

      return { previous, queryKey };
    },
    onSuccess: (_data, input) => {
      if (input.receipt) toast(input.receipt);
    },
    onError: (error, input, context) => {
      if (!context) return;
      // erased by «Стереть и выйти»: nothing to say, nothing to repeat — the thread reads it anew
      if (error instanceof ErasedCall) return;
      // No network: the row is in the persisted outbox and will arrive — it stays on
      // screen with its clock, because taking the words away is the one thing that
      // would make the person write them twice (принцип 5, DoD «оффлайн»).
      if (error instanceof NetworkError || isNetworkError(error)) return;
      queryClient.setQueryData<TaskMessage[]>(context.queryKey, (old) => markFailed(old, input.id));
      // said until the person acts on it — a toast gone by itself left «ждёт ответа» for a question
      // that never went (D-266); one plaque a task — a newer failed row takes its place, and every
      // row keeps its own «повторить»
      sayFailure({
        taskId: input.taskId,
        action: "message",
        text: failedMessageWords(input.meta),
        subject: cachedTask(queryClient, input.taskId)?.title ?? null,
        retry: () => again.current(input),
        of: input.id,
      });
    },
    onSettled: (_data, _error, input) => invalidateTasks(queryClient, input.taskId),
  });
  useEffect(() => {
    again.current = (input) => mutation.mutate(input);
  });
  return mutation;
}
