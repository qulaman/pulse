"use client";

import { notifyManager, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { dismissToast, toast } from "@/components/ui/Toast";
import { humanAqtobe } from "@/lib/ai/time";
import { ApiError, GENERIC_ERROR, postJson, type ApiErrorBody } from "@/lib/api/client";
import { fetchWithin, isRequestTimeout, REQUEST_TIMEOUT_MS, SLOW_SERVER } from "@/lib/api/deadline";
import { isNetworkError, NetworkError } from "@/lib/net";
import { holdsId } from "@/lib/realtime/plan";
import { subscribeOutbox } from "@/lib/outbox";
import { shortName } from "@/lib/people/names";
import { kickPush } from "@/lib/push/client";
import { requestKey, spendRequestKey } from "@/lib/request-key";
import { clearSessionGone, markSessionGone } from "@/lib/session-gone";
import { sound, type Cue } from "@/lib/sound";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { voiceApi, VoiceApiError } from "@/lib/voice/api";
import { markBoardRead } from "./board-queries";
import { departmentTaskKeys } from "./department-queries";
import { forgetHold, holdForUndo, Undone } from "./grace";
import { useDelegatingStore } from "./delegating";
import { draftKindOf, dropDraft, readDraft, withLatestWords, type DraftOf } from "./drafts";
import { clearFailure, sayFailure } from "./failure-plaques";
import { giveBody, giveReceipt, pendingGiven, reissueBody, type GiveDraft } from "./give";
import { heldKeys } from "./held";
import { movesNow, TRANSITION_KEY, type MoveStart } from "./in-flight";
import { failedMoveWords, forgetMove, isServerFailure, keepMove, keptWordsOf, restoreKeptMoves, unsayDone, type KeptMove } from "./kept-moves";
import { CANT_REASONS, NOT_MINE, NUDGE_EVERY_MS } from "./lifecycle";
import { setChangedQueries, taskKeys, type Me, type TaskWithPeople } from "./query-core";
import { receiptKeys } from "./receipts";
import type { TaskStatus } from "./status-text";
import {
  bindMovesOnTheWay,
  cachedTask,
  dropCached,
  invalidateTasks,
  optimistic,
  overlays,
  releaseCached,
  patchBoard,
  patchCached,
  rollbackTask,
  shownStatus,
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

/**
 * A read already on its way when the server took the move may land after the move's window has
 * closed and put the task back where the tap found it — until the next read: «откатил — применил»
 * (D-269, F1). Every list on a screen that holds one of the tasks and is being read right now is read
 * again from here: the read started before the move is dropped, the new one has the move.
 */
function rereadInFlight(queryClient: QueryClient, error: unknown, taskIds: readonly string[]) {
  if (error) return;
  void queryClient.refetchQueries(
    { queryKey: taskKeys.root, type: "active", predicate: (query) => query.state.fetchStatus === "fetching" && taskIds.some((id) => holdsId(query.state.data, id) === true) },
    { cancelRefetch: true },
  );
}

/** The task's title as the lists hold it — the plaque of a failure names its task (D-266). */
function titleOf(queryClient: QueryClient, taskId: string): string | null {
  return cachedTask(queryClient, taskId)?.title ?? null;
}

/** Whose words of this task's moves the phone keeps: the person the screen shows as signed in (D-266). */
function draftOfTask(queryClient: QueryClient, taskId: string): DraftOf | null {
  const owner = queryClient.getQueryData<Me>(taskKeys.me())?.userId;
  return owner ? { owner, taskId } : null;
}

/** The reasons a refusal is chosen by in «Не могу»: a draft of one is still a refusal. */
const REFUSALS = [NOT_MINE, ...CANT_REASONS];

/**
 * A failed move tried again: with the words typed since — the sheet reopened and the report written on
 * after the failure (D-266); the call itself, its key included, is the same.
 */
function withWordsTypedSince(queryClient: QueryClient, input: TransitionInput): TransitionInput {
  const kind = draftKindOf(input.toStatus);
  return kind ? withLatestWords(input, readDraft(draftOfTask(queryClient, input.taskId), kind), REFUSALS) : input;
}

/** The server refused a move because the task is no longer where the tap saw it (`invalid_transition`). */
function isMovedOn(error: unknown): error is ApiError {
  return error instanceof ApiError && error.code === "invalid_transition";
}

/**
 * «Так нельзя: статус уже изменился» said as what happened (D-266): a task revoked meanwhile is
 * «Задачу отозвали» — the person learns the task is gone, not that he pressed wrong, and its words
 * typed on the phone go with it. The task's own row tells, as far as RLS lets the person read it;
 * a read that fails leaves the server's own words.
 */
async function sayMovedOn(queryClient: QueryClient, taskId: string, words: string): Promise<void> {
  let status: string | null = null;
  try {
    const { data } = await createBrowserSupabase().from("tasks").select("status").eq("id", taskId).maybeSingle();
    status = (data as { status?: string } | null)?.status ?? null;
  } catch {
    status = null;
  }
  if (status !== "revoked") {
    toast(words);
    return;
  }
  dropDraft(draftOfTask(queryClient, taskId), null);
  forgetMove(taskId);
  toast("Задачу отозвали");
}

/** The sign-in died under a move (D-266): the login says so, and whether the words typed wait on the phone. */
function isSessionGone(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/* -------------------------------------------------------------------------- */
/* «Отменить» windows (D-139)                                                  */
/* -------------------------------------------------------------------------- */

// The windows' patches (`overlays`, lib/tasks/task-cache.ts) and the moves on their way (D-266) — a
// list patched from a socket's payload lays them over itself there (`withOverlays`); a fetched one
// gets them here.
const overlaid = new WeakSet<QueryClient>();

/** The tasks held where a move the outbox keeps put them, with no call of this session on its way, by client. */
const heldByOutbox = new WeakMap<QueryClient, Set<string>>();

/**
 * The outbox changed — a session bound at the start, a call given up to it, a call sent or let go:
 * the moves it keeps go over every cache now, not at the next read; a task it let go of with no call
 * of this session on its way is read anew, so it shows the base as it is (D-266).
 */
function holdKeptMoves(queryClient: QueryClient) {
  const moves = movesNow(queryClient);
  const calls = new Set(
    queryClient
      .getMutationCache()
      .findAll({ mutationKey: TRANSITION_KEY, status: "pending" })
      .map((mutation) => (mutation.state.variables as { taskId?: string } | undefined)?.taskId),
  );
  const held = new Set(moves.filter((move) => !calls.has(move.taskId)).map((move) => move.taskId));
  for (const taskId of heldByOutbox.get(queryClient) ?? []) {
    if (!held.has(taskId) && !calls.has(taskId)) invalidateTasks(queryClient, taskId);
  }
  heldByOutbox.set(queryClient, held);
  if (moves.length > 0) setChangedQueries(queryClient, { queryKey: taskKeys.root }, withOverlays);
}

/** Where the move under this key started, as its call's `onMutate` kept it (`MoveStart`); undefined — not known. */
function startOf(queryClient: QueryClient, requestId: string): MoveStart | undefined {
  const call = queryClient
    .getMutationCache()
    .findAll({ mutationKey: TRANSITION_KEY, predicate: (mutation) => (mutation.state.variables as { requestId?: string } | undefined)?.requestId === requestId })
    .at(-1);
  return call?.state.context as MoveStart | undefined;
}

function keepOverlays(queryClient: QueryClient) {
  // the server's page has no moves on their way, and a listener of the module there would outlive its request
  if (typeof window === "undefined" || overlaid.has(queryClient)) return;
  overlaid.add(queryClient);
  bindMovesOnTheWay(() => movesNow(queryClient));
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    // our own setQueryData is `manual`: only a fetch is laid over, so this never loops
    if (event.action.manual || event.query.queryKey[0] !== taskKeys.root[0]) return;
    const data = event.query.state.data;
    const next = withOverlays(data);
    if (next !== data) queryClient.setQueryData(event.query.queryKey, next);
  });
  subscribeOutbox(() => holdKeptMoves(queryClient));
  // what the outbox kept before this screen came up — out of the render that registered this
  queueMicrotask(() => holdKeptMoves(queryClient));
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
  /**
   * The words that say the move happened («Сдано на проверку директору»): toasted once the server has
   * answered, never at the tap — until then the screen says «Отправляю…» (D-266, `useMoveInFlight`).
   */
  receipt?: string;
};

/** The words and the photo of a handover; `partial` — «сделано не всё» (D-128). */
export type Report = { text?: string; file_path?: string; partial?: boolean };

export function useTransition() {
  const queryClient = useQueryClient();
  // «Повторить» of a move the server failed: the same call, its key kept (принцип 7)
  const again = useRef<(input: TransitionInput) => void>(() => undefined);

  const mutation = useMutation({
    // the screens ask by it which moves are still on their way (`useMoveInFlight`)
    mutationKey: TRANSITION_KEY,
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
      // where the move started goes into the outbox with it: a read showing the task anywhere else is not overridden (`moveHolds`)
      await postJson(path, payload, { from: startOf(queryClient, input.requestId)?.from });
    },
    onMutate: async (input) => {
      // a new move of the task: the failure said for its last one is over
      clearFailure(input.taskId, "move");
      const also = input.alsoMove;
      // where the tasks stand at the tap — before the patch: the move holds them only while the server's read has them there (D-266)
      const start: MoveStart = { from: shownStatus(queryClient, input.taskId), alsoFrom: also ? shownStatus(queryClient, also.taskId) : null };
      const patch = (old: unknown) => {
        const moved = patchCached(old, input.taskId, { status: input.toStatus });
        return also ? patchCached(moved, also.taskId, { status: also.status }) : moved;
      };
      const snapshot = await optimistic(queryClient, patch);
      if (input.undo) overlays.set(input.requestId, patch);
      return { snapshot, ...start };
    },
    onSuccess: (_data, input) => {
      forgetMove(input.taskId);
      unsayDone(input.taskId);
      // the words typed have gone with the move: the phone's copy is not needed any more
      dropTypedWords(queryClient, input);
      if (input.receipt) toast(input.receipt);
    },
    onError: (error, input, context) => {
      if (waitsInOutbox(error)) {
        // the outbox carries the call, its words in it: it goes once the network is back
        dropTypedWords(queryClient, input);
        return toastError(error);
      }
      takeBack(queryClient, input, context?.snapshot, error);
      if (input.alsoMove && context?.snapshot) rollbackTask(queryClient, context.snapshot, input.alsoMove.taskId, { reread: !(error instanceof Undone) });
      if (error instanceof Undone) return;
      // the sign-in died: the app goes to the login (`postJson`), which says why and that the words
      // typed wait on the phone (`drafts.ts`) — they are back in the sheet after signing in (D-266)
      if (isSessionGone(error)) {
        // only a report and a refusal's reason are kept as typed (`drafts.ts`): a rework comment is not
        markSessionGone(draftKindOf(input.toStatus) !== null && keptWordsOf(input) !== null);
        return;
      }
      // the server failed without a word of why (D-130): the task is back as it was, the screen says the
      // move did not happen, the words typed stay for the sheet, and «Повторить» sends the very same call
      if (isServerFailure(error)) {
        const move: KeptMove = { taskId: input.taskId, toStatus: input.toStatus, requestId: input.requestId, reason: input.reason, comment: input.comment, report: input.report };
        keepMove(move);
        // a «сдано» said at the tap (a caller of its own) is taken back: it did not happen
        const said = unsayDone(input.taskId);
        if (said !== undefined) dismissToast(said);
        sayFailure({
          taskId: input.taskId,
          action: "move",
          text: failedMoveWords(move),
          subject: titleOf(queryClient, input.taskId),
          // the words as they are when «Повторить» is pressed: written on since, they go written on
          retry: () => again.current(withWordsTypedSince(queryClient, { ...input, undo: undefined })),
        });
        return;
      }
      if (isMovedOn(error)) {
        void sayMovedOn(queryClient, input.taskId, error.message);
        return;
      }
      toastError(error);
    },
    onSettled: (_data, error, input) => {
      settleWindow(input.requestId);
      // before the task itself is read anew: that read starts here and is not one begun before the move
      rereadInFlight(queryClient, error, input.alsoMove ? [input.taskId, input.alsoMove.taskId] : [input.taskId]);
      readAnew(queryClient, error, input.taskId);
      if (input.alsoMove) readAnew(queryClient, error, input.alsoMove.taskId);
    },
  });
  useEffect(() => {
    again.current = (input) => mutation.mutate(input);
  });
  useEffect(() => {
    // the words of a move the server failed in an earlier session (D-130)
    restoreKeptMoves();
    // signed in again: the login's «вход закончился» has been read (D-266)
    clearSessionGone();
  }, []);
  return mutation;
}

