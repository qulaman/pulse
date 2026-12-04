"use client";

import { useState } from "react";

import { PeoplePicker } from "@/components/people/PeoplePicker";
import { useAssignNote } from "@/lib/notes/assign";
import { firstLine } from "@/lib/notes/list";
import type { Note } from "@/lib/notes/queries";
import { requestKey } from "@/lib/request-key";
import { useQuietHours } from "@/lib/voice/quietHours";

/**
 * «Кому поручить?» over a note or a board's point (D-108): the people sheet, and a tap on a
 * name sends the task from here. After hours it says when the person will get it, and
 * «отправить сразу» sends it now anyway — the same promise and the same way out as the
 * send bar of /confirm (D-38).
 */
export function AssignSheet({ note, onClose, me }: { note: Note | null; onClose: () => void; me: { userId: string } | undefined }) {
  const assign = useAssignNote(me);
  const { quiet, opensAt } = useQuietHours();
  const [now, setNow] = useState(false);

  const close = () => {
    setNow(false);
    onClose();
  };

  return (
    <PeoplePicker
      open={note !== null}
      onClose={close}
      title="Кому поручить?"
      subject={note ? firstLine(note.text) : null}
      // a thought is handed to someone else: the author is not on the list
      hideIds={me ? [me.userId] : undefined}
      footer={
        quiet ? (
          <button
            type="button"
            onClick={() => setNow((was) => !was)}
            aria-pressed={now}
            data-testid="assign-now"
            className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-[14px] border border-border/70 px-3 text-left text-[13px] leading-4 text-muted"
          >
            <span>{now ? "Уйдёт сразу, несмотря на тихие часы" : `Тихие часы — человек получит утром в ${opensAt}`}</span>
            <span className="shrink-0 font-semibold" style={{ color: "var(--accent)" }}>
              {now ? "утром" : "сразу"}
            </span>
          </button>
        ) : null
      }
      onPick={(person) => {
        // the key is the pick's (principle 7): a second tap on the name after a lost answer lands on the task already made
        if (note) assign.mutate({ note, person, forceNow: now, client_request_id: requestKey(`assign:${note.id}:${person.id}:${now}`) });
      }}
    />
  );
}
