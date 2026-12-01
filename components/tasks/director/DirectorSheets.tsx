"use client";

import { useState } from "react";

import { DeadlineSheet } from "@/components/confirm/DeadlineSheet";
import { PeoplePicker, type PickedPerson } from "@/components/people/PeoplePicker";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { humanAqtobe } from "@/lib/ai/time";
import { shortName } from "@/lib/people/names";
import { reassignNeedsDeadline } from "@/lib/tasks/lifecycle";
import { handoverAsksDeadline, type BoundOwner } from "@/lib/tasks/parent-deadline";
import type { TaskActions } from "@/lib/tasks/mutations";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { useKeptWords } from "@/lib/tasks/kept-moves";
import { BUTTON, removeWords, revokeWords } from "@/lib/tasks/status-text";

import { ReworkSheet } from "../TaskSheets";

export type DirectorSheetName = "rework" | "extend" | "reassign" | "revoke" | "delete" | "passDeadline" | "reissueTo" | "reissueDeadline";

/** A reassign waiting for its new deadline (D-128): who takes the task and the director's word. */
export type PassTo = { person: PickedPerson; note: string };

/**
 * The director's sheets of a task, in one place: the thread card and the cards of
 * «Задачи» (D-83) open the same ones, so a word or a button cannot drift between them.
 * Each sheet calls the existing action and closes; nothing here decides what is allowed.
 */
