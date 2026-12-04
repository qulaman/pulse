"use client";

import { useMemo, useState } from "react";

import { DeadlineSheet } from "@/components/confirm/DeadlineSheet";
import { EntityCard } from "@/components/confirm/EntityCard";
import { useLearnName } from "@/components/dictionary/useLearnName";
import { PeoplePicker } from "@/components/people/PeoplePicker";
import { namesById } from "@/lib/confirm/entities";
import { departmentQuestion, pickedMatch } from "@/lib/confirm/department";
import { useRoster } from "@/lib/people/roster";
import { usePointsEnabled } from "@/lib/points/queries";
import { useIngestStore } from "@/lib/store/ingest";
import { useMe } from "@/lib/tasks/queries";

/** Five and up: the list turns into one-liners and the screen stops being a wall (FRONTEND). */
const COMPACT_FROM = 5;

let keySeq = 0;
/** A key for a card that is its own for as long as the card lives. */
const freshKey = () => `entity-${++keySeq}`;

/**
 * The parsed phrase as cards, with everything that edits them — the roster, the assignee
 * picker and the deadline sheet. Shared by the two places a phrase is confirmed: inline
 * on the board (`ConfirmInline`, the normal way) and the standalone `/confirm` screen a
 * draft is reopened from. Nothing here sends: the caller owns that.
 */
export function ConfirmList({
  assigneeIndex,
  onAssigneeIndex,
}: {
  /** the «кому?» sheet is controlled: the face on the board opens it without owning the list */
  assigneeIndex: number | null;
  onAssigneeIndex: (index: number | null) => void;
}) {
  const entities = useIngestStore((state) => state.entities);
  const editEntity = useIngestStore((state) => state.editEntity);
  const removeEntity = useIngestStore((state) => state.removeEntity);

  const roster = useRoster();
  const me = useMe();
  const myId = me.data?.userId;
  const pointsEnabled = usePointsEnabled().data === true;

  // A card's own state — «раскрыта», an open editor, words half typed — follows its entity, not its
  // place in the list: with the place as the key, removing a card handed its draft to the next one.
  const [keys, setKeys] = useState<string[]>(() => entities.map(freshKey));
  // the list changed by itself (a new parse): the places are all there is to go by
  if (keys.length !== entities.length) setKeys(entities.map((_, index) => keys[index] ?? freshKey()));
  const remove = (index: number) => {
    setKeys((was) => was.filter((_, at) => at !== index));
    removeEntity(index);
  };

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [deadlineIndex, setDeadlineIndex] = useState<number | null>(null);

  // The task is clear but the person is not: the people are listed right on the card.
  const people = useMemo(
    () =>
      (roster.data ?? [])
        .filter((user) => user.id !== myId)
        .map((user) => ({ user_id: user.id, full_name: user.full_name })),
    [roster.data, myId],
  );

  const learnName = useLearnName();

  // `department_id` — a department chip: the card stands on that department (D-236)
  const pickAssignee = (index: number, user: { user_id: string; full_name: string; department_id?: string }) => {
    // a name the AI could not place, now placed by hand: remembered at once, «Отменить» 5 s (D-192)
    const before = entities[index];
    if (before) learnName(before, user);
    editEntity(index, {
      assignee_id: user.user_id,
      assignee_name: null,
      // a department named in the words stays with the match: «руководитель · Продажи» beside its head (D-225)
      assignee: pickedMatch(before?.assignee, user),
      blocked: undefined,
    });
  };

  const nameOf = useMemo(() => namesById(roster.data, entities), [roster.data, entities]);

  const compact = entities.length >= COMPACT_FROM;
  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const openAssignee = assigneeIndex === null ? null : entities[assigneeIndex];
  const openDeadline = deadlineIndex === null ? null : entities[deadlineIndex];

  return (
    <>
      <div className="space-y-3" data-entity-list="">
        {entities.map((entity, index) => (
          <EntityCard
            // with the kind: a new parse that puts another kind in the same place starts its card afresh
            key={`${keys[index] ?? index}:${entity.kind}`}
            entity={entity}
            index={index}
            compact={compact}
            expanded={expanded.has(keys[index] ?? "")}
            onToggle={() => toggle(keys[index] ?? "")}
            onPatch={(patch) => editEntity(index, patch)}
            onRemove={() => remove(index)}
            onOpenAssignee={() => onAssigneeIndex(index)}
            onPickAssignee={(user) => pickAssignee(index, user)}
            people={people}
            pointsEnabled={pointsEnabled}
            onOpenDeadline={() => setDeadlineIndex(index)}
            nameOf={nameOf}
          />
        ))}
      </div>

      <PeoplePicker
        open={openAssignee !== null}
        onClose={() => onAssigneeIndex(null)}
        title="Кому?"
        subject={openAssignee?.kind === "task" ? openAssignee.title : null}
        hint={
          departmentQuestion(openAssignee?.assignee) ??
          ((openAssignee?.assignee?.candidates.length ?? 0) > 0
            ? "Понял задачу, но имя подходит нескольким. Кому из них?"
            : "Понял задачу, но не понял, кому. Выберите человека")
        }
        suggestedIds={(openAssignee?.assignee?.candidates ?? []).map((candidate) => candidate.user_id)}
        onPick={(person) => {
          if (assigneeIndex !== null) pickAssignee(assigneeIndex, { user_id: person.id, full_name: person.full_name });
        }}
      />

      <DeadlineSheet
        open={openDeadline !== null}
        onClose={() => setDeadlineIndex(null)}
        currentIso={openDeadline?.kind === "task" ? openDeadline.deadline_iso : null}
        onPick={(iso) => {
          if (deadlineIndex === null) return;
          // A deadline the director set by hand needs neither confidence nor a source phrase.
          editEntity(deadlineIndex, {
            deadline_iso: iso,
            deadline_confidence: iso === null ? null : 1,
            deadline_source_text: null,
          });
        }}
      />
    </>
  );
}
