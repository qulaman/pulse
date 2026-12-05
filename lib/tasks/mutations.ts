"use client";

import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { dismissToast, toast } from "@/components/ui/Toast";
import { humanAqtobe } from "@/lib/ai/time";
import { ApiError, GENERIC_ERROR, postJson, type ApiErrorBody } from "@/lib/api/client";
import { isNetworkError, NetworkError } from "@/lib/net";
import { shortName } from "@/lib/people/names";
import { kickPush } from "@/lib/push/client";
import { sound, type Cue } from "@/lib/sound";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { voiceApi, VoiceApiError } from "@/lib/voice/api";
import { markBoardRead } from "./board-queries";
import { departmentTaskKeys } from "./department-queries";
import { forgetHold, holdForUndo, Undone } from "./grace";
import { useDelegatingStore } from "./delegating";
import { giveBody, giveReceipt, pendingGiven, reissueBody, type GiveDraft } from "./give";
import { heldKeys } from "./held";
import { failedMoveWords, forgetMove, isServerFailure, keepMove, restoreKeptMoves, unsayDone, type KeptMove } from "./kept-moves";
import { NUDGE_EVERY_MS } from "./lifecycle";
import { setChangedQueries, taskKeys, type Me, type TaskWithPeople } from "./query-core";
import { receiptKeys } from "./receipts";
import type { TaskStatus } from "./status-text";
import {
  dropCached,
  invalidateTasks,
  optimistic,
  overlays,
  releaseCached,
  patchBoard,
  patchCached,
  rollbackTask,
  snapshotTasks,
  withOverlays,
  type TaskSnapshot,
  type TaskPatch,
} from "./task-cache";
import { useSendMessage, type SendMessageInput } from "./thread-mutations";

/** A failed call says the server's own words when there are any, else the general «не получилось». */
function toastError(error: unknown) {
  toast(error instanceof Error ? error.message : GENERIC_ERROR);
}

/**
 * No network after every retry: `postJson` has put the call into the outbox, and it goes once the
 * network is back (D-130). The lists keep the move and the toast says «отправлю, как появится» —
 * taken back here, the card asked for a second tap, and then both taps landed.
 */
function waitsInOutbox(error: unknown): boolean {
  return error instanceof NetworkError;
}

/**
 * The call is over: its task is read anew. Not while the call waits in the outbox — the server has
 * not heard of it, and a read would take the move back off the screen; the outbox reads everything
 * anew once it has sent (components/OutboxReplay.tsx).
 */
function readAnew(queryClient: QueryClient, error: unknown, taskId: string) {
  if (!waitsInOutbox(error)) invalidateTasks(queryClient, taskId);
}

/* -------------------------------------------------------------------------- */
/* «Отменить» windows (D-139)                                                  */
/* -------------------------------------------------------------------------- */

// The windows' patches (`overlays`, lib/tasks/task-cache.ts) — a list patched from a socket's
// payload lays them over itself there (`withOverlays`); a fetched one gets them here.
const overlaid = new WeakSet<QueryClient>();

function keepOverlays(queryClient: QueryClient) {
  if (overlaid.has(queryClient)) return;
  overlaid.add(queryClient);
  queryClient.getQueryCache().subscribe((event) => {
    if (overlays.size === 0 || event.type !== "updated" || event.action.type !== "success") return;
    // our own setQueryData is `manual`: only a fetch is laid over, so this never loops
    if (event.action.manual || event.query.queryKey[0] !== taskKeys.root[0]) return;
    const data = event.query.state.data;
    const next = withOverlays(data);
    if (next !== data) queryClient.setQueryData(event.query.queryKey, next);
  });
}

/** The call is over, one way or another: its window's patch and mark are not needed any more. */
function settleWindow(requestId: string) {
  overlays.delete(requestId);
  forgetHold(requestId);
}

/**
 * A tap that waits out «Отменить» (or a plain one) failed or was taken back: its task goes back. A
 * refusal also reads the lists on screen anew (`rollbackTask`); «Отменить» never reached the server.
 */
function takeBack(
  queryClient: QueryClient,
  { taskId, requestId, undo }: { taskId: string; requestId: string; undo?: string },
  snapshot: TaskSnapshot | undefined,
  error: unknown,
) {
  if (undo) overlays.delete(requestId);
  if (!snapshot) return;
  // only this task goes back: the whole snapshot would also wipe what the socket, a resync or
  // another tap brought since (D-255)
  rollbackTask(queryClient, snapshot, taskId, { reread: !(error instanceof Undone) });
}

/* -------------------------------------------------------------------------- */
/* Transitions — the single door is POST /api/tasks/:id/transition             */
/* -------------------------------------------------------------------------- */

export type TransitionInput = {
  taskId: string;
  toStatus: TaskStatus;
  /** Idempotency key, minted once per tap (useTaskActions) so a paused/retried call stays one call. */
  requestId: string;
  /** «Не могу»: chip + free text, becomes a visible message. */
  reason?: string;
  /** «Это к другому» (D-128): the colleague suggested with the refusal. */
  suggestAssigneeId?: string;
  /** Rework note from the director, likewise a visible message. */
  comment?: string;
  /** «Выполнено»: the report rides inside the transition — one call, one transaction (D-64 §3). */
  report?: Report;
  /** The receipt of a director's «Принять» / «Настоять»: the call waits out «Отменить» (D-139). */
  undo?: string;
  /**
   * Another task the same call moves on the server: the head's accept of a subtask sends the head's
   * own task up to the director (D-223) — every list shows it at the tap too, and takes it back with it.
   */
  alsoMove?: { taskId: string; status: TaskStatus };
};

