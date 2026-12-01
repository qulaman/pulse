"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import { shortName } from "@/lib/people/names";
import { usePeople, type Person } from "@/lib/people/queries";
import { useRoster } from "@/lib/people/roster";
import { foldRu, searchPeople } from "@/lib/people/search";

/** Matches shown under the field at once; the rest — by typing more. */
const SHOWN = 6;
const EVERYONE = "__everyone";

/**
 * Who is invited, on the desk (wave 3): the chosen as chips in one field, a search typed into its
 * end — the matches open under it in the flow of the form (never a second dialog), ↑/↓ move, Enter
 * or a click adds, Backspace in the empty search takes the last chip off. «Все сотрудники» is the
 * first match while nothing is typed. `closeRef` — the form's Esc asks the list to close first.
 *
 * Who is away says so (D-180) — «сейчас в отпуске», «сейчас на больничном» beside the name in the
 * matches and on the chip: the profile knows only today, not dates, so nothing more is promised.
 * A chip of somebody who has left the team keeps their name and says «не в команде» (saving drops
 * them, `edit_event` takes active people only).
 */
export function PeopleField({
  ids,
  everyone,
  onChange,
  hideIds = [],
  closeRef,
  placeholder = "Добавить участника — имя или должность",
  testId,
  shown = SHOWN,
}: {
  ids: string[];
  everyone: boolean;
  onChange: (next: { ids: string[]; everyone: boolean }) => void;
  hideIds?: string[];
  /** Set to a function that closes the open list and says whether it was open. */
  closeRef?: RefObject<(() => boolean) | null>;
  placeholder?: string;
  testId?: string;
  /** Matches under the field at once (a small card shows fewer). */
  shown?: number;
}) {
  const roster = useRoster();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  // the arrows chose a line: Enter takes it even with nothing typed («Все сотрудники»)
  const [keyed, setKeyed] = useState(false);

  // the whole company, the ones who left too: the availability of each, and the name of a chip the roster no longer has
  const everybody = usePeople();
  const profiles = useMemo(() => new Map((everybody.data ?? []).map((person) => [person.id, person])), [everybody.data]);
  const people = useMemo(() => (roster.data ?? []).filter((person) => !hideIds.includes(person.id)), [roster.data, hideIds]);
  const byId = useMemo(() => new Map((roster.data ?? []).map((person) => [person.id, person])), [roster.data]);
  const matches = useMemo(() => {
    const found = searchPeople(people, query).filter((person) => !ids.includes(person.id));
    const all = !everyone && (!query.trim() || foldRu("все сотрудники").includes(foldRu(query.trim())));
    return [...(all ? [{ id: EVERYONE, full_name: "Все сотрудники", position: "приглашение каждому" }] : []), ...found].slice(0, shown);
  }, [people, query, ids, everyone, shown]);

  useLayoutEffect(() => {
    if (!closeRef) return;
    closeRef.current = () => {
      if (!open) return false;
      setOpen(false);
      setQuery("");
      return true;
    };
  });

  const add = (id: string) => {
    if (id === EVERYONE) onChange({ ids: [], everyone: true });
    else onChange({ ids: [...ids, id], everyone: false });
    setQuery("");
    setAt(0);
    setKeyed(false);
    input.current?.focus();
  };
  const drop = (id: string | null) => {
    if (id === null) onChange({ ids, everyone: false });
    else onChange({ ids: ids.filter((other) => other !== id), everyone });
    input.current?.focus();
  };

  const listed = open && matches.length > 0;

  // the list folds when the field loses the caret — a click on «Создать» under it too: its room stays
  // until that click is over, so the button under the pointer stays under it and one click creates
  // (the phone's «Делегировать» keeps the tap on a name so, live pass 2026-12-01). On the window, in
  // capture: before the blur folds the list
  const room = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!listed) return;
    const hold = (event: PointerEvent) => {
      const box = room.current;
      if (!box || box.contains(event.target as Node)) return;
      box.style.minHeight = `${box.offsetHeight}px`;
      const free = () => {
        window.removeEventListener("click", free, true);
        window.removeEventListener("pointercancel", free, true);
        requestAnimationFrame(() => {
          box.style.minHeight = "";
        });
      };
      window.addEventListener("click", free, true);
      window.addEventListener("pointercancel", free, true);
    };
    window.addEventListener("pointerdown", hold, true);
    return () => window.removeEventListener("pointerdown", hold, true);
  }, [listed]);

  return (
    <div ref={room} className="flex flex-col gap-1" data-testid={testId}>
      <div
        className="field flex min-h-9 cursor-text flex-wrap items-center gap-x-3 gap-y-1 px-0 py-1"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            event.preventDefault();
            input.current?.focus();
          }
        }}
      >
        {everyone ? <PersonChip label="Все сотрудники" onRemove={() => drop(null)} /> : null}
        {ids.map((id) => {
          const profile = profiles.get(id);
          const name = byId.get(id)?.full_name ?? profile?.full_name;
          return <PersonChip key={id} label={shortName(name) || "…"} name={name} note={noteOf(profile)} onRemove={() => drop(id)} />;
        })}
        <input
          ref={input}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setAt(0);
            setKeyed(false);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(event) => {
            if (event.code === "ArrowDown" || event.code === "ArrowUp") {
              if (!listed) {
                setOpen(true);
                return;
              }
              event.preventDefault();
              setKeyed(true);
              setAt((index) => (keyed ? index + (event.code === "ArrowDown" ? 1 : matches.length - 1) : event.code === "ArrowDown" ? 0 : matches.length - 1) % matches.length);
            } else if ((event.code === "Enter" || event.code === "NumpadEnter") && listed && (query.trim() || keyed) && !event.ctrlKey && !event.metaKey) {
              // Enter picks what is typed or chosen by the arrows; an untouched empty search lets Enter submit the form
              event.preventDefault();
              event.stopPropagation();
              const pick = matches[Math.min(at, matches.length - 1)];
              if (pick) add(pick.id);
            } else if (event.code === "Backspace" && !query) {
              if (everyone) drop(null);
              else if (ids.length > 0) drop(ids[ids.length - 1]);
            }
          }}
          placeholder={ids.length === 0 && !everyone ? placeholder : ""}
          aria-label="Участники"
          role="combobox"
          aria-controls={listId}
          aria-expanded={listed}
          aria-autocomplete="list"
          className="h-7 min-w-[120px] flex-1 bg-transparent text-[14px] leading-5 outline-none placeholder:text-muted"
        />
      </div>
      {listed ? (
        <ul id={listId} role="listbox" className="[&>li]:border-b [&>li]:border-border/60" data-testid="desk-people-options">
          {matches.map((person, index) => (
            <li key={person.id}>
              <button
                type="button"
                role="option"
                aria-selected={index === at && (keyed || Boolean(query.trim()))}
                // the caret stays in the search: a click picks without taking the focus away
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setAt(index)}
                onClick={() => add(person.id)}
                className={`flex h-8 w-full items-center gap-2.5 px-1 text-left ${index === at && (keyed || query.trim()) ? "bg-surface-2" : "hover:bg-surface-2/70"}`}
              >
                <span className="min-w-0 flex-1 truncate text-[13px] leading-[18px]">{person.full_name}</span>
                {awayOf(profiles.get(person.id)) ? (
                  <span className="cal-away shrink-0 text-[12px] leading-4" data-testid="desk-people-away">
                    {awayOf(profiles.get(person.id))}
                  </span>
                ) : person.position ? (
                  <span className="max-w-[45%] shrink-0 truncate text-[12px] leading-4 text-muted">{person.position}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** «сейчас в отпуске» — what the profile says of today; null for somebody at work or unknown. */
function awayOf(profile: Pick<Person, "availability" | "is_active"> | undefined): string | null {
  if (!profile || !profile.is_active || profile.availability === "active") return null;
  return profile.availability === "sick" ? "сейчас на больничном" : "сейчас в отпуске";
}

/** The quiet word after a chip's name: away today, or no longer in the team. */
function noteOf(profile: Pick<Person, "availability" | "is_active"> | undefined): string | null {
  if (profile && !profile.is_active) return "не в команде";
  return awayOf(profile);
}

function PersonChip({ label, name, note = null, onRemove }: { label: string; name?: string; note?: string | null; onRemove: () => void }) {
  return (
    <span className="inline-flex h-6 max-w-full items-center gap-0.5 text-[14px] font-medium leading-5" data-name={name}>
      <span className="truncate">{label}</span>
      {note ? <span className="cal-away ml-1 shrink-0 text-[12px] font-normal leading-4">{note}</span> : null}
      <button
        type="button"
        aria-label={`Убрать: ${label}`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onRemove}
        className="flex h-6 w-6 items-center justify-center rounded-[6px] text-[14px] leading-none text-muted transition-colors duration-[140ms] hover:bg-surface-2 hover:text-danger"
      >
        ×
      </button>
    </span>
  );
}