/** The report or the reason a move carried has gone with it: its copy on the phone is let go (D-266). */
function dropTypedWords(queryClient: QueryClient, input: Pick<TransitionInput, "taskId" | "toStatus">): void {
  const kind = draftKindOf(input.toStatus);
  if (kind) dropDraft(draftOfTask(queryClient, input.taskId), kind);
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

/** How long the stand-in of «Делегировать» waits for the lists to bring the real subtask: a read that stalls does not hold it for ever. */
const STAND_IN_MS = 6_000;

/**
 * «Делегировать»: the head's task stays with the head (now «в работе»), the person gets a subtask. The
 * screen says «делает Ерлан» at the tap (`useDelegatingStore`); the server hears of it once «Отменить» is
 * over (D-139), and without network the call waits in the outbox and goes once (D-130 — the key is
 * the tap's). Taken back or refused — the head's task goes back as it was, the keys with it. The
 * stand-in goes only when the lists that show the doer — the subtasks of the task, the head's lists of
 * his department (his home's «Делегировано», D-269) — have the real subtask and have told their
 * screens; taken back, only when the task stands where it was again: never a frame with no doer.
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
      const read = Promise.all([
        queryClient.invalidateQueries({ queryKey: departmentTaskKeys.subtasks(input.taskId) }),
        queryClient.refetchQueries({ queryKey: departmentTaskKeys.heads(), type: "active" }),
      ]);
      await Promise.race([read, new Promise((resolve) => setTimeout(resolve, STAND_IN_MS))]);
    },
    onError: (error, input, context) => {
      if (waitsInOutbox(error)) return toastError(error);
      takeBack(queryClient, { taskId: input.taskId, requestId: input.requestId, undo: "window" }, context?.snapshot, error);
      if (error instanceof Undone) return;
      toastError(error);
    },
    onSettled: (_data, error, input) => {
      // after the lists have told their screens what the read brought (or the task taken back): a query
      // tells its screens a moment later than it is written (`notifyManager`), the store at once
      notifyManager.schedule(() => useDelegatingStore.getState().done(input.taskId));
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
  /** «Попросил перенести …»: toasted once the server has the request, never at the tap (D-266). */
  receipt?: string;
};