/** The words and the photo of a handover; `partial` — «сделано не всё» (D-128). */
export type Report = { text?: string; file_path?: string; partial?: boolean };

export function useTransition() {
  const queryClient = useQueryClient();
  // «Повторить» of a move the server failed: the same call, its key kept (принцип 7)
  const again = useRef<(input: TransitionInput) => void>(() => undefined);

  const mutation = useMutation({
    mutationFn: async (input: TransitionInput) => {
      const path = `/api/tasks/${input.taskId}/transition`;
      const payload = {
        to_status: input.toStatus,
        reason: input.reason,
        comment: input.comment,
        suggest_assignee_id: input.suggestAssigneeId,
        report: input.report,
        client_request_id: input.requestId,
      };
      // the lists show the move already; the server hears of it once «Отменить» is over (D-139)
      if (input.undo) await holdForUndo({ id: input.requestId, path, payload, taskId: input.taskId, text: input.undo });
      await postJson(path, payload);
    },
    onMutate: async (input) => {
      const also = input.alsoMove;
      const patch = (old: unknown) => {
        const moved = patchCached(old, input.taskId, { status: input.toStatus });
        return also ? patchCached(moved, also.taskId, { status: also.status }) : moved;
      };
      const snapshot = await optimistic(queryClient, patch);
      if (input.undo) overlays.set(input.requestId, patch);
      return { snapshot };
    },
    onSuccess: (_data, input) => {
      forgetMove(input.taskId);
      unsayDone(input.taskId);
    },
    onError: (error, input, context) => {
      if (waitsInOutbox(error)) return toastError(error);
      takeBack(queryClient, input, context?.snapshot, error);
      if (input.alsoMove && context?.snapshot) rollbackTask(queryClient, context.snapshot, input.alsoMove.taskId, { reread: !(error instanceof Undone) });
      if (error instanceof Undone) return;
      // the server failed without a word of why (D-130): the task is back as it was, the screen says the
      // move did not happen, the words typed stay for the sheet, and «Повторить» sends the very same call
      if (isServerFailure(error)) {
        const move: KeptMove = { taskId: input.taskId, toStatus: input.toStatus, requestId: input.requestId, reason: input.reason, comment: input.comment, report: input.report };
        keepMove(move);
        // the «сдано» said at the tap is taken back: it did not happen
        const said = unsayDone(input.taskId);
        if (said !== undefined) dismissToast(said);
        toast(failedMoveWords(move), { action: { label: "Повторить", onClick: () => again.current({ ...input, undo: undefined }) }, lifetimeMs: 15_000 });
        return;
      }
      toastError(error);
    },
    onSettled: (_data, error, input) => {
      settleWindow(input.requestId);
      readAnew(queryClient, error, input.taskId);
      if (input.alsoMove) readAnew(queryClient, error, input.alsoMove.taskId);
    },
  });
  useEffect(() => {
    again.current = (input) => mutation.mutate(input);
  });
  // the words of a move the server failed in an earlier session (D-130)
  useEffect(() => restoreKeptMoves(), []);
  return mutation;
}

/* -------------------------------------------------------------------------- */
/* «Новая задача» — a head gives a task by hand (D-227)                        */
/* -------------------------------------------------------------------------- */

export type GiveInput = {
  draft: GiveDraft;
  /** the names of the people for the receipt and the rows shown at the tap */
  people: readonly { id: string; full_name: string }[];
  head: { id: string; full_name: string };
  departmentId: string | null;
  companyId: string;
  /** outside the delivery window — when it goes (`useQuietHours`), for the rows shown at the tap */
  heldUntil: string | null;
};

/**
 * «Поручить» (D-227): one call, `POST /api/tasks` with the tap's key — a repeat is the same tasks.
 * «У отдела» shows them at the tap (`pendingGiven` into every head list); the receipt is said at
 * the tap too («Поручено · Стас»). Without network the call waits in the outbox and goes once
 * (D-130), the rows stay; a refusal takes them back with the server's words.
 */
export function useGiveTask() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (input: GiveInput & { requestId: string }) => {
      await postJson("/api/tasks", giveBody(input.draft, input.requestId));
    },
    onMutate: async (input) => {
      const rows = pendingGiven(input.draft, { ...input, now: new Date() });
      await queryClient.cancelQueries({ queryKey: [...taskKeys.root, "head"] });
      setChangedQueries(queryClient, { queryKey: [...taskKeys.root, "head"] }, (old: unknown) => (Array.isArray(old) ? [...rows, ...old] : old));
      toast(giveReceipt(input.draft.assigneeIds.map((id) => input.people.find((person) => person.id === id)?.full_name ?? "")));
      return { ids: rows.map((row) => row.id) };
    },
    onError: (error, _input, context) => {
      const offline = isNetworkError(error) || error instanceof NetworkError;
      if (offline) return;
      const gone = new Set(context?.ids ?? []);
      setChangedQueries(queryClient, { queryKey: [...taskKeys.root, "head"] }, (old: unknown) =>
        Array.isArray(old) && old.some((row) => gone.has((row as { id?: string }).id ?? "")) ? old.filter((row) => !gone.has((row as { id?: string }).id ?? "")) : old,
      );
      toastError(error);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: [...taskKeys.root, "head"] });
      void queryClient.invalidateQueries({ queryKey: ["head-decisions"] });
    },
  });
  return {
    give: (input: GiveInput) => {
      sound("send");
      mutation.mutate({ ...input, requestId: crypto.randomUUID() });
    },
    busy: mutation.isPending,
  };
}

