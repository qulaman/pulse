"use client";

import type { ReactNode } from "react";

import { PassedReactionNote, ReactionBadge } from "@/components/points/ReactionBar";
import { dativeName } from "@/lib/tasks/issued";
import { usePassedReactions, useReactionPrices, useTaskReactions } from "@/lib/points/game";
import { usePointsEnabled } from "@/lib/points/queries";
import { REACTION_GLYPH, type ReactionCode } from "@/lib/points/reactions";
import type { PassedReaction } from "@/lib/points/doer";

/**
 * The director's reaction where its holder reads his tasks at a computer (D-133, D-237, D-245) — the
 * phone's `ReactionBadge` and `PassedReactionNote` in a card's line: on his own task, gold — «🔥 от
 * директора · +10» (the points while the company plays); on a task he passed down, the doer's —
 * quiet, «❤️ Бекзату», never as his own; while the card already says «делает Бекзат», the name is not
 * said twice — the glyph stands after it (`tail`: «делает Бекзат · ❤️»). One read for every card
 * (`task_reactions`, RLS: the reader's own and the ones he passed down).
 */
export function useHolderReactions(enabled = true): {
  /** at the head of the card's line: gold on his own task; the doer's «❤️ Бекзату» while nobody does it now */
  lead: (task: { id: string }, doing: boolean) => ReactNode;
  /** after «делает Бекзат»: the doer's reaction as a glyph */
  tail: (task: { id: string }, doing: boolean) => ReactNode;
} {
  const reactions = useTaskReactions(enabled);
  const passed = usePassedReactions(enabled);
  const prices = useReactionPrices();
  const points = usePointsEnabled().data === true;
  return {
    lead: function leadOf(task, doing) {
      const code = reactions.data?.[task.id];
      if (code) return <OwnReaction code={code} points={points ? prices[code] : null} />;
      const theirs = passed.data?.[task.id];
      return theirs && !doing ? <PassedReactionMark passed={theirs} /> : null;
    },
    tail: function tailOf(task, doing) {
      const theirs = passed.data?.[task.id];
      return theirs && doing ? <PassedReactionGlyph passed={theirs} /> : null;
    },
  };
}

/**
 * The same on the task's own panel: the phone's badge and note as they are (`TaskStatusCard`) — gold
 * «🔥 от директора · +10» on his own task, «❤️ Бекзату» on one he passed down; nothing without one.
 */
export function HolderReaction({ taskId, className = "" }: { taskId: string; className?: string }) {
  const reactions = useTaskReactions();
  const passed = usePassedReactions();
  const prices = useReactionPrices();
  const points = usePointsEnabled().data === true;
  const code = reactions.data?.[taskId];
  if (code) return <ReactionBadge code={code} points={points ? prices[code] : null} className={className} />;
  const theirs = passed.data?.[taskId];
  return theirs ? <PassedReactionNote passed={theirs} className={className} /> : null;
}

/** «🔥 от директора · +10» — gold, as the phone's badge, a line's size. */
export function OwnReaction({ code, points }: { code: ReactionCode; points: number | null }) {
  return (
    <span className="font-semibold" data-testid="reaction-badge" style={{ color: "var(--gold)" }}>
      <span aria-hidden>{REACTION_GLYPH[code]}</span> от директора{points && points > 0 ? <span className="nums"> · +{points}</span> : null}
    </span>
  );
}

/** «❤️» after «делает Бекзат» — the doer named once; whose the reaction is, under the hand. */
export function PassedReactionGlyph({ passed }: { passed: PassedReaction }) {
  const words = `Реакция директора — ${passed.doer ? dativeName(passed.doer) : "тому, кто сделал работу"}`;
  return (
    <span data-testid="reaction-passed" title={words} aria-label={words}>
      {REACTION_GLYPH[passed.code]}
    </span>
  );
}

/** «❤️ Бекзату» — the director's reaction on a task passed down is the doer's (D-237): said quietly. */
export function PassedReactionMark({ passed }: { passed: PassedReaction }) {
  return (
    <span data-testid="reaction-passed" title="Реакция директора — тому, кто сделал работу">
      <span aria-hidden>{REACTION_GLYPH[passed.code]}</span> {passed.doer ? dativeName(passed.doer) : "тому, кто сделал работу"}
    </span>
  );
}
