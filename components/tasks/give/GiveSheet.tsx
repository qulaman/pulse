"use client";

import { useMemo, useState } from "react";

import { PeoplePicker, type PeoplePickerProps } from "@/components/people/PeoplePicker";
import { Icon } from "@/components/tasks/icons";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { DateTimeField } from "@/components/ui/datetime/DateTimeField";
import { Sheet } from "@/components/ui/Sheet";
import { humanAqtobe } from "@/lib/ai/time";
import { shortName } from "@/lib/people/names";
import { useRoster } from "@/lib/people/roster";
import { canGive, emptyGive, GIVE_LIMITS, GIVE_PROBLEM_WORDS, givePresets, giveProblems, giveWhen, nextOpening, type GiveDraft } from "@/lib/tasks/give";
import { useGiveTask } from "@/lib/tasks/mutations";
import { TEXT } from "@/lib/tasks/status-text";
import { useQuietHours } from "@/lib/voice/quietHours";

/**
 * What the screen that opens the form knows about the people of «Кому» (the picker's own optional
 * props): a set checked in one tap («Весь отдел»), a fact under each name, who stands first.
 */
export type GiveWho = Pick<Extract<PeoplePickerProps, { mode: "many" }>, "group" | "notes" | "firstIds">;

/**
 * «Новая задача» of a head on the phone (D-227): the form of `lib/tasks/give.ts` in a sheet — «Кому»
 * (the people of the branch, one or several, through the one people picker, D-108), «Что сделать»,
 * «Подробности», «Срок» (the director's four chips and a date of one's own), «Срочно», «Поручить».
 * Outside the delivery window it says when the task goes. A thin wrapper: the rules, the body and
 * the call are the core's (`giveProblems`, `giveBody`, `useGiveTask`) — the computer's form reads them too.
 */
export function GiveSheet({
  open,
  onClose,
  branch,
  head,
  departmentId,
  companyId,
  preset = null,
  who,
}: {
  open: boolean;
  onClose: () => void;
  /** the people a head may give tasks to */
  branch: ReadonlySet<string>;
  head: { id: string; full_name: string };
  departmentId: string | null;
  companyId: string;
  /** opened from a person: they stand in «Кому» already */
  preset?: string | null;
  /** what the caller's screen knows about the people of «Кому»; absent — the plain list */
  who?: GiveWho;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Новая задача">
      {/* born with every opening: an empty form, or the person it was opened from */}
      {open ? <GiveForm onDone={onClose} branch={branch} head={head} departmentId={departmentId} companyId={companyId} preset={preset} who={who} /> : null}
    </Sheet>
  );
}