/* -------------------------------------------------------------------------- */
/* «Передать» — a head hands the task over to anybody of the team (D-226)      */
/* -------------------------------------------------------------------------- */

export type PassInput = {
  taskId: string;
  assigneeId: string;
  /** the person's full name — «Передал · Айгуль», and «Передана · Айгуль» on the old task */
  assigneeName: string;
  /** the head's word to the person, in the new task and its push */
  note?: string;
  requestId: string;
};

/**
 * «Передать» (D-226): the task leaves the head for good — the old one closes as passed on, the person
 * gets a copy with the same author, department and recording (`pass_task`). Every list shows the old
 * one closed at the tap («Передана · Айгуль»); the server hears of it once «Отменить» is over (D-139),
 * and without network the call waits in the outbox and goes once (D-130). Taken back or refused — the
 * task comes back to the head's hands as it was.
 */
export function usePass() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: PassInput) => {
      const path = `/api/tasks/${input.taskId}/pass`;
      const payload = { assignee_id: input.assigneeId, ...(input.note?.trim() ? { note: input.note.trim() } : {}), client_request_id: input.requestId };
      const who = shortName(input.assigneeName) || input.assigneeName;
      await holdForUndo({ id: input.requestId, path, payload, taskId: input.taskId, text: `Передал · ${who}` });
      await postJson(path, payload);
    },
    onMutate: async (input) => {
      const at = new Date().toISOString();
      const patch = (old: unknown) =>
        patchCached(old, input.taskId, { status: "revoked", passed_to: input.assigneeId, closed_at: at, passed: { full_name: input.assigneeName } } as TaskPatch);
      const snapshot = await optimistic(queryClient, patch);
      overlays.set(input.requestId, patch);
      return { snapshot };
    },
    onError: (error, input, context) => {
      if (waitsInOutbox(error)) return toastError(error);
      takeBack(queryClient, { taskId: input.taskId, requestId: input.requestId, undo: "window" }, context?.snapshot, error);
      if (error instanceof Undone) return;
      toastError(error);
    },
    onSettled: (_data, error, input) => {
      settleWindow(input.requestId);
      readAnew(queryClient, error, input.taskId);
    },
  });
}

/* -------------------------------------------------------------------------- */
/* «Делегировать» — a head hands the task down to the branch (D-223, D-226)    */
/* -------------------------------------------------------------------------- */

export type DelegateInput = {
  taskId: string;
  assigneeId: string;
  /** the person's full name — the receipt says it as the screen does («Делегировал · Ерлан») */
  assigneeName: string;
  /** the head's word to the person, in the subtask and its push */
  note?: string;
  /** an earlier deadline than the order's (D-242); absent — the subtask is due when the order is */
  deadlineIso?: string;
  requestId: string;
};

/**
 * «Делегировать»: the head's task stays with the head (now «в работе»), the person gets a subtask. The
 * screen says «делает Ерлан» at the tap (`useDelegatingStore`); the server hears of it once «Отменить» is
 * over (D-139), and without network the call waits in the outbox and goes once (D-130 — the key is
 * the tap's). Taken back or refused — the head's task goes back as it was, the keys with it.
 */
export function useDelegate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: DelegateInput) => {
      const path = `/api/tasks/${input.taskId}/delegate`;
      const payload = {
        assignee_id: input.assigneeId,
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
        ...(input.deadlineIso ? { deadline_iso: input.deadlineIso } : {}),
        client_request_id: input.requestId,
      };
      const who = shortName(input.assigneeName) || input.assigneeName;
      await holdForUndo({ id: input.requestId, path, payload, taskId: input.taskId, text: `Делегировал · ${who}` });
      await postJson(path, payload);
    },
    onMutate: async (input) => {
      // `delegate_task` takes the head's task into work (he answers for it): new and returned alike
      const patch = (old: unknown) => patchCached(old, input.taskId, { status: "accepted" });
      const snapshot = await optimistic(queryClient, patch);
      overlays.set(input.requestId, patch);
      useDelegatingStore.getState().start(input.taskId, { assigneeId: input.assigneeId, name: input.assigneeName, at: Date.now() });
      return { snapshot };
    },
    onSuccess: async (_data, input) => {
      // the real subtask first, then the stand-in goes: «делает Ерлан» never blinks out between them
      await queryClient.invalidateQueries({ queryKey: departmentTaskKeys.subtasks(input.taskId) });
    },
    onError: (error, input, context) => {
      if (waitsInOutbox(error)) return toastError(error);
      takeBack(queryClient, { taskId: input.taskId, requestId: input.requestId, undo: "window" }, context?.snapshot, error);
      if (error instanceof Undone) return;
      toastError(error);
    },
    onSettled: (_data, error, input) => {
      useDelegatingStore.getState().done(input.taskId);
      settleWindow(input.requestId);
      readAnew(queryClient, error, input.taskId);
    },
  });
}

export function useRevoke() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ taskId, requestId, undo }: { taskId: string; requestId: string; undo?: string }) => {
      const path = `/api/tasks/${taskId}/revoke`;
      const payload = { client_request_id: requestId };
      if (undo) await holdForUndo({ id: requestId, path, payload, taskId, text: undo });
      await postJson(path, payload);
    },
    onMutate: async ({ taskId, requestId, undo }) => {
      const patch = (old: unknown) => patchCached(old, taskId, { status: "revoked" });
      const snapshot = await optimistic(queryClient, patch);
      if (undo) overlays.set(requestId, patch);
      return { snapshot };
    },
    onError: (error, input, context) => {
      if (waitsInOutbox(error)) return toastError(error);
      takeBack(queryClient, input, context?.snapshot, error);
      if (error instanceof Undone) return;
      toastError(error);
    },
    onSettled: (_data, error, { taskId, requestId }) => {
      settleWindow(requestId);
      readAnew(queryClient, error, taskId);
    },
  });
}

