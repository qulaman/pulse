"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";

import { ruleLine, ruleState } from "@/components/recurrence/RecurrenceSection";
import { AnswerSheet } from "@/components/tasks/director/AnswerSheet";
import { DirectorSheets, type DirectorSheetName, type PassTo } from "@/components/tasks/director/DirectorSheets";
import { Icon } from "@/components/tasks/icons";
import { Button } from "@/components/ui/Button";
import { Sheet, SHEET_CLOSE_MS } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toast";
import { haptic } from "@/lib/haptics";
import { shortName } from "@/lib/people/names";
import { peopleQuery } from "@/lib/people/queries";
import { useRecurrenceRules, useUpdateRule } from "@/lib/recurrence/queries";
import type { DeskAction } from "@/lib/tasks/reasons";
import { reassignNeedsDeadline, untilWords, type Suggestion, type TimeRequest } from "@/lib/tasks/lifecycle";
import { approveSendsUp, outsideBranch, reissueNeedsChoice, SENT_UP } from "@/lib/tasks/head-view";
import { bossText } from "@/lib/tasks/issued";
import { handoverAsksDeadline, withinCeiling } from "@/lib/tasks/parent-deadline";
import { cachedBound, cachedDoer, cachedTask } from "@/lib/tasks/task-cache";
import type { TaskActions } from "@/lib/tasks/mutations";
import type { Me, TaskWithPeople } from "@/lib/tasks/queries";

import { ACTION_ICON, ACTION_LABEL, allActionsFor } from "./DirectorTaskCard";

/**
 * `shown` — the keys already on the card or screen: «Ещё» does not offer them a second time.
 * `doer` — «Удалить» of a task passed down: who does its work, said in the sheet (D-223).
 * `why` — «Кому передать?» opened instead of the one press on the colleague a refusal suggested (B-17).
 */
type SheetState = { name: DirectorSheetName | "answer" | "more"; taskId: string; passTo?: PassTo; shown?: readonly DeskAction[]; doer?: string | null; why?: string | null } | null;

/**
 * «Все действия» says a little more than a key on a card has room for — in the words of the keys
 * (one action, one word: «Передать», «Срок», FIX §4.4).
 */
const MORE_LABEL: Partial<Record<DeskAction, string>> = {
  grant: "Согласовать срок",
  retime: "Другой срок",
  keep: "Оставить прежний срок",
  handoff: "Передать предложенному",
  reissue: "Выдать снова",
};

/**
 * The two ends that look alike, told apart in words under their names: a recall stays in the
 * history and the person sees it; a delete leaves nothing.
 */
const MORE_HINT: Partial<Record<DeskAction, string>> = {
  revoke: "исполнитель увидит, что задача отозвана; она останется в истории",
  remove: "стереть без следа, вместе с перепиской",
};

/**
 * What the director's buttons do, wherever a task shows them — a card of «Задачи» or the
 * task's own screen (D-83, D-87): the existing actions with a receipt in words («Принято ·
 * Асхат»), the sheets that ask before a move (rework, deadline, to whom, recall, delete, an
 * answer in words), and «Все действия». One hook, so a button cannot mean two things on two screens.
 */
