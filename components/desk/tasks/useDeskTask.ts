"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { screenKeysFor } from "@/components/tasks/list/DirectorTaskCard";
import { latestDeclineReason, latestOpenQuestion } from "@/components/tasks/TaskThread";
import { capKeys, grantBlocked } from "@/lib/desk/deadline-cap";
import { loadStateOf, rowKeys, type RowKey } from "@/lib/desk/tasks";
import type { BoardTask } from "@/lib/pulse/board";
import { clearTaskNotifications } from "@/lib/push/client";
import { useRecurrenceRules, type Rule } from "@/lib/recurrence/queries";
import type { DeskAction, DeskReason } from "@/lib/tasks/desk";
import { handedInPartly, isWorking, lastNudgeAt, latestSuggestion, latestTimeRequest, type Suggestion, type TimeRequest } from "@/lib/tasks/lifecycle";
import { useUndoWindow } from "@/lib/tasks/grace";
import type { TaskActions } from "@/lib/tasks/mutations";
import { reasonFor } from "@/lib/tasks/overview";
import { useTaskThread, type Me, type TaskMessage, type TaskWithPeople } from "@/lib/tasks/queries";

import { useDeskActs, type DeskLimits } from "./useDeskActs";
import { useParentCap } from "./useParentCap";

/** What waits on a task besides its status — the board row's when there is one, else read from the thread. */
export type Signals = {
  question: string | null;
  request: TimeRequest | null;
  suggestion: Suggestion | null;
  declineReason: string | null;
  partial: boolean;
  nudgedAt: string | null;
  /** a recalled task that had been refused first keeps the refusal on its way (D-142) */
  declinedAt: string | null;
};

function signalsOf(task: TaskWithPeople | undefined, row: BoardTask | undefined, messages: TaskMessage[] | undefined): Signals {
  const working = task ? isWorking(task.status) : false;
  return {
    question: row ? row.question : latestOpenQuestion(messages),
    request: working ? (row ? (row.time_request ?? null) : latestTimeRequest(messages)) : null,
    suggestion: task?.status === "declined" ? (row ? (row.suggestion ?? null) : latestSuggestion(messages)) : null,
    declineReason: row?.decline_reason ?? latestDeclineReason(messages),
    partial: row ? Boolean(row.partial) : task ? handedInPartly(task, messages) : false,
    nudgedAt: row?.nudged_at ?? lastNudgeAt(messages),
    declinedAt:
      task?.status === "revoked"
        ? ([...(messages ?? [])].reverse().find((message) => (message.meta as Record<string, unknown> | null)?.decline_reason === true)?.created_at ?? null)
        : null,
  };
}

/** What PostgREST answers for a row that is not there (or not for this person), as `fetchTask` rethrows it. */
const NO_ROW = /single JSON object|multiple \(or no\) rows/i;

/**
 * One task as the desk works on it — in the right-hand panel and on the stack of «Разобрать»
 * (tasks/022 A, D-154 wave 3): the task and its thread live, what waits on it, the director's
 * buttons (the task screen's own, `screenKeysFor` — the deadline is changed where it is said,
 * «Отозвать» lives in «Ещё», D-187, D-203) and letters (`rowKeys`), the desk's moves
 * (`useDeskActs`: a date or a person in a popover, a word or a «sure?» in a small dialog) and
 * `editing` — the panel in its form (D-203). The thread on screen is a thread read (D-61).
 */