/** The task's assignee as a screen names them (D-146), from whatever list holds the task — for the toast. */
function assigneeOf(snapshot: TaskSnapshot, taskId: string): string {
  for (const [, data] of snapshot) {
    const list = Array.isArray(data) ? (data as TaskWithPeople[]) : data && typeof data === "object" ? [data as TaskWithPeople] : [];
    const task = list.find((item) => item?.id === taskId);
    const name = shortName(task?.assignee?.full_name);
    if (name) return name;
  }
  return "";
}

/**
 * «Отправить сейчас» after the fact (D-129): a task held for the morning goes out now, and
 * what it queued for the morning to the team (a message, «Доработать», «Настоять») with it.
 */
export function useSendNow() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ taskId, requestId }: { taskId: string; requestId: string }) => {
      await postJson(`/api/tasks/${taskId}/send-now`, {
        client_request_id: requestId,
      });
    },
    onMutate: async ({ taskId }) => {
      const at = new Date().toISOString();
      const snapshot = await optimistic(queryClient, (old: unknown) => releaseCached(old, taskId, at));
      // the receipt in words at the tap, as every move of the director has (useDirectorControls)
      const who = assigneeOf(snapshot, taskId);
      toast(who ? `Отправлено · ${who}` : "Отправлено");
      return { snapshot };
    },
    onError: (error, { taskId }, context) => {
      if (waitsInOutbox(error)) return toastError(error);
      if (context) rollbackTask(queryClient, context.snapshot, taskId);
      toastError(error);
    },
    onSettled: (_data, error, { taskId }) => {
      readAnew(queryClient, error, taskId);
      // the receipts that said «отправлю утром»
      void queryClient.invalidateQueries({ queryKey: heldKeys.task(taskId) });
      void queryClient.invalidateQueries({ queryKey: receiptKeys(taskId) });
    },
  });
}

/* -------------------------------------------------------------------------- */
/* «Продлить» and «Переназначить» — RPCs behind their own routes                 */
/* -------------------------------------------------------------------------- */

export type ExtendInput = {
  taskId: string;
  deadlineIso: string | null;
  requestId: string;
  /**
   * The receipt of a deadline the director picked himself: the call waits out «Отменить» (D-139),
   * so a slip of the finger never reaches the employee's phone (D-187). A deadline that rides
   * with an answer in words goes at once — the words are already on their way.
   */
  undo?: string;
};

export function useExtendDeadline() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: ExtendInput) => {
      const path = `/api/tasks/${input.taskId}/deadline`;
      const payload = { deadline_iso: input.deadlineIso, client_request_id: input.requestId };
      if (input.undo) await holdForUndo({ id: input.requestId, path, payload, taskId: input.taskId, text: input.undo });
      await postJson(path, payload);
    },
    onMutate: async (input) => {
      const patch = (old: unknown) => patchCached(old, input.taskId, { deadline: input.deadlineIso });
      const snapshot = await optimistic(queryClient, patch);
      if (input.undo) overlays.set(input.requestId, patch);
      return { snapshot };
    },
    onError: (error, input, context) => {
      if (waitsInOutbox(error)) return toastError(error);
      // one task goes back, not every list: another tap's window may be open on another task
      if (input.undo) takeBack(queryClient, input, context?.snapshot, error);
      else if (context) rollbackTask(queryClient, context.snapshot, input.taskId);
      if (error instanceof Undone) return;
      toastError(error);
    },
    onSettled: (_data, error, input) => {
      settleWindow(input.requestId);
      readAnew(queryClient, error, input.taskId);
    },
  });
}

export type ReassignInput = {
  taskId: string;
  assigneeId: string;
  assigneeName: string;
  requestId: string;
  /** D-128: a new deadline for the new person — only when `changeDeadline` (null: «без срока») */
  deadlineIso?: string | null;
  changeDeadline?: boolean;
  /** D-128: the director's word to the new person */
  note?: string;
  /** The toast's «Открыть»: the old task's screen is left for the new one (D-146). */
  onOpen?: (taskId: string) => void;
};

export function useReassign() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: ReassignInput): Promise<string | null> => {
      const res = (await postJson(`/api/tasks/${input.taskId}/reassign`, {
        assignee_id: input.assigneeId,
        client_request_id: input.requestId,
        ...(input.changeDeadline ? { change_deadline: true, deadline_iso: input.deadlineIso ?? null } : {}),
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      })) as { result?: { new_task_id?: string | null } } | null;
      return res?.result?.new_task_id ?? null;
    },
    // no optimistic clone: the new task's id comes from the server, the lists refetch at once;
    // the old one's screen says «передана» — the toast leads to where the work went (D-146)
    onSuccess: (newId, input) => {
      const open = input.onOpen;
      toast(`Передал: ${input.assigneeName}`, newId && open ? { action: { label: "Открыть", onClick: () => open(newId) }, lifetimeMs: 5_000 } : undefined);
    },
    onError: toastError,
    onSettled: (_data, _error, input) => invalidateTasks(queryClient, input.taskId),
  });
}

/* -------------------------------------------------------------------------- */
/* «Изменить задачу» (D-200)                                                   */
/* -------------------------------------------------------------------------- */