export function DirectorSheets({
  task,
  open,
  onClose,
  actions,
  afterRemove,
  suggestedId,
  passTo,
  onNeedsDeadline,
  onlyIds = null,
  doer = null,
  why = null,
  before = null,
  flyTo,
  canRemove = true,
}: {
  task: TaskWithPeople;
  open: DirectorSheetName | null;
  onClose: () => void;
  actions: TaskActions;
  /** On the task's own page there is nothing left to look at after «Удалить». */
  afterRemove?: () => void;
  /** The colleague the employee suggested — on top of «Кому передать?» (D-128). */
  suggestedId?: string | null;
  /** The reassign that asks for a new deadline before it goes (D-128). */
  passTo?: PassTo | null;
  /**
   * The old deadline is behind or within the hour: the caller opens «Срок для …» — of the
   * reassign, or of «Выдать снова» (D-139).
   */
  onNeedsDeadline?: (pass: PassTo, then: "passDeadline" | "reissueDeadline") => void;
  /** Whom the task may go to: a head passes and gives again only inside the branch (D-222); absent — anybody. */
  onlyIds?: ReadonlySet<string> | null;
  /** «Удалить» of a task passed down: who does its work — it goes too (`delete_task`, D-223). */
  doer?: string | null;
  /** Why «Кому передать?» opened in place of the one press on the suggested colleague (outside the head's branch). */
  why?: string | null;
  /** A subtask's bound: no later than its order's date, and whose the order is (D-242); null — none. */
  before?: { at: string; owner: BoundOwner } | null;
  /** The card the chosen date flies into — the copy of the task that was pressed (D-241); absent — the task's own. */
  flyTo?: string;
  /** «Удалить» is the director's (D-222): a head's «Отозвать» does not offer it. */
  canRemove?: boolean;
}) {
  const [note, setNote] = useState("");
  // the comment of a return the server failed (D-130): the sheet opens with it
  const keptComment = useKeptWords(task.id, "rework");
  const now = new Date();
  const passFirst = shortName(passTo?.person.full_name);
  const oldLine = task.deadline
    ? new Date(task.deadline).getTime() < now.getTime()
      ? `Прежний срок прошёл: ${humanAqtobe(new Date(task.deadline), now)}`
      : `До прежнего срока меньше часа: ${humanAqtobe(new Date(task.deadline), now)}`
    : null;

  return (
    <>
      <ReworkSheet open={open === "rework"} onClose={onClose} initialText={keptComment} onSubmit={(comment) => actions.transition({ taskId: task.id, toStatus: "rework", comment })} />

      <DeadlineSheet
        open={open === "extend"}
        onClose={onClose}
        currentIso={task.deadline}
        subject={task.title}
        flyTo={flyTo ?? task.id}
        after={task.status === "scheduled" ? task.scheduled_send_at : null}
        before={before?.at ?? null}
        beforeOwner={before?.owner}
        onPick={(iso) => actions.extend({ taskId: task.id, deadlineIso: iso })}
      />
      <PeoplePicker
        open={open === "reassign"}
        onClose={onClose}
        title="Кому передать?"
        onlyIds={onlyIds}
        subject={task.title}
        hint={why ?? "Задача уйдёт этому человеку как новая; прежний увидит «передана»"}
        currentId={task.assignee_id}
        suggestedIds={suggestedId ? [suggestedId] : undefined}
        footer={
          <input
            type="text"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
            placeholder="Пару слов новому исполнителю — по желанию"
            aria-label="Слова новому исполнителю"
            data-testid="reassign-note"
            className="field min-h-[44px] w-full px-3 text-[16px] outline-none placeholder:text-muted focus:border-accent"
          />
        }
        onPick={(person) => {
          const word = note.trim();
          setNote("");
          // a deadline already behind (or all but gone) would reach the new person late at birth — unless
          // the order above is due itself: the copy keeps its date, nothing later may be chosen (D-242)
          if (handoverAsksDeadline(task.deadline, before?.at ?? null, new Date()) && onNeedsDeadline) {
            onNeedsDeadline({ person, note: word }, "passDeadline");
            return;
          }
          actions.reassign({ taskId: task.id, assigneeId: person.id, assigneeName: person.full_name, note: word || undefined });
        }}
      />
      <DeadlineSheet
        open={open === "passDeadline" && Boolean(passTo)}
        onClose={onClose}
        title={passFirst ? `Срок для: ${passFirst}` : "Новый срок"}
        hint={oldLine}
        currentIso={null}
        none
        before={before?.at ?? null}
        beforeOwner={before?.owner}
        onPick={(iso) => {
          if (!passTo) return;
          actions.reassign({
            taskId: task.id,
            assigneeId: passTo.person.id,
            assigneeName: passTo.person.full_name,
            changeDeadline: true,
            deadlineIso: iso,
            note: passTo.note || undefined,
          });
        }}
      />

      {/* «Выдать снова» (D-139): nobody to give it to — the picker; an old deadline — a new one */}
      <PeoplePicker
        open={open === "reissueTo"}
        onClose={onClose}
        title="Кому выдать?"
        onlyIds={onlyIds}
        subject={task.title}
        hint="Уйдёт как новая задача; эта останется как есть"
        currentId={null}
        onPick={(person) => {
          if (reassignNeedsDeadline(task.deadline, new Date()) && onNeedsDeadline) {
            onNeedsDeadline({ person, note: "" }, "reissueDeadline");
            return;
          }
          actions.reissue({ task, assigneeId: person.id, assigneeName: person.full_name, deadlineIso: task.deadline });
        }}
      />
      <DeadlineSheet
        open={open === "reissueDeadline" && Boolean(passTo)}
        onClose={onClose}
        title={passFirst ? `Срок для: ${passFirst}` : "Новый срок"}
        hint={oldLine}
        currentIso={null}
        none
        onPick={(iso) => {
          if (!passTo) return;
          actions.reissue({ task, assigneeId: passTo.person.id, assigneeName: passTo.person.full_name, deadlineIso: iso });
        }}
      />

      <Sheet open={open === "revoke"} onClose={onClose} title={BUTTON.revoke}>
        <p className="text-[16px] leading-[22px] text-muted">{revokeWords(canRemove)}</p>
        <div className="mt-4 flex gap-2">
          <Button
            variant="danger"
            block
            onClick={() => {
              actions.revoke(task.id);
              onClose();
            }}
          >
            {BUTTON.revoke}
          </Button>
          <Button variant="secondary" block onClick={onClose}>
            Не сейчас
          </Button>
        </div>
      </Sheet>

      <Sheet open={open === "delete"} onClose={onClose} title={BUTTON.remove}>
        <p className="text-[16px] leading-[22px] text-muted">{removeWords(doer)}</p>
        <div className="mt-4 flex gap-2">
          <Button
            variant="danger"
            block
            onClick={() => {
              actions.remove(task.id);
              onClose();
              afterRemove?.();
            }}
          >
            {BUTTON.remove}
          </Button>
          <Button variant="secondary" block onClick={onClose}>
            Не сейчас
          </Button>
        </div>
      </Sheet>
    </>
  );
}