export function useDeskTask({
  taskId,
  me,
  row,
  base,
  now,
  onOpenTask,
  onReply,
  afterRemove,
  limits,
}: {
  taskId: string;
  me: Me;
  row: BoardTask | undefined;
  base: TaskActions;
  now: Date;
  /** «Выдать снова» and «Передать» make a new task: its toast's «Открыть» lands here */
  onOpenTask: (id: string) => void;
  /** «Ответить» (O, a question's «Ответить словами»): the caret into this task's answer field */
  onReply: () => void;
  afterRemove?: () => void;
  /** a head's hand (D-229): what is not his, whom he passes to, and the tasks he only sees (`useDeskActs`) */
  limits?: DeskLimits;
}) {
  const { task, messages } = useTaskThread(taskId);
  const data = task.data;
  const taskLoad = loadStateOf(task);
  const signals = signalsOf(data, row, messages.data);
  const reason: DeskReason | null = data ? reasonFor(data, signals.question, now, Boolean(signals.request)) : null;
  // a task a head sees and does not run has no keys; what is not his is never offered (D-229)
  const readOnly = Boolean(data && limits?.readOnly?.(data));
  // a subtask stays under its parent's deadline (D-242): a request past it is answered by another deadline
  const cap = useParentCap(data, now);
  // «Принято · Отменить» is up: «Выдать снова» does not stand where «Принять» was (D-266)
  const accepting = useUndoWindow(taskId);
  const keys: DeskAction[] =
    data && !readOnly
      ? capKeys(
          screenKeysFor(data, { question: Boolean(signals.question), request: Boolean(signals.request), suggestion: Boolean(signals.suggestion) }, now).filter(
            (key) => !limits?.hide?.includes(key) && !(accepting && key === "reissue"),
          ),
          grantBlocked(signals.request, cap),
        )
      : [];
  // the panel in its form (D-203): a task of its own — another task opens as itself
  const [editingId, setEditingId] = useState<string | null>(null);
  // another task in the same place: whatever form was up is dropped, it does not come back later
  const [formOf, setFormOf] = useState(taskId);
  if (formOf !== taskId) {
    setFormOf(taskId);
    setEditingId(null);
  }
  const editing = editingId === taskId && Boolean(data);
  const setEditing = useCallback((on: boolean) => setEditingId(on ? taskId : null), [taskId]);
  const letters: RowKey[] = data && !readOnly ? rowKeys(data, { request: Boolean(signals.request) }).filter((key) => !limits?.hide?.includes(key.action as DeskAction)) : [];

  const acts = useDeskActs({
    base,
    tasks: data ? [data] : [],
    flagsOf: () => ({ question: signals.question, request: signals.request, suggestion: signals.suggestion }),
    now,
    companyId: me.companyId,
    onReply: () => onReply(),
    onOpen: onOpenTask,
    onEdit: (task) => setEditingId(task.id),
    afterRemove: afterRemove ? () => afterRemove() : undefined,
    limits,
    capOf: () => cap,
  });

  const rules = useRecurrenceRules(Boolean(data?.recurrence_rule_id));
  const rule: Rule | null = data?.recurrence_rule_id ? (rules.data?.find((one) => one.id === data.recurrence_rule_id) ?? null) : null;

  // the thread on screen is a thread seen: the read cursor follows the newest message (D-61),
  // once per cursor — `base` is a new object every render
  const newestSeq = (messages.data ?? []).reduce((max, message) => Math.max(max, message.seq), 0);
  const companyId = me.companyId;
  const markRead = base.markRead;
  const marked = useRef("");
  useEffect(() => {
    if (newestSeq === 0) return;
    const cursor = `${taskId}:${newestSeq}`;
    if (marked.current === cursor) return;
    marked.current = cursor;
    markRead({ taskId, companyId, seq: newestSeq });
  }, [taskId, companyId, newestSeq, markRead]);
  useEffect(() => {
    clearTaskNotifications(taskId);
  }, [taskId, newestSeq]);

  return {
    task: data,
    loading: task.isLoading,
    /** the task did not come, and not because it is gone: «не найдена» would be a guess */
    failure: taskLoad.kind === "failed" && !NO_ROW.test(task.error?.message ?? "") ? taskLoad : null,
    retrying: task.isFetching,
    retry: () => {
      void task.refetch();
      void messages.refetch();
    },
    messages: messages.data,
    messagesLoading: messages.isLoading,
    threadLoad: loadStateOf(messages),
    signals,
    reason,
    keys,
    letters,
    acts,
    rule,
    editing,
    setEditing,
    /** a task the reader sees and does not run (a head's view of the director's order, D-229) */
    readOnly,
    /** a subtask's cap on its deadline — its parent's (D-242); null — none */
    cap,
    /** the reader heads a department (D-229): no reactions with points, the moves inside his branch */
    head: Boolean(limits),
    /** who reads the panel: «Ваши слова» only to the one who said them */
    meId: me.userId,
  };
}

export type DeskTask = ReturnType<typeof useDeskTask>;