export type EditInput = {
  taskId: string;
  requestId: string;
  /** the words and the details as they should be — always the whole of them */
  title: string;
  body: string | null;
  /** only when it changes */
  priority?: TaskWithPeople["priority"];
  /** only when it changes; `iso` null — «без срока» */
  deadline?: { iso: string | null };
  /** another person: the task goes to them as «Передать» gives it (a held one simply moves) */
  assignee?: { id: string; name: string };
  /** the director's word to the new person */
  note?: string;
  /** the receipt at the tap — «Изменено · Ерлан» */
  receipt?: string;
  /** the toast's «Открыть» of the new person's task */
  onOpen?: (taskId: string) => void;
};

type EditResult = { new_task_id?: string | null; moved?: boolean; unchanged?: boolean };

/**
 * «Изменить задачу» (D-200): one call for everything the form changed. The words, «срочно» and the
 * date change on every screen at the tap and the call goes after (offline it waits in the outbox
 * and goes once — the key is the request's — and the screen keeps the new words); a refusal puts
 * the task back with the server's words. Another person is «Передать»: no optimistic clone — the new task comes from the server,
 * the toast leads to it.
 */
export function useEditTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: EditInput): Promise<EditResult> => {
      const res = (await postJson(`/api/tasks/${input.taskId}/edit`, {
        title: input.title,
        body: input.body,
        ...(input.priority ? { priority: input.priority } : {}),
        ...(input.deadline ? { change_deadline: true, deadline_iso: input.deadline.iso } : {}),
        ...(input.assignee ? { assignee_id: input.assignee.id } : {}),
        ...(input.assignee && input.note?.trim() ? { note: input.note.trim() } : {}),
        client_request_id: input.requestId,
      })) as { result?: EditResult } | null;
      return res?.result ?? {};
    },
    onMutate: async (input) => {
      if (input.assignee) return { snapshot: undefined };
      const patch = {
        title: input.title,
        body: input.body,
        ...(input.priority ? { priority: input.priority } : {}),
        ...(input.deadline ? { deadline: input.deadline.iso } : {}),
      };
      const snapshot = await optimistic(queryClient, (old: unknown) => patchCached(old, input.taskId, patch));
      toast(input.receipt ?? "Изменено");
      return { snapshot };
    },
    onSuccess: (result, input) => {
      const person = input.assignee;
      if (!person) return;
      const newId = result.new_task_id ?? null;
      const open = input.onOpen;
      // a held task simply changes hands; a task already out goes to the new person as a new one
      if (!newId) toast(`Изменено · ${shortName(person.name) || person.name}`);
      else toast(`Передал: ${person.name}`, open ? { action: { label: "Открыть", onClick: () => open(newId) }, lifetimeMs: 5_000 } : undefined);
    },
    onError: (error, input, context) => {
      // no network: the call waits in the outbox and goes once — the words stay as they will be
      const offline = isNetworkError(error) || error instanceof NetworkError;
      if (context?.snapshot && !offline) rollbackTask(queryClient, context.snapshot, input.taskId);
      toastError(error);
    },
    onSettled: (_data, _error, input) => {
      invalidateTasks(queryClient, input.taskId);
      // «отправлю утром»: the push «изменена» may wait for the window
      void queryClient.invalidateQueries({ queryKey: heldKeys.task(input.taskId) });
    },
  });
}

/* -------------------------------------------------------------------------- */
/* D-128: «Нужно больше времени», its answer, «Напомнить»                      */
/* -------------------------------------------------------------------------- */

export type RequestTimeInput = {
  taskId: string;
  /** a new task is taken by the request — «возьму, но к …» */
  fromStatus: TaskStatus;
  proposedIso: string;
  words?: string;
  requestId: string;
};

/** The employee asks for another deadline; the card shows «ждёт ответа» at once. */
export function useRequestDeadline(me: Me | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: RequestTimeInput) => {
      await postJson(`/api/tasks/${input.taskId}/deadline-request`, {
        proposed_iso: input.proposedIso,
        words: input.words?.trim() || undefined,
        client_request_id: input.requestId,
      });
    },
    onMutate: async (input) => {
      // a new task is taken by the request
      const snapshot = await optimistic(
        queryClient,
        input.fromStatus === "sent" ? (old: unknown) => patchCached(old, input.taskId, { status: "accepted" }) : undefined,
      );
      patchBoard(queryClient, input.taskId, {
        time_request: {
          id: `pending:${input.requestId}`,
          proposed: input.proposedIso,
          words: input.words?.trim() || null,
          at: new Date().toISOString(),
          senderId: me?.userId ?? null,
        },
      });
      return { snapshot };
    },
    onError: (error, input, context) => {
      if (waitsInOutbox(error)) return toastError(error);
      if (context) rollbackTask(queryClient, context.snapshot, input.taskId);
      toastError(error);
    },
    onSettled: (_data, error, input) => readAnew(queryClient, error, input.taskId),
  });
}

export type AnswerTimeInput = { taskId: string; approve: boolean; proposedIso: string | null; requestId: string };

/** «Согласовать» / «Оставить прежний»: the request leaves the card at once, the deadline follows. */
export function useAnswerDeadline() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: AnswerTimeInput) => {
      await postJson(`/api/tasks/${input.taskId}/deadline-answer`, {
        approve: input.approve,
        client_request_id: input.requestId,
      });
    },
    onMutate: async (input) => {
      const snapshot = await optimistic(
        queryClient,
        input.approve && input.proposedIso ? (old: unknown) => patchCached(old, input.taskId, { deadline: input.proposedIso }) : undefined,
      );
      patchBoard(queryClient, input.taskId, { time_request: null });
      return { snapshot };
    },
    onError: (error, input, context) => {
      if (waitsInOutbox(error)) return toastError(error);
      if (context) rollbackTask(queryClient, context.snapshot, input.taskId);
      toastError(error);
    },
    onSettled: (_data, error, input) => readAnew(queryClient, error, input.taskId),
  });
}

