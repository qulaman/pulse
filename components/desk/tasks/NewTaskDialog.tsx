"use client";

import { Check } from "lucide-react";
import { useMemo, useState } from "react";

import { UrgentSwitch } from "@/components/desk/confirm/EntityEditor";
import { WhenField } from "@/components/desk/confirm/WhenField";
import { Dialog } from "@/components/desk/ui/Dialog";
import { Face, useAvatars } from "@/components/desk/ui/Face";
import { Button } from "@/components/ui/Button";
import { shortName } from "@/lib/people/names";
import { searchPeople } from "@/lib/people/search";
import { canGive, emptyGive, GIVE_LIMITS, GIVE_PROBLEM_WORDS, giveProblems, giveWhen, nextOpening, type GiveDraft } from "@/lib/tasks/give";
import { useGiveTask } from "@/lib/tasks/mutations";
import { useQuietHours } from "@/lib/voice/quietHours";

export type GivePerson = { id: string; full_name: string; position?: string | null };

/** Over this many people the list gets a search of its own. */
const SEARCH_FROM = 8;

const LABEL = "pt-2 text-[13px] leading-5 text-muted";

/**
 * «Новая задача» of a head on the desk (D-227, D-229): voice and the parser are the director's, so a
 * head fills the task in by hand — «Кому» (the people of his branch, one or several), «Что сделать»
 * (one line), «Подробности», «Срок», «Срочно» — and «Поручить». The rules and the body of
 * `POST /api/tasks` are the phone's (`lib/tasks/give.ts`); the call is the phone's (`useGiveTask`): one
 * key a tap, the rows stand in «У отдела» at once, and outside the delivery window the foot says
 * «уйдёт в 08:00». Ctrl+Enter gives; Esc closes and keeps nothing.
 */
export function NewTaskDialog({
  open,
  onClose,
  people,
  head,
  departmentId,
  companyId,
  preset = [],
}: {
  open: boolean;
  onClose: () => void;
  /** the head's branch, by name */
  people: readonly GivePerson[];
  head: { id: string; full_name: string };
  departmentId: string | null;
  companyId: string;
  /** a person the form opens with (a «+» at a person) */
  preset?: readonly string[];
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Новая задача" width="md">
      {open ? <GiveForm people={people} head={head} departmentId={departmentId} companyId={companyId} preset={preset} onDone={onClose} /> : null}
    </Dialog>
  );
}

