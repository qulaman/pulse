"use client";

import { useMemo, useState } from "react";

import { DeadlineSheet } from "@/components/confirm/DeadlineSheet";
import { EntityCard } from "@/components/confirm/EntityCard";
import { useLearnName } from "@/components/dictionary/useLearnName";
import { PeoplePicker } from "@/components/people/PeoplePicker";
import { departmentQuestion, pickedMatch } from "@/lib/confirm/department";
import { namesById } from "@/lib/confirm/entities";
import { useMyBranch } from "@/lib/people/org-queries";
import { useRoster } from "@/lib/people/roster";
import { usePointsEnabled } from "@/lib/points/queries";
import { useIngestStore } from "@/lib/store/ingest";
import { useMe } from "@/lib/tasks/queries";

/** Five and up: the list turns into one-liners and the screen stops being a wall (FRONTEND). */
const COMPACT_FROM = 5;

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
  // a head gives tasks to the people of the branch only (D-222): the cards offer nobody else
  const head = me.data?.role === "manager";
  const { branch } = useMyBranch(myId, head);
  const only = head ? branch : null;

  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [deadlineIndex, setDeadlineIndex] = useState<number | null>(null);

  // The task is clear but the person is not: the people are listed right on the card.
  const people = useMemo(
    () =>
      (roster.data ?? [])
        .filter((user) => user.id !== myId && (!only || only.has(user.id)))
        .map((user) => ({ user_id: user.id, full_name: user.full_name })),
    [roster.data, myId, only],
  );

  const learnName = useLearnName();

  const pickAssignee = (index: number, user: { user_id: string; full_name: string }) => {
    // a name the AI could not place, now placed by hand: remembered at once, «Отменить» 5 s (D-192) —
    // the company's dictionary is the director's to teach; a head's pick only places the card
    const before = entities[index];
    if (before && !head) learnName(before, user);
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
  const toggle = (index: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const openAssignee = assigneeIndex === null ? null : entities[assigneeIndex];
  const openDeadline = deadlineIndex === null ? null : entities[deadlineIndex];

  return (
    <>
      <div className="space-y-3" data-entity-list="">
        {entities.map((entity, index) => (
          <EntityCard
            key={`${entity.kind}-${index}`}
            entity={entity}
            index={index}
            compact={compact}
            expanded={expanded.has(index)}
            onToggle={() => toggle(index)}
            onPatch={(patch) => editEntity(index, patch)}
            onRemove={() => removeEntity(index)}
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
        onlyIds={only}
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