export type NudgeInput = { taskId: string; name: string; requestId: string };

type NudgeResult = { too_soon?: boolean; last_at?: string; deliver_after?: string | null };

/**
 * «Напомнить»: the server says whether the push went now, waits for the window, or was not
 * sent because the last one is less than half an hour old — the toast says which.
 */
export function useNudge() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: NudgeInput): Promise<NudgeResult> => {
      const body = (await postJson(`/api/tasks/${input.taskId}/nudge`, { client_request_id: input.requestId })) as {
        result?: NudgeResult;
      } | null;
      return body?.result ?? {};
    },
    onSuccess: (result, input) => {
      const now = new Date();
      if (result.too_soon && result.last_at) {
        const left = Math.max(1, Math.ceil((new Date(result.last_at).getTime() + NUDGE_EVERY_MS - now.getTime()) / 60_000));
        toast(`Уже напомнили ${humanAqtobe(new Date(result.last_at), now)} · снова можно через ${left} мин`);
        return;
      }
      if (result.last_at) patchBoard(queryClient, input.taskId, { nudged_at: result.last_at });
      toast(
        result.deliver_after
          ? `Напомню ${humanAqtobe(new Date(result.deliver_after), now)} — сейчас тихие часы`
          : input.name
            ? `Напомнил · ${input.name}`
            : "Напомнил",
      );
    },
    onError: toastError,
    onSettled: (_data, _error, input) => invalidateTasks(queryClient, input.taskId),
  });
}

/* -------------------------------------------------------------------------- */
/* Read cursor — «I have seen this thread up to here» (D-61)                    */
/* -------------------------------------------------------------------------- */

/** `companyId` is unused by the RPC (it reads the caller's own company) — kept for the callers. */
export type MarkReadInput = { taskId: string; companyId: string; seq: number };

/**
 * The person's read cursor on a thread: opening the thread, «Прочитал» on the card, a
 * reply. The board row loses its unread mark at once; the RPC follows. Nothing to
 * roll back on failure — the next fetch tells the truth.
 *
 * The cursor moves through `mark_thread_read` and nowhere else: it takes `greatest(old,
 * new)`, so a replay of an older «Прочитал» (the outbox after a reconnect, a second tab)
 * can no longer drag the cursor back and light the row up again.
 */
export function useMarkRead(me: Me | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: MarkReadInput) => {
      if (!me) return;
      const supabase = createBrowserSupabase();
      const { error } = await supabase.rpc("mark_thread_read", { task_id: input.taskId, seq: input.seq });
      if (error) throw new Error(error.message);
    },
    // a board request already in flight carries the old cursor: it must not land over the
    // optimistic one (the employee's face went back to «nervous» after «Прочитал», D-110), so
    // it is cancelled here and the board asks again once the server has the cursor
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: taskKeys.board() });
      markBoardRead(queryClient, input.taskId, input.seq);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: taskKeys.board() });
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Cleanup — hard deletes, the director's only (delete_task / purge_closed_tasks) */
/* -------------------------------------------------------------------------- */

/**
 * «Удалить»: the order leaves every list at once; the server call follows the «Отменить»
 * window (D-139). The key rides in the body only to be the outbox's key — the route has no
 * body, and deleting what is already gone answers «ok», so a repeat is harmless.
 */
export function useDeleteTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ taskId, requestId, undo }: { taskId: string; requestId: string; undo?: string }) => {
      const path = `/api/tasks/${taskId}/delete`;
      const payload = { client_request_id: requestId };
      if (undo) await holdForUndo({ id: requestId, path, payload, taskId, text: undo });
      await postJson(path, payload);
    },
    onMutate: async ({ taskId, requestId, undo }) => {
      const patch = (old: unknown) => dropCached(old, taskId);
      const snapshot = await optimistic(queryClient, patch);
      if (undo) overlays.set(requestId, patch);
      return { snapshot };
    },
    // with a window the receipt was its toast
    onSuccess: (_data, { undo }) => {
      if (!undo) toast("Удалил");
    },
    onError: (error, input, context) => {
      if (waitsInOutbox(error)) return toastError(error);
      takeBack(queryClient, input, context?.snapshot, error);
      if (error instanceof Undone) return;
      toastError(error);
    },
    onSettled: (_data, error, { requestId }) => {
      settleWindow(requestId);
      // taken back: the task is as it was everywhere already — nothing to read anew
      if (!(error instanceof Undone) && !waitsInOutbox(error)) void queryClient.invalidateQueries({ queryKey: taskKeys.root });
    },
  });
}

export type ReissueInput = {
  /** the closed task to hand out again */
  task: TaskWithPeople;
  assigneeId: string;
  assigneeName: string;
  /** null — without a deadline */
  deadlineIso: string | null;
  /** «Открыть» on the toast: the new task's screen */
  onOpen?: (taskId: string) => void;
};

type ReissueResult = { taskId: string | null; scheduled: boolean };

/**
 * «Выдать снова» (D-139): a closed task — revoked by mistake, or accepted and needed again —
 * goes out as a new one: the same words, the same recording (принцип 5), to the same person or
 * the one picked, through the batch every task is born in (`confirm_voice_batch`, as «Поручить»
 * of a note, D-108). The old one stays as it was. Outside the delivery window the new one waits
 * for the morning (D-38). Online only, as «Поручить»: a task handed out «later» is worse than an
 * honest «нет связи», and the button stays where it was.
 */