/**
 * The employee asks for another deadline; the card shows «ждёт ответа» at once. The receipt waits
 * for the server; a failure it does not explain takes the request back and stays on screen with
 * «Повторить» — the same call, its key kept (D-266).
 */
export function useRequestDeadline(me: Me | undefined) {
  const queryClient = useQueryClient();
  const again = useRef<(input: RequestTimeInput) => void>(() => undefined);

  const mutation = useMutation({
    mutationFn: async (input: RequestTimeInput) => {
      await postJson(`/api/tasks/${input.taskId}/deadline-request`, {
        proposed_iso: input.proposedIso,
        words: input.words?.trim() || undefined,
        client_request_id: input.requestId,
      });
    },
    onMutate: async (input) => {
      // the request tried again: the failure said for the last one is over
      clearFailure(input.taskId, "time");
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
    onSuccess: (_data, input) => {
      if (input.receipt) toast(input.receipt);
    },
    onError: (error, input, context) => {
      if (waitsInOutbox(error)) return toastError(error);
      if (context) rollbackTask(queryClient, context.snapshot, input.taskId);
      if (isSessionGone(error)) {
        markSessionGone(false);
        return;
      }
      if (isServerFailure(error)) {
        sayFailure({
          taskId: input.taskId,
          action: "time",
          text: "Просьба о сроке не отправлена — сервер не ответил",
          subject: titleOf(queryClient, input.taskId),
          retry: () => again.current(input),
        });
        return;
      }
      if (isMovedOn(error)) {
        void sayMovedOn(queryClient, input.taskId, error.message);
        return;
      }
      toastError(error);
    },
    onSettled: (_data, error, input) => readAnew(queryClient, error, input.taskId),
  });
  useEffect(() => {
    again.current = (input) => mutation.mutate(input);
  });
  return mutation;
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
      // the base takes a whole number only (D-266): a stand-in number of a message on its way is cut
      const seq = Math.floor(input.seq);
      if (!me || !(seq > 0)) return;
      const supabase = createBrowserSupabase();
      const { error } = await supabase.rpc("mark_thread_read", { task_id: input.taskId, seq });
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
 * One intent of «Выдать снова»: the task, to whom and by when. Its key is minted at the tap; while
 * its call is out, and for `REISSUE_HELD_MS` after «выдано» — as long as «Выдал снова · Открыть» is
 * up — a tap of the same intent sends nothing, however fast the server answered: an impatient finger
 * never hands the task out twice (D-266). A failed call lets go at once, its key kept for the retry.
 */
export function reissueSignature(input: Pick<ReissueInput, "task" | "assigneeId" | "deadlineIso">): string {
  return `reissue:${input.task.id}:${input.assigneeId}:${input.deadlineIso ?? ""}`;
}

/** The «Выдать снова» intents on their way or just given, by signature. */
const reissuing = new Set<string>();
/** The life of the «Выдал снова» toast: the same press within it is still the one just given. */
const REISSUE_HELD_MS = 5_000;

/** «Выдать снова» that found no network. */
export const REISSUE_OFFLINE_WORDS = "Нет связи — не выдал, попробуйте ещё раз";
/** …and one the server did not answer in time: the network is there, the server is silent (D-266). */
export const REISSUE_SILENT_WORDS = "Сервер не ответил — не выдал, попробуйте ещё раз";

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
      toast(text, id && open ? { action: { label: "Открыть", onClick: () => open(id) }, lifetimeMs: REISSUE_HELD_MS } : undefined);
      // the new task is the director's own move: the push goes now, not on the minute sweep
      if (!result.scheduled) kickPush();
    },
    onError: (error) => {
      // the deadline passed: the network is there and the server said nothing — not «нет связи» (D-266)
      if (isRequestTimeout(error) || (error instanceof VoiceApiError && isRequestTimeout(error.body))) {
        toast(REISSUE_SILENT_WORDS);
        return;
      }
      if (isNetworkError(error) || error instanceof NetworkError || (error instanceof VoiceApiError && (error.code === "network" || error.status === 0))) {
        toast(REISSUE_OFFLINE_WORDS);
        return;
      }
      const words =
        error instanceof VoiceApiError ? (error.body as ApiErrorBody | null)?.error?.message_ru : error instanceof ApiError && error.message !== GENERIC_ERROR ? error.message : null;
      toast(words ?? "Не получилось выдать снова. Попробуйте ещё раз");
    },
    onSettled: (_result, error, input) => {
      const signature = reissueSignature(input);
      if (error) reissuing.delete(signature);
      else {
        // given: once its toast is gone, the same press is a new copy, asked for on purpose
        window.setTimeout(() => {
          reissuing.delete(signature);
          spendRequestKey(input.requestId);
        }, REISSUE_HELD_MS);
      }
      void queryClient.invalidateQueries({ queryKey: taskKeys.root });
    },
  });
}