export function useDirectorControls({
  base,
  companyId,
  tasks,
  questionOf,
  requestOf = () => null,
  suggestionOf = () => null,
  now,
  onThread = true,
  afterRemove,
  viewer = null,
  onlyIds = null,
  doerOf,
  cardOf,
}: {
  base: TaskActions;
  companyId: string;
  /** every task these controls may be asked about */
  tasks: readonly TaskWithPeople[];
  /** the employee's open question of a task, for «Ответить словами» */
  questionOf: (taskId: string) => string | null;
  /** the employee's request for time still waiting (D-128) */
  requestOf?: (taskId: string) => TimeRequest | null;
  /** the colleague suggested with a refusal (D-128) */
  suggestionOf?: (taskId: string) => Suggestion | null;
  now: Date;
  /** «Открыть переписку» in «Все действия» — off on the task's own screen */
  onThread?: boolean;
  /** after «Удалить» — the task's own screen has nothing left to show */
  afterRemove?: () => void;
  /**
   * Who presses the keys, when it is not the director (D-222): a head runs the department's tasks
   * with the same keys but «Удалить» (`delete_task` stays the director's), and the head's accept of
   * their own subtask sends their task up to the director (D-223). Absent — the director, as always.
   */
  viewer?: Pick<Me, "userId" | "role"> | null;
  /** Whom «Передать» and «Выдать снова» may give the task to (the head's branch); absent — anybody. */
  onlyIds?: ReadonlySet<string> | null;
  /** Who does the work of a task passed down (its full name), as the screen knows it; absent or unknown — the phone's caches are asked. */
  doerOf?: (taskId: string) => string | null | undefined;
  /** The card a chosen date flies into — the open copy of the task on a screen that shows it twice (D-241); absent — the task's own. */
  cardOf?: (taskId: string) => string;
}): {
  actions: TaskActions;
  press: (action: DeskAction, task: TaskWithPeople) => void;
  answer: (task: TaskWithPeople, text: string | null, deadlineIso?: string) => void;
  more: (task: TaskWithPeople, shown?: readonly DeskAction[]) => void;
  sheets: ReactNode;
} {
  const router = useRouter();
  const [sheet, setSheet] = useState<SheetState>(null);
  const queryClient = useQueryClient();

  const byId = (id: string) => tasks.find((task) => task.id === id) ?? null;
  // the latest a subtask may be due: its order's date, as the phone's caches hold the order (D-242)
  const ceilingOf = (task: TaskWithPeople) => cachedBound(queryClient, task);
  // a task made by a repeating order carries the rule's switch in «Все действия» (D-148)
  const rules = useRecurrenceRules(tasks.some((task) => task.recurrence_rule_id));
  const updateRule = useUpdateRule();
  const named = (text: string, task: TaskWithPeople) => {
    const who = shortName(task.assignee?.full_name);
    return who ? `${text} · ${who}` : text;
  };

  // the same actions with a receipt in words: the card leaves under the thumb, the toast says where it
  // went. «Принято», «Снова отправлено», «Отозвано» and «Удалено» are the mutation's own, with
  // «Отменить» (D-139); «Выдать снова» and «Передать» open the new task from their toast (D-146).
  const actions: TaskActions = {
    ...base,
    transition: (input) => {
      const task = byId(input.taskId);
      base.transition(input);
      if (task && input.toStatus === "rework") toast(named("На доработку", task));
    },
    // a deadline picked by hand waits out «Отменить»: the employee's phone hears of it after (D-187)
    extend: (input) => {
      const task = byId(input.taskId);
      const words = input.deadlineIso ? `Сдать ${untilWords(input.deadlineIso, now)}` : "Без срока";
      base.extend({ ...input, undo: task ? named(words, task) : words });
    },
    reissue: (input) => base.reissue({ ...input, onOpen: (id) => router.push(`/tasks/${id}`) }),
    reassign: (input) => base.reassign({ ...input, onOpen: (id) => router.push(`/tasks/${id}`) }),
  };

  const press = (action: DeskAction, task: TaskWithPeople) => {
    switch (action) {
      case "approve":
        haptic(15);
        // the subtask of a task the accepting head holds: the same call sends it up (D-223) — to the
        // director, or to the head above when the task above is a department's own
        if (viewer && task.delegated_from) {
          const above = cachedTask(queryClient, task.delegated_from);
          if (approveSendsUp(task, viewer, above)) {
            actions.transition({ taskId: task.id, toStatus: "done", undo: bossText(SENT_UP, above), alsoMove: { taskId: task.delegated_from, status: "pending_review" } });
            return;
          }
        }
        actions.transition({ taskId: task.id, toStatus: "done" });
        return;
      case "grant":
      case "keep": {
        const request = requestOf(task.id);
        // a subtask is due no later than its order (D-242): a request past it is answered with a date of
        // the head's own, the bound said in the sheet
        const bound = ceilingOf(task);
        if (action === "grant" && bound && request && !withinCeiling(request.proposed, bound.at)) {
          setSheet({ name: "extend", taskId: task.id });
          return;
        }
        haptic(12);
        actions.answerTime({ taskId: task.id, approve: action === "grant", proposedIso: request?.proposed ?? null });
        toast(named(action === "grant" ? "Срок согласован" : "Срок прежний", task));
        return;
      }
      case "retime":
        setSheet({ name: "extend", taskId: task.id });
        return;
      case "nudge":
        actions.nudge({ taskId: task.id, name: shortName(task.assignee?.full_name) });
        return;
      case "handoff": {
        const suggestion = suggestionOf(task.id);
        if (!suggestion) {
          setSheet({ name: "reassign", taskId: task.id });
          return;
        }
        // a head gives work only inside the branch (D-222): a colleague from elsewhere is not one press —
        // the choice among the head's own people opens, and says why
        const outside = outsideBranch(suggestion, onlyIds);
        if (outside) {
          setSheet({ name: "reassign", taskId: task.id, why: outside });
          return;
        }
        const person = { id: suggestion.id, full_name: suggestion.name };
        // a date behind asks for a new one — inside the order's frame, or none when the order is due itself (D-242)
        if (handoverAsksDeadline(task.deadline, ceilingOf(task)?.at ?? null, new Date())) {
          setSheet({ name: "passDeadline", taskId: task.id, passTo: { person, note: "" } });
          return;
        }
        haptic(12);
        actions.reassign({ taskId: task.id, assigneeId: person.id, assigneeName: person.full_name });
        return;
      }
      case "insist":
        actions.transition({ taskId: task.id, toStatus: "sent" });
        return;
      case "sendNow":
        // held for the morning: it goes now (D-129); the toast comes with the mutation
        haptic(10);
        actions.sendNow(task.id);
        return;
      case "open":
        router.push(`/tasks/${task.id}`);
        return;
      case "answer":
        setSheet({ name: "answer", taskId: task.id });
        return;
      case "cancel":
      case "revoke":
        setSheet({ name: "revoke", taskId: task.id });
        return;
      case "remove":
        // the work passed down goes with the task (`delete_task`): the sheet names who does it
        setSheet({ name: "delete", taskId: task.id, doer: shortName(doerOf?.(task.id) ?? cachedDoer(queryClient, task.id)?.assignee?.full_name) || null });
        return;
      case "reissue": {
        // the same person only while he still works here — the team as the phone knows it (the
        // director's screens hold it already; asked for only when it is not there) — and, for a head,
        // while he is still of the branch: the new task is the head's «Новая задача» (D-227)
        void queryClient
          .ensureQueryData(peopleQuery)
          .catch(() => null)
          .then((people) => {
            // nobody to give it to (no assignee, the person left, or left the head's branch): the picker first
            if (!task.assignee_id || !task.assignee?.full_name || reissueNeedsChoice(task, people, onlyIds)) {
              setSheet({ name: "reissueTo", taskId: task.id });
              return;
            }
            const person = { id: task.assignee_id, full_name: task.assignee.full_name };
            // a deadline already behind would reach the person late at birth: a new one first
            if (reassignNeedsDeadline(task.deadline, new Date())) {
              setSheet({ name: "reissueDeadline", taskId: task.id, passTo: { person, note: "" } });
              return;
            }
            haptic(12);
            actions.reissue({ task, assigneeId: person.id, assigneeName: person.full_name, deadlineIso: task.deadline });
          });
        return;
      }
      default:
        setSheet({ name: action, taskId: task.id });
    }
  };

  const answer = (task: TaskWithPeople, text: string | null, deadlineIso?: string) => {
    if (!text) {
      setSheet({ name: "answer", taskId: task.id });
      return;
    }
    haptic(10);
    // «Когда срок?» — «Завтра 12:00»: the date goes on the task too, quietly (the answer is the receipt)
    if (deadlineIso) base.extend({ taskId: task.id, deadlineIso });
    actions.sendMessage({ taskId: task.id, companyId, text });
    toast(named("Ответ ушёл", task));
  };

  // the task the sheets were last opened for: they stay mounted while they slide away (as in
  // useEmployeeControls) — unmounted with the state, a closing sheet vanished in one frame.
  // Each opening from nothing gets fresh sheets, so a word left in one never meets the next.
  const [heldId, setHeldId] = useState<string | null>(null);
  const [opening, setOpening] = useState({ n: 0, up: false });
  if (sheet && sheet.taskId !== heldId) setHeldId(sheet.taskId);
  if (Boolean(sheet) !== opening.up) setOpening({ n: opening.n + (sheet ? 1 : 0), up: Boolean(sheet) });
  const sheetId = sheet?.taskId ?? heldId;
  const sheetTask = sheetId ? byId(sheetId) : null;
  // answered, the question is gone from the data at once: the sheet keeps its words while it slides away
  const liveQuestion = sheetTask ? questionOf(sheetTask.id) : null;
  const [heldQuestion, setHeldQuestion] = useState<string | null>(null);
  if (liveQuestion && liveQuestion !== heldQuestion) setHeldQuestion(liveQuestion);
  const question = liveQuestion ?? heldQuestion;
  // …and the words a sheet was opened with (who does the work, why the choice opened), the same way
  const [heldWords, setHeldWords] = useState<{ doer: string | null; why: string | null }>({ doer: null, why: null });
  const openWords = sheet ? { doer: sheet.doer ?? null, why: sheet.why ?? null } : null;
  if (openWords && (openWords.doer !== heldWords.doer || openWords.why !== heldWords.why)) setHeldWords(openWords);
  const words = openWords ?? heldWords;
  const flags = sheetTask
    ? { request: Boolean(requestOf(sheetTask.id)), suggestion: Boolean(sheetTask.status === "declined" && suggestionOf(sheetTask.id)) }
    : {};
  const shown = sheet?.name === "more" ? (sheet.shown ?? []) : [];
  // «Удалить» is the director's alone (D-222): a head's «Все действия» never offers it
  const canRemove = !viewer || viewer.role === "director";
  const choices: DeskAction[] = sheetTask
    ? [...allActionsFor(sheetTask, flags).filter((action) => !shown.includes(action) && (canRemove || action !== "remove")), ...(onThread ? (["open"] as const) : [])]
    : [];
  const sheetRule = sheetTask?.recurrence_rule_id ? (rules.data?.find((rule) => rule.id === sheetTask.recurrence_rule_id) ?? null) : null;

  const sheets = sheetTask ? (
    <Fragment key={opening.n}>
      <DirectorSheets
        task={sheetTask}
        open={sheet && sheet.name !== "answer" && sheet.name !== "more" ? sheet.name : null}
        onClose={() => setSheet(null)}
        actions={actions}
        afterRemove={afterRemove}
        suggestedId={sheetTask.status === "declined" ? (suggestionOf(sheetTask.id)?.id ?? null) : null}
        passTo={sheet?.passTo ?? null}
        onlyIds={onlyIds}
        doer={words.doer}
        why={words.why}
        before={ceilingOf(sheetTask)}
        flyTo={cardOf?.(sheetTask.id)}
        canRemove={canRemove}
        onNeedsDeadline={(passTo, then) => {
          const taskId = sheetTask.id;
          // the picker leaves first, «Срок для …» slides in after it
          setSheet(null);
          setTimeout(() => setSheet({ name: then, taskId, passTo }), SHEET_CLOSE_MS);
        }}
      />
      {question ? (
        <AnswerSheet
          open={sheet?.name === "answer"}
          onClose={() => setSheet(null)}
          taskId={sheetTask.id}
          companyId={companyId}
          question={question}
          deadline={sheetTask.deadline}
          actions={{
            ...actions,
            // the date that rides with an answer in words goes with it, at once — no «Отменить» of its own
            extend: base.extend,
            sendMessage: (input) => {
              actions.sendMessage(input);
              toast(named("Ответ ушёл", sheetTask));
            },
          }}
        />
      ) : null}
      <Sheet open={sheet?.name === "more"} onClose={() => setSheet(null)} title="Действия">
        <p className="-mt-1 line-clamp-2 text-[14px] leading-[19px] text-muted">{sheetTask.title}</p>
        <div className="mt-3 flex flex-col gap-1">
          {choices.map((action) => {
            // only what cannot be taken back is red: a recall can be handed out again (D-139)
            const danger = action === "remove" || action === "cancel";
            const hint = MORE_HINT[action];
            const icon = action === "open" ? "reply" : (ACTION_ICON[action] ?? "open");
            return (
              <button
                key={action}
                type="button"
                data-testid={`more-${action}`}
                onClick={() => {
                  setSheet(null);
                  // the next sheet slides in after this one has gone
                  // «Выдать снова» may open «Кому выдать?» or «Срок для …»: it waits like the other sheets
                  const instant = action === "approve" || action === "insist" || action === "open" || action === "grant" || action === "keep" || action === "nudge" || action === "sendNow";
                  setTimeout(() => press(action, sheetTask), instant ? 0 : SHEET_CLOSE_MS);
                }}
                className={`flex min-h-[52px] items-center gap-3 rounded-[14px] px-3 text-left text-[16px] font-medium transition-colors duration-[120ms] active:bg-surface-2 ${
                  danger ? "text-danger" : "text-text"
                }`}
              >
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-[11px]"
                  style={{ background: danger ? "color-mix(in srgb, var(--danger) 12%, transparent)" : "var(--surface-2)" }}
                >
                  <Icon name={icon} size={18} />
                </span>
                <span className="min-w-0 flex-1 py-1.5">
                  <span className="block">{action === "open" ? "Открыть переписку" : (MORE_LABEL[action] ?? ACTION_LABEL[action])}</span>
                  {hint ? <span className="block text-[13px] font-normal leading-[17px] text-muted">{hint}</span> : null}
                </span>
                <span className="text-muted">
                  <Icon name="open" size={14} />
                </span>
              </button>
            );
          })}
        </div>
        {sheetRule ? (
          <div className="mt-3 rounded-[14px] border border-border/70 px-3 py-2.5" data-testid="more-repeat">
            <p className="flex items-center gap-1.5 text-[14px] leading-[19px]">
              <Icon name="repeat" size={14} />
              <span className="min-w-0">
                {ruleLine(sheetRule)}
                <span className="text-muted"> · {ruleState(sheetRule).text}</span>
              </span>
            </p>
            <Button
              variant={sheetRule.is_active ? "danger" : "secondary"}
              size="sm"
              block
              className="mt-2"
              onClick={() => {
                setSheet(null);
                updateRule.mutate({
                  id: sheetRule.id,
                  patch: { is_active: !sheetRule.is_active },
                  toast: sheetRule.is_active ? "Повтор остановлен. Эта задача остаётся" : "Повтор снова работает",
                });
              }}
            >
              {sheetRule.is_active ? "Остановить повтор" : "Возобновить повтор"}
            </Button>
          </div>
        ) : null}
      </Sheet>
    </Fragment>
  ) : null;

  return { actions, press, answer, more: (task, shown) => setSheet({ name: "more", taskId: task.id, shown }), sheets };
}
