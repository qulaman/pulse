"use client";

import { useMemo, useState } from "react";

import { UrgentSwitch } from "@/components/desk/confirm/EntityEditor";
import { WhenField } from "@/components/desk/confirm/WhenField";
import { Dialog } from "@/components/desk/ui/Dialog";
import { Button } from "@/components/ui/Button";
import type { Addressee } from "@/lib/mindboard/handout";
import { pointLabel } from "@/lib/mindboard/sketch";
import { useAssignNote } from "@/lib/notes/assign";
import { firstLine } from "@/lib/notes/list";
import type { Note } from "@/lib/notes/queries";
import { useDepartments } from "@/lib/people/org-queries";
import { usePeople, type Person } from "@/lib/people/queries";
import { requestKey } from "@/lib/request-key";
import { pluralRu } from "@/lib/tasks/status-text";
import { useQuietHours } from "@/lib/voice/quietHours";

import { WhoField } from "./WhoField";

const NO_DEPARTMENTS: never[] = [];
const NO_KIDS: Note[] = [];
const LABEL = "pt-2 text-[13px] leading-5 text-muted";

/**
 * «Поручить» of one thought or one point on the desk (D-254): «Кому» — a person, several (a task
 * each) or a department (its head gets it), «Срок» typed as it is said, «Срочно». A point with open
 * sub-points takes them inside the task as a list unless the director unticks it. Enter in the
 * empty «Кому» or Ctrl+Enter sends; after hours the foot says when the people get it and «сразу»
 * sends now (D-38). The phone keeps its sheet (`AssignSheet`); the request is the same.
 */
export function AssignDialog({
  note,
  kids = NO_KIDS,
  me,
  onClose,
}: {
  note: Note | null;
  /** The open sub-points of the point being given: they may go inside its task. */
  kids?: Note[];
  me: { userId: string } | undefined;
  onClose: () => void;
}) {
  // the dialog fades out with its form in it: the line it was opened on is kept for the way out
  const [last, setLast] = useState<{ note: Note; kids: Note[] } | null>(null);
  if (note && note.id !== last?.note.id) setLast({ note, kids });
  const shown = note ? { note, kids } : last;
  return (
    <Dialog open={note !== null} onClose={onClose} title="Поручить" width="md">
      {shown ? <AssignForm key={shown.note.id} note={shown.note} kids={shown.kids} me={me} onDone={onClose} /> : null}
    </Dialog>
  );
}

function AssignForm({ note, kids, me, onDone }: { note: Note; kids: Note[]; me: { userId: string } | undefined; onDone: () => void }) {
  const people = usePeople();
  const departments = useDepartments();
  const assign = useAssignNote(me);
  const { quiet, opensAt } = useQuietHours();
  const [chosen, setChosen] = useState<Addressee[]>([]);
  const [deadlineIso, setDeadlineIso] = useState<string | null>(null);
  const [urgent, setUrgent] = useState(false);
  const [whole, setWhole] = useState(true);
  const [now, setNow] = useState(false);

  const team = useMemo(() => (people.data ?? []).filter((person: Person) => person.is_active && person.role !== "tv" && person.id !== me?.userId), [people.data, me?.userId]);
  const ready = chosen.length > 0;

  const submit = () => {
    if (!ready) return;
    // the pick is the confirmation: the answer comes as a toast, the thought keeps its button on a failure
    const given = whole ? kids : [];
    // the key is the pick's (principle 7): the same line to the same people on the same terms, sent
    // again after a lost answer, lands on the tasks already made
    const signature = JSON.stringify(["assign", note.id, chosen.map((person) => person.id), deadlineIso, urgent, given.map((kid) => kid.id), now]);
    assign.mutate({ note, person: chosen[0], people: chosen, forceNow: now, client_request_id: requestKey(signature), deadlineIso, urgent, kids: given });
    onDone();
  };

  return (
    <form
      className="board-assign flex flex-col gap-3"
      data-testid="desk-assign"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && (event.code === "Enter" || event.code === "NumpadEnter")) {
          event.preventDefault();
          // «Срок» keeps the words typed in it on this very key: the form is sent once they are in
          const form = event.currentTarget;
          setTimeout(() => form.requestSubmit(), 0);
        }
      }}
    >
      <p className="line-clamp-2 text-[14px] leading-5 text-muted" data-testid="desk-assign-subject">
        «{firstLine(pointLabel(note.text, note.sketch))}»
      </p>
      <div className="grid grid-cols-[72px_minmax(0,1fr)] items-start gap-x-3 gap-y-3">
        <span className={LABEL}>Кому</span>
        <div className="min-w-0">
          <WhoField autoFocus browse team={team} departments={departments.data ?? NO_DEPARTMENTS} selfId={me?.userId ?? null} chosen={chosen} onChange={setChosen} onSubmit={submit} placeholder="Имя или отдел" testId="desk-assign-who" />
          {chosen.length > 1 ? <p className="mt-1 text-[12px] leading-4 text-muted">Каждому придёт своя задача</p> : null}
        </div>

        <span className={LABEL}>Срок</span>
        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">
            <WhenField value={deadlineIso} onChange={setDeadlineIso} label="Срок" emptyText="без срока" testId="desk-assign-when" />
          </div>
          <UrgentSwitch on={urgent} onChange={setUrgent} size="field" />
        </div>
      </div>

      {kids.length > 0 ? (
        <label className="board-assign-kids" data-testid="desk-assign-kids">
          <input type="checkbox" checked={whole} onChange={(event) => setWhole(event.target.checked)} />
          <span>
            Вместе с {kids.length} {pluralRu(kids.length, ["подпунктом", "подпунктами", "подпунктами"])} — пойдут в задачу списком
          </span>
        </label>
      ) : null}

      <div className="mt-auto flex items-center gap-3 border-t border-border pt-3">
        {quiet ? (
          <button type="button" aria-pressed={now} onClick={() => setNow((was) => !was)} className="board-quiet desk-focus min-w-0 flex-1" data-testid="desk-assign-now">
            <span className="truncate">{now ? "Уйдёт сразу, несмотря на тихие часы" : `Тихие часы — получат утром в ${opensAt}`}</span>
            <b>{now ? "утром" : "сразу"}</b>
          </button>
        ) : (
          <p className="min-w-0 flex-1 text-[12px] leading-[18px] text-muted">{chosen.some((person) => person.via) ? "Задача отдела приходит его руководителю" : "Уведомление придёт сразу"}</p>
        )}
        <Button type="button" size="sm" variant="secondary" onClick={onDone}>
          Отмена
        </Button>
        <Button type="submit" size="sm" disabled={!ready} data-testid="desk-assign-send">
          {chosen.length > 1 ? `Поручить · ${chosen.length}` : "Поручить"}
        </Button>
      </div>
    </form>
  );
}