export function useReissue(role?: string) {
  const queryClient = useQueryClient();

  return useMutation({
    networkMode: "always",
    // an answer now or an honest «нет связи» — never a task handed out a minute later by a retry
    retry: false,
    mutationFn: async (input: ReissueInput & { requestId: string }): Promise<ReissueResult> => {
      if (typeof navigator !== "undefined" && !navigator.onLine) throw new NetworkError();
      const { task } = input;
      // a head gives by hand (D-227): his «Выдать снова» is «Новая задача» with the old words — the
      // director's voice route answers a head «нет доступа». Online only, as the director's: no outbox
      if (role === "manager") {
        const answer = (await postJson("/api/tasks", reissueBody(task, input.assigneeId, input.deadlineIso, input.requestId), { outbox: false })) as {
          result?: { task_ids?: unknown; scheduled?: unknown };
        } | null;
        const ids = Array.isArray(answer?.result?.task_ids) ? (answer.result.task_ids as unknown[]).filter((id): id is string => typeof id === "string") : [];
        return { taskId: ids[0] ?? null, scheduled: answer?.result?.scheduled === true };
      }
      const words = [task.title, task.body].filter(Boolean).join("\n");
      // what the director said and the recording of it travel with the new task, as a reassign's copy does
      const res = await voiceApi.confirm({
        client_request_id: input.requestId,
        source: task.source ?? "typed",
        audio_path: task.source_audio_path,
        transcript: task.source_transcript ?? words,
        parsed_entities: [],
        confirmed_entities: [
          {
            kind: "task",
            assignee_queries: [],
            assignee_id: input.assigneeId,
            assignee_name: input.assigneeName,
            assignee_confidence: 1,
            group_id: null,
            title: task.title,
            body: task.body,
            deadline_iso: input.deadlineIso,
            deadline_confidence: null,
            deadline_source_text: null,
            priority: task.priority,
            scheduled_send_at: null,
            source_span: words,
          },
        ],
      });
      const ids = (res.result.task_ids as string[] | null | undefined) ?? [];
      return { taskId: ids[0] ?? null, scheduled: res.result.scheduled === true };
    },
    onSuccess: (result, input) => {
      const who = shortName(input.assigneeName) || input.assigneeName;
      const text = result.scheduled ? `Выдал снова: ${who} · получит утром` : `Выдал снова: ${who}`;
      const id = result.taskId;
      const open = input.onOpen;
      toast(text, id && open ? { action: { label: "Открыть", onClick: () => open(id) }, lifetimeMs: 5_000 } : undefined);
      // the new task is the director's own move: the push goes now, not on the minute sweep
      if (!result.scheduled) kickPush();
    },
    onError: (error) => {
      if (isNetworkError(error) || error instanceof NetworkError || (error instanceof VoiceApiError && (error.code === "network" || error.status === 0))) {
        toast("Нет связи — не выдал, попробуйте ещё раз");
        return;
      }
      const words =
        error instanceof VoiceApiError ? (error.body as ApiErrorBody | null)?.error?.message_ru : error instanceof ApiError && error.message !== GENERIC_ERROR ? error.message : null;
      toast(words ?? "Не получилось выдать снова. Попробуйте ещё раз");
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: taskKeys.root }),
  });
}

/** «Очистить закрытые»: done / declined / revoked orders of the company, gone for good. */
export function usePurgeClosed() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<number> => {
      const res = await fetch("/api/tasks/purge", { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error(GENERIC_ERROR);
      const body = (await res.json()) as { deleted?: number };
      return body.deleted ?? 0;
    },
    onSuccess: (deleted) => toast(deleted > 0 ? `Удалил: ${deleted}` : "Закрытых задач не было"),
    onError: toastError,
    onSettled: () => void queryClient.invalidateQueries({ queryKey: taskKeys.root }),
  });
}

/* -------------------------------------------------------------------------- */
/* Messages — lib/tasks/thread-mutations.ts                                    */
/* -------------------------------------------------------------------------- */

export { useSendMessage, type SendMessageInput };

/**
 * A handover kept on the phone — a report with a photo made without network (D-130): every
 * list shows the task handed in at once, as a paused transition would; the replay
 * (components/MediaReplay.tsx) makes it true on the server and the next snapshot agrees.
 */
export function showHandedIn(queryClient: QueryClient, taskId: string): void {
  setChangedQueries(queryClient, { queryKey: taskKeys.root }, (old: unknown) => patchCached(old, taskId, { status: "pending_review" }));
}

/* -------------------------------------------------------------------------- */
/* The action surface the card talks to                                        */
/* -------------------------------------------------------------------------- */