function GiveForm({
  people,
  head,
  departmentId,
  companyId,
  preset,
  onDone,
}: {
  people: readonly GivePerson[];
  head: { id: string; full_name: string };
  departmentId: string | null;
  companyId: string;
  preset: readonly string[];
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<GiveDraft>(() => emptyGive(preset));
  const [query, setQuery] = useState("");
  const [tried, setTried] = useState(false);
  const avatars = useAvatars();
  const hours = useQuietHours();
  const { give, busy } = useGiveTask();
  const now = new Date();
  const problems = giveProblems(draft, now);
  const ready = canGive(draft, now);
  const set = (patch: Partial<GiveDraft>) => setDraft((was) => ({ ...was, ...patch }));
  const toggle = (id: string) => set({ assigneeIds: draft.assigneeIds.includes(id) ? draft.assigneeIds.filter((one) => one !== id) : [...draft.assigneeIds, id] });

  const shown = useMemo(() => {
    const list = [...people].sort((a, b) => a.full_name.localeCompare(b.full_name, "ru"));
    return query.trim() ? searchPeople(list.map((person) => ({ ...person, aliases: [] })), query, list.length) : list;
  }, [people, query]);

  const submit = () => {
    setTried(true);
    if (!ready || busy) return;
    give({ draft, people, head, departmentId, companyId, heldUntil: hours.quiet ? nextOpening(new Date(), hours.opensAt) : null });
    onDone();
  };
  // what stops «Поручить» is said under its field once the head has tried — never shouted at the start
  const said = (problem: (typeof problems)[number]) => (tried || problem === "deadline_past" || problem === "title_long") && problems.includes(problem);
  const when = giveWhen(hours.quiet, hours.opensAt);

  return (
    <form
      className="flex flex-col gap-3"
      data-testid="desk-new-task"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && (event.code === "Enter" || event.code === "NumpadEnter")) {
          event.preventDefault();
          submit();
        }
      }}
    >
      <div className="grid grid-cols-[112px_minmax(0,1fr)] items-start gap-x-3 gap-y-3">
        <span className={LABEL}>Кому</span>
        <div className="min-w-0">
          {people.length > SEARCH_FROM ? (
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Имя или должность"
              aria-label="Найти человека"
              className="desk-input mb-1.5 h-9 w-full text-[14px] leading-5 outline-none placeholder:text-muted"
            />
          ) : null}
          {people.length === 0 ? (
            <p className="pt-2 text-[13px] leading-5 text-muted">В вашем отделе пока никого — людей добавляют директор и секретарь</p>
          ) : (
            <ul role="listbox" aria-multiselectable aria-label="Кому" className="no-bar flex max-h-[232px] flex-col overflow-y-auto rounded-[8px] border border-border" data-testid="desk-new-task-people">
              {shown.map((person) => {
                const on = draft.assigneeIds.includes(person.id);
                return (
                  <li key={person.id} role="option" aria-selected={on}>
                    <button
                      type="button"
                      onClick={() => toggle(person.id)}
                      className={`flex h-10 w-full items-center gap-2.5 px-3 text-left transition-colors duration-[140ms] hover:bg-surface-2 ${on ? "bg-accent/[0.07]" : ""}`}
                      data-person={person.id}
                    >
                      <Face person={{ id: person.id, full_name: person.full_name, avatar_url: avatars.get(person.id) ?? null }} size={22} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[14px] leading-5">{shortName(person.full_name)}</span>
                        {person.position ? <span className="truncate text-[12px] leading-4 text-muted">{person.position}</span> : null}
                      </span>
                      <span
                        aria-hidden
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border ${on ? "border-accent bg-accent text-bg" : "border-muted/60"}`}
                      >
                        {on ? <Check size={11} strokeWidth={3} /> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {draft.assigneeIds.length > 1 ? (
            <p className="mt-1 text-[12px] leading-4 text-muted">
              Каждому придёт своя задача · {draft.assigneeIds.length} из {GIVE_LIMITS.people}
            </p>
          ) : null}
          {said("nobody") || said("too_many") ? (
            <p className="tasks-edit-problem" data-testid="desk-new-task-problem">
              {GIVE_PROBLEM_WORDS[said("nobody") ? "nobody" : "too_many"]}
            </p>
          ) : null}
        </div>

        <span className={LABEL}>Что сделать</span>
        <div className="min-w-0">
          <input
            data-autofocus
            value={draft.title}
            onChange={(event) => set({ title: event.target.value })}
            maxLength={GIVE_LIMITS.title + 50}
            placeholder="Одной строкой — что сделать"
            aria-label="Что сделать"
            aria-invalid={said("no_title") || said("title_long") ? true : undefined}
            data-testid="desk-new-task-title"
            className="desk-input h-9 w-full text-[14px] leading-5 outline-none placeholder:text-muted"
          />
          {said("no_title") || said("title_long") ? <p className="tasks-edit-problem">{GIVE_PROBLEM_WORDS[said("no_title") ? "no_title" : "title_long"]}</p> : null}
        </div>

        <span className={LABEL}>Подробности</span>
        <div className="min-w-0">
          <textarea
            value={draft.body}
            onChange={(event) => set({ body: event.target.value })}
            rows={3}
            maxLength={GIVE_LIMITS.body + 50}
            placeholder="Можно не писать"
            aria-label="Подробности"
            data-testid="desk-new-task-body"
            className="desk-input block w-full resize-none text-[14px] leading-5 outline-none placeholder:text-muted"
          />
          {said("body_long") ? <p className="tasks-edit-problem">{GIVE_PROBLEM_WORDS.body_long}</p> : null}
        </div>

        <span className={LABEL}>Срок</span>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <WhenField
                value={draft.deadlineIso}
                label="Срок"
                emptyText="без срока"
                tone={said("deadline_past") ? "danger" : undefined}
                onChange={(deadlineIso) => set({ deadlineIso })}
                testId="desk-new-task-when"
              />
            </div>
            <UrgentSwitch on={draft.urgent} onChange={(urgent) => set({ urgent })} size="field" />
          </div>
          {said("deadline_past") ? <p className="tasks-edit-problem">{GIVE_PROBLEM_WORDS.deadline_past}</p> : null}
        </div>
      </div>

      <div className="flex items-center gap-3 border-t border-border pt-3">
        <p className="min-w-0 flex-1 text-[12px] leading-[18px] text-muted" data-testid="desk-new-task-when-line">
          {when ? `Сейчас тихие часы — ${when}` : draft.assigneeIds.length > 1 ? "Каждый получит уведомление сразу" : "Человек получит уведомление сразу"}
        </p>
        <Button type="button" size="sm" variant="secondary" onClick={onDone}>
          Отмена
        </Button>
        <Button type="submit" size="sm" disabled={!ready} loading={busy} data-testid="desk-new-task-give">
          Поручить
        </Button>
      </div>
    </form>
  );
}