/** «Очистить закрытые»: done / declined / revoked orders of the company, gone for good. */
export function usePurgeClosed() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<number> => {
      // 20 s at most, then «Сервер не ответил вовремя» — the button is the retry (D-266)
      const res = await fetchWithin("/api/tasks/purge", { method: "POST", credentials: "include" }, REQUEST_TIMEOUT_MS, SLOW_SERVER);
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
  /**
   * «Выполнено» — from a rework too: the RPC walks rework → accepted itself, one call (D-130).
   * `receipt` — said once the server has the report (D-266).
   */
  complete: (input: { taskId: string; fromStatus: TaskStatus; report?: Report; receipt?: string }) => void;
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
    complete: ({ taskId, report, receipt }) => {
      sound("handIn");
      transition.mutate({ taskId, toStatus: "pending_review", requestId: crypto.randomUUID(), report, receipt });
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
      const signature = reissueSignature(input);
      // one intent, one call: a tap while the first is out, or just given, makes no copy (D-266)
      if (reissuing.has(signature)) return;
      reissuing.add(signature);
      sound("send");
      reissue.mutate({ ...input, requestId: requestKey(signature) });
    },
    markRead: (input) => {
      // a whole number the server gave: a message still on its way has a stand-in number, which
      // the base refuses (D-266) — and a cursor of 0 moves nothing
      const seq = Math.floor(input.seq);
      if (!Number.isFinite(seq) || seq <= 0) return;
      markRead.mutate({ ...input, seq });
    },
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