export type TaskActions = {
  transition: (input: Omit<TransitionInput, "requestId">) => void;
  /** «Выполнено» — from a rework too: the RPC walks rework → accepted itself, one call (D-130). */
  complete: (input: { taskId: string; fromStatus: TaskStatus; report?: Report }) => void;
  revoke: (taskId: string) => void;
  /** «Отправить сейчас»: what this task holds for the morning goes out now (D-129). */
  sendNow: (taskId: string) => void;
  /** «Продлить»: a new deadline (null — «без срока») on an open task. */
  extend: (input: Omit<ExtendInput, "requestId">) => void;
  /** «Переназначить»: the same order to another person; the old task is revoked. */
  reassign: (input: Omit<ReassignInput, "requestId">) => void;
  /** «Изменить задачу» (D-200): the words, details, «срочно», deadline and person in one call. */
  edit: (input: Omit<EditInput, "requestId">) => void;
  /** «Нужно больше времени» / «Возьму, но к …» (D-128). */
  requestTime: (input: Omit<RequestTimeInput, "requestId">) => void;
  /** «Согласовать» / «Оставить прежний» (D-128). */
  answerTime: (input: Omit<AnswerTimeInput, "requestId">) => void;
  /** «Напомнить» (D-128). */
  nudge: (input: Omit<NudgeInput, "requestId">) => void;
  sendMessage: (input: SendMessageInput) => void;
  /** «Удалить»: hard delete, no trace — cleanup of wrong and test orders. */
  remove: (taskId: string) => void;
  /** «Выдать снова»: a closed task goes out again as a new one (D-139). */
  reissue: (input: ReissueInput) => void;
  /** «Прочитал» / the thread opened: the read cursor up to this seq. */
  markRead: (input: MarkReadInput) => void;
  /**
   * «Делегировать» of a head (D-223, D-226): the task stays on the head, the person gets a subtask.
   * Optional — the sandboxes and the desk have no heads; `useTaskActions` always gives it.
   */
  delegate?: (input: Omit<DelegateInput, "requestId">) => void;
  /** «Передать» of a head (D-226): the task leaves the head for good, to anybody of the team. Optional, as `delegate`. */
  pass?: (input: Omit<PassInput, "requestId">) => void;
  busy: boolean;
};

/** The director's taps that wait out «Отменить» (D-139), by the status they move to. */
const UNDO_WORDS: Partial<Record<TaskStatus, string>> = {
  done: "Принято",
  sent: "Снова отправлено",
};

/**
 * What a tap on a task sounds like (D-204), by the status it moves to: heard at the tap, on the
 * phone and on the computer alike, before the «Отменить» window and the server.
 */
const STATUS_CUE: Partial<Record<TaskStatus, Cue>> = {
  accepted: "accept",
  done: "done",
  sent: "send",
  rework: "back",
  declined: "back",
};

export function useTaskActions(me: Me | undefined): TaskActions {
  const queryClient = useQueryClient();
  keepOverlays(queryClient);
  // the receipt names the assignee, from whatever list holds the task: «Принято · Ерлан»
  const named = (text: string, taskId: string) => {
    const who = assigneeOf(snapshotTasks(queryClient), taskId);
    return who ? `${text} · ${who}` : text;
  };
  const transition = useTransition();
  const revoke = useRevoke();
  const sendNow = useSendNow();
  const extend = useExtendDeadline();
  const reassign = useReassign();
  const edit = useEditTask();
  const requestTime = useRequestDeadline(me);
  const answerTime = useAnswerDeadline();
  const nudge = useNudge();
  const sendMessage = useSendMessage(me);
  const remove = useDeleteTask();
  const reissue = useReissue(me?.role);
  const markRead = useMarkRead(me);
  const delegate = useDelegate();
  const pass = usePass();

  return {
    transition: (input) => {
      const words = UNDO_WORDS[input.toStatus];
      const cue = STATUS_CUE[input.toStatus];
      if (cue) sound(cue);
      // a receipt of the caller's own (the head's accept that sends the task up, D-223) keeps its words
      transition.mutate({ ...input, requestId: crypto.randomUUID(), undo: input.undo ?? (words ? named(words, input.taskId) : undefined) });
    },
    delegate: (input) => {
      sound("send");
      delegate.mutate({ ...input, requestId: crypto.randomUUID() });
    },
    pass: (input) => {
      sound("send");
      pass.mutate({ ...input, requestId: crypto.randomUUID() });
    },
    extend: (input) => extend.mutate({ ...input, requestId: crypto.randomUUID() }),
    reassign: (input) => {
      sound("send");
      reassign.mutate({ ...input, requestId: crypto.randomUUID() });
    },
    edit: (input) => edit.mutate({ ...input, requestId: crypto.randomUUID() }),
    requestTime: (input) => requestTime.mutate({ ...input, requestId: crypto.randomUUID() }),
    answerTime: (input) => answerTime.mutate({ ...input, requestId: crypto.randomUUID() }),
    nudge: (input) => nudge.mutate({ ...input, requestId: crypto.randomUUID() }),
    // One tap, one call, the report inside it: from a rework the RPC walks rework → accepted
    // itself, in the same transaction (D-130). It used to be two calls, and a tab closed between
    // them left the task «в работе» with the report gone.
    complete: ({ taskId, report }) => {
      sound("handIn");
      transition.mutate({ taskId, toStatus: "pending_review", requestId: crypto.randomUUID(), report });
    },
    revoke: (taskId) => {
      sound("back");
      revoke.mutate({ taskId, requestId: crypto.randomUUID(), undo: named("Отозвано", taskId) });
    },
    sendNow: (taskId) => {
      sound("send");
      sendNow.mutate({ taskId, requestId: crypto.randomUUID() });
    },
    sendMessage: (input) => sendMessage.mutate({ ...input, id: input.id ?? crypto.randomUUID() }),
    remove: (taskId) => {
      sound("back");
      remove.mutate({ taskId, requestId: crypto.randomUUID(), undo: named("Удалено", taskId) });
    },
    reissue: (input) => {
      sound("send");
      reissue.mutate({ ...input, requestId: crypto.randomUUID() });
    },
    markRead: (input) => markRead.mutate(input),
    // sending a message is not «busy»: the composer stays live, the row carries its own clock
    busy:
      transition.isPending ||
      revoke.isPending ||
      sendNow.isPending ||
      extend.isPending ||
      reassign.isPending ||
      edit.isPending ||
      requestTime.isPending ||
      answerTime.isPending ||
      nudge.isPending ||
      reissue.isPending ||
      delegate.isPending ||
      pass.isPending,
  };
}