function GiveForm({
  onDone,
  branch,
  head,
  departmentId,
  companyId,
  preset,
  who,
}: {
  onDone: () => void;
  branch: ReadonlySet<string>;
  head: { id: string; full_name: string };
  departmentId: string | null;
  companyId: string;
  preset: string | null;
  who?: GiveWho;
}) {
  const [draft, setDraft] = useState<GiveDraft>(() => emptyGive(preset ? [preset] : []));
  const [picking, setPicking] = useState(false);
  const [ownDate, setOwnDate] = useState(false);
  const [touched, setTouched] = useState(false);
  const [now] = useState(() => new Date());
  const presets = useMemo(() => givePresets(now), [now]);
  const roster = useRoster();
  const names = useMemo(() => new Map((roster.data ?? []).map((person) => [person.id, person.full_name])), [roster.data]);
  const { quiet, opensAt } = useQuietHours();
  const { give, busy } = useGiveTask();
  const set = (patch: Partial<GiveDraft>) => setDraft((was) => ({ ...was, ...patch }));
  const problems = giveProblems(draft, new Date());
  const said = (problem: (typeof problems)[number]) => (touched || (problem !== "nobody" && problem !== "no_title") ? GIVE_PROBLEM_WORDS[problem] : null);
  const when = giveWhen(quiet, opensAt);
  const presetOn = presets.find((choice) => choice.iso === draft.deadlineIso) ?? null;

  const submit = () => {
    setTouched(true);
    if (!canGive(draft, new Date()) || busy) return;
    const people = draft.assigneeIds.map((id) => ({ id, full_name: names.get(id) ?? "" }));
    // outside the window the server holds the tasks for the morning (D-38): «У отдела» says so at once
    const heldUntil = quiet ? nextOpening(new Date(), opensAt) : null;
    give({ draft, people, head, departmentId, companyId, heldUntil });
    onDone();
  };

  return (
    <div className="flex flex-col gap-3" data-testid="give-form">
      {/* «Кому»: the people chosen, the picker by a tap */}
      <div>
        <Label>Кому</Label>
        <button
          type="button"
          onClick={() => setPicking(true)}
          data-testid="give-who"
          className="field flex min-h-[48px] w-full flex-wrap items-center gap-1.5 px-3 py-2 text-left"
        >
          {draft.assigneeIds.length === 0 ? (
            <span className="text-[16px] text-muted">Выберите человека</span>
          ) : (
            draft.assigneeIds.map((id) => (
              <span key={id} className="rounded-full bg-accent/12 px-2.5 py-0.5 text-[14px] font-semibold leading-5 text-text">
                {shortName(names.get(id)) || "…"}
              </span>
            ))
          )}
          <span className="ml-auto text-muted">
            <Icon name="open" size={14} />
          </span>
        </button>
        <Problem words={problems.includes("nobody") ? said("nobody") : problems.includes("too_many") ? said("too_many") : null} />
      </div>

      <div>
        <Label>Что сделать</Label>
        <input
          type="text"
          value={draft.title}
          onChange={(event) => set({ title: event.target.value })}
          maxLength={GIVE_LIMITS.title + 20}
          placeholder="Обзвонить дилеров по новому прайсу"
          aria-label="Что сделать"
          data-testid="give-title"
          className="field min-h-[48px] w-full px-3 text-[16px] outline-none placeholder:text-muted focus:border-accent"
        />
        <Problem words={problems.includes("no_title") ? said("no_title") : problems.includes("title_long") ? said("title_long") : null} />
      </div>

      <div>
        <Label>Подробности</Label>
        <textarea
          value={draft.body}
          onChange={(event) => set({ body: event.target.value })}
          rows={2}
          placeholder="По желанию"
          aria-label="Подробности"
          data-testid="give-body"
          className="field w-full resize-none px-3 py-2.5 text-[16px] leading-[22px] outline-none placeholder:text-muted focus:border-accent"
        />
        <Problem words={problems.includes("body_long") ? said("body_long") : null} />
      </div>

      <div>
        <Label>Срок</Label>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]" role="group" aria-label="Срок" data-testid="give-due">
          <Chip tone={draft.deadlineIso === null && !ownDate ? "accent" : "neutral"} aria-pressed={draft.deadlineIso === null && !ownDate} onClick={() => { setOwnDate(false); set({ deadlineIso: null }); }} className="shrink-0">
            {TEXT.noDeadline.replace(/^./, (letter) => letter.toUpperCase())}
          </Chip>
          {presets.map((choice) => {
            const on = !ownDate && presetOn?.iso === choice.iso;
            return (
              <Chip key={choice.label} tone={on ? "accent" : "neutral"} aria-pressed={on} onClick={() => { setOwnDate(false); set({ deadlineIso: on ? null : choice.iso }); }} className="shrink-0">
                {choice.label}
              </Chip>
            );
          })}
          <Chip tone={ownDate ? "accent" : "neutral"} aria-pressed={ownDate} onClick={() => setOwnDate((was) => !was)} className="shrink-0" data-testid="give-own-date">
            Дата и время
          </Chip>
        </div>
        {ownDate ? (
          <div className="mt-2">
            <DateTimeField value={draft.deadlineIso} onChange={(iso) => set({ deadlineIso: iso })} now={now} />
          </div>
        ) : draft.deadlineIso ? (
          <p className="mt-1.5 px-1 text-[13px] leading-4 text-muted">Сдать {humanAqtobe(new Date(draft.deadlineIso), now)}</p>
        ) : null}
        <Problem words={problems.includes("deadline_past") ? said("deadline_past") : null} />
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={draft.urgent}
        onClick={() => set({ urgent: !draft.urgent })}
        data-testid="give-urgent"
        className="flex min-h-[48px] items-center gap-2 rounded-[14px] px-1 text-left text-[16px] font-medium"
      >
        <span className={draft.urgent ? "text-warn" : "text-muted"}>
          <Icon name="flame" size={18} />
        </span>
        <span className="flex-1">Срочно</span>
        <span
          aria-hidden
          className="relative h-[26px] w-[44px] rounded-full transition-colors duration-[160ms]"
          style={{ background: draft.urgent ? "var(--warn)" : "var(--surface-2)" }}
        >
          <span className="absolute top-[3px] h-5 w-5 rounded-full bg-text transition-[left] duration-[160ms]" style={{ left: draft.urgent ? 21 : 3 }} />
        </span>
      </button>

      <div className="pt-1">
        {when ? (
          <p className="mb-2 text-center text-[13px] leading-4 text-muted" data-testid="give-when">
            Сейчас тихие часы — {when}
          </p>
        ) : null}
        <Button block onClick={submit} disabled={busy || (touched && !canGive(draft, new Date()))} data-testid="give-submit">
          Поручить
        </Button>
      </div>

      <PeoplePicker
        open={picking}
        onClose={() => setPicking(false)}
        mode="many"
        title="Кому?"
        onlyIds={branch}
        hideIds={[head.id]}
        selectedIds={draft.assigneeIds}
        onDone={({ ids }) => set({ assigneeIds: ids })}
        group={who?.group}
        notes={who?.notes}
        firstIds={who?.firstIds}
      />
    </div>
  );
}

function Label({ children }: { children: string }) {
  return <p className="mb-1.5 px-1 font-display text-[12px] font-semibold uppercase leading-4 tracking-[0.09em] text-muted">{children}</p>;
}

function Problem({ words }: { words: string | null }) {
  return words ? <p className="mt-1 px-1 text-[13px] leading-4 text-danger">{words}</p> : null;
}
