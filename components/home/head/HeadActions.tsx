"use client";

import { memo, useState } from "react";

import { ActionButton, LineRow } from "@/components/home/kit";
import { Sheet } from "@/components/ui/Sheet";
import { humanAqtobe } from "@/lib/ai/time";
import type { TaskWithPeople } from "@/lib/tasks/queries";

/**
 * The head's own moves, right under the verdict (D-264) — always in one place, on the first screen
 * whatever the day brings: «Новая задача» — the form of D-227, by hand (a head has no voice, D-227) —
 * and beside it «Делегировать» the director's order he holds (D-223: the order stays his, a person of
 * the branch gets the work). With one order to pass down the press opens «Кому делегировать?» at
 * once; with several it asks which first; with none the key is not there. The ways to «Отдел» and
 * «Отчёты отдела» live where their numbers are: on the tiles, the people's head and the reports' row.
 * «Новая задача» is the screen's one key in the accent only on a day when nothing waits for him
 * (`calm`); while something does, the accent is that card's key and this one is the neutral plate.
 */
export const HeadActions = memo(function HeadActions({
  onGive,
  canGive = true,
  calm = true,
  delegable,
  onDelegate,
  now,
}: {
  onGive: () => void;
  /** there is somebody in the branch to give a task to */
  canGive?: boolean;
  /** nothing on the home waits for his tap: «Новая задача» leads the screen */
  calm?: boolean;
  /** his own orders he may pass down now (`canDelegate`) */
  delegable: readonly TaskWithPeople[];
  onDelegate: (task: TaskWithPeople) => void;
  now: Date;
}) {
  const [choosing, setChoosing] = useState(false);
  if (!canGive && delegable.length === 0) return null;
  return (
    <section className="flex gap-3" data-testid="head-actions">
      {canGive ? (
        <ActionButton icon="plus" size="lg" look={calm ? undefined : "plain"} onClick={onGive} testId="head-give" className="min-w-0 flex-1 !px-3">
          Новая задача
        </ActionButton>
      ) : null}
      {delegable.length > 0 ? (
        <ActionButton icon="delegate" size="lg" variant="secondary" block={!canGive} onClick={() => (delegable.length === 1 ? onDelegate(delegable[0]) : setChoosing(true))} testId="head-delegate" className="shrink-0 !px-4">
          Делегировать
        </ActionButton>
      ) : null}
      <Sheet open={choosing} onClose={() => setChoosing(false)} title="Что делегировать?">
        <div className="flex flex-col gap-2 pb-2" data-testid="head-delegate-list">
          {delegable.map((task) => (
            <LineRow
              key={task.id}
              plate
              wrap
              icon="delegate"
              title={task.title}
              sub={task.deadline ? `срок ${humanAqtobe(new Date(task.deadline), now)}` : "без срока"}
              onPress={() => {
                setChoosing(false);
                onDelegate(task);
              }}
            />
          ))}
        </div>
      </Sheet>
    </section>
  );
});
