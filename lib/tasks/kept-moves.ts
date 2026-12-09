import { create } from "zustand";

import { ApiError } from "@/lib/api/client";
import { isNetworkError, NetworkError } from "@/lib/net";

import type { TaskStatus } from "./status-text";

/**
 * A move with words that the server failed (D-130, «ничего не теряется»): a report handed in, a refusal
 * with its reason, a return for rework with its comment. A refusal the server explains (a 4xx with its
 * own words: the task moved on, no rights) is said and done; a failure it does not explain — a 5xx, a
 * broken answer — leaves the task as it was, says so, keeps the words for the sheet and offers
 * «Повторить» with the same key (принцип 7). No network is the outbox's, not this.
 */

/** What a kept move carries: the call as it was made — its key included — and the words typed into it. */
export type KeptMove = {
  taskId: string;
  toStatus: TaskStatus;
  requestId: string;
  reason?: string;
  comment?: string;
  report?: { text?: string; file_path?: string; partial?: boolean };
};

/** The server failed without saying why: worth another try of the same call. */
export function isServerFailure(error: unknown): boolean {
  if (error instanceof NetworkError || isNetworkError(error)) return false;
  if (error instanceof ApiError) return error.status >= 500 || error.status === 0;
  return error instanceof Error && error.name !== "Undone";
}

/** The words of the move a failed call carried — what the sheet must give back; null — none were typed. */
export function keptWordsOf(move: Pick<KeptMove, "toStatus" | "reason" | "comment" | "report">): string | null {
  const words = move.toStatus === "pending_review" ? move.report?.text : move.toStatus === "declined" ? move.reason : move.toStatus === "rework" ? move.comment : undefined;
  return words?.trim() ? words : null;
}

/**
 * A refusal's reason as «Не могу» composed it — «{chip}. {words}» or the chip alone — split back into the
 * chip and the words typed, so the sheet reopens as it was; a reason of no chip is all words.
 */
export function splitReason(reason: string, chips: readonly string[]): { chip: string | null; words: string } {
  for (const chip of chips) {
    if (reason === chip) return { chip, words: "" };
    if (reason.startsWith(`${chip}. `)) return { chip, words: reason.slice(chip.length + 2) };
  }
  return { chip: null, words: reason };
}

/** What the person is told when the server failed the move: it did not happen, nothing typed is lost. */
export function failedMoveWords(move: Pick<KeptMove, "toStatus" | "reason" | "comment" | "report">): string {
  const kept = keptWordsOf(move) !== null || Boolean(move.report?.file_path);
  switch (move.toStatus) {
    case "pending_review":
      return kept ? "Не сдано — сервер не ответил. Отчёт сохранён" : "Не сдано — сервер не ответил";
    case "declined":
      return kept ? "Отказ не отправлен — сервер не ответил. Причина сохранена" : "Отказ не отправлен — сервер не ответил";
    case "rework":
      return kept ? "Не вернул на доработку — сервер не ответил. Комментарий сохранён" : "Не вернул на доработку — сервер не ответил";
    default:
      return "Не получилось — сервер не ответил";
  }
}

/**
 * The failed moves kept on the phone, one a task (the latest): the sheets give their words back. They
 * outlive a reload and a closed app — in the phone's storage for a day, as the outbox keeps its taps
 * (lib/outbox.ts); `restoreKeptMoves` reads them back once the screen is up.
 */
export const useKeptMoves = create<{ byTask: Record<string, KeptMove> }>(() => ({ byTask: {} }));

const KEY = "pulse.kept-moves.v1";
/** Older than this the words are stale: the task has moved on, the person has written it again. */
const MAX_AGE_MS = 24 * 3_600_000;
type Stored = KeptMove & { at: number };

/**
 * When each kept move was kept, by task. Every save writes all the moves, and a stamp taken at the
 * save made one task's failure renew the day of every other one — a reason a week old never aged
 * out while the person kept failing other moves (D-255).
 */
const keptAt = new Map<string, number>();

function save(byTask: Record<string, KeptMove>) {
  if (typeof window === "undefined") return;
  try {
    const list: Stored[] = Object.values(byTask).map((move) => ({ ...move, at: keptAt.get(move.taskId) ?? Date.now() }));
    if (list.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // private mode or a full store: the words stay for this session
  }
}

/** The kept moves of an earlier session back on the phone — after the first paint, so the server's page and the phone's agree. */
export function restoreKeptMoves() {
  if (typeof window === "undefined") return;
  let list: Stored[] = [];
  try {
    const raw = window.localStorage.getItem(KEY);
    list = raw ? (JSON.parse(raw) as Stored[]) : [];
  } catch {
    return;
  }
  const fresh = list.filter((move) => move && typeof move.taskId === "string" && Date.now() - (move.at ?? 0) < MAX_AGE_MS);
  if (fresh.length === 0) return;
  const back: Record<string, KeptMove> = {};
  const current = useKeptMoves.getState().byTask;
  for (const { taskId, toStatus, requestId, reason, comment, report, at } of fresh) {
    back[taskId] = { taskId, toStatus, requestId, reason, comment, report };
    // a move kept in this session already is the newer one, and so is its stamp
    if (!current[taskId]) keptAt.set(taskId, at);
  }
  useKeptMoves.setState((state) => ({ byTask: { ...back, ...state.byTask } }));
}

export function keepMove(move: KeptMove) {
  keptAt.set(move.taskId, Date.now());
  useKeptMoves.setState((state) => ({ byTask: { ...state.byTask, [move.taskId]: move } }));
  save(useKeptMoves.getState().byTask);
}

export function forgetMove(taskId: string) {
  if (!useKeptMoves.getState().byTask[taskId]) return;
  keptAt.delete(taskId);
  useKeptMoves.setState((state) => {
    const { [taskId]: _gone, ...rest } = state.byTask;
    void _gone;
    return { byTask: rest };
  });
  save(useKeptMoves.getState().byTask);
}

/**
 * «Стереть и выйти» (D-266): the words of failed moves leave the device with the rest of what the
 * person typed. Not kept by person — the phone's kept moves all go.
 */
export function forgetKeptMoves() {
  keptAt.clear();
  useKeptMoves.setState({ byTask: {} });
  save({});
}

/**
 * The toast that said a move done before the server answered («Сдано на проверку руководителю»), by
 * task: a failure takes it back, so the screen never says «сдано» beside «не сдано» (D-130).
 */
const said = new Map<string, number>();

export function sayDone(taskId: string, toastId: number): void {
  said.set(taskId, toastId);
}

/** The toast said for this task's move, forgotten here: the caller dismisses it on a failure. */
export function unsayDone(taskId: string): number | undefined {
  const id = said.get(taskId);
  said.delete(taskId);
  return id;
}

/** The words a sheet opens with for this task and move: what a failed call carried; null — nothing kept. */
export function useKeptWords(taskId: string | null | undefined, toStatus: TaskStatus): string | null {
  return useKeptMoves((state) => {
    const move = taskId ? state.byTask[taskId] : undefined;
    return move && move.toStatus === toStatus ? keptWordsOf(move) : null;
  });
}
