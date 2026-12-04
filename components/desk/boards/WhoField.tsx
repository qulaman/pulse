"use client";

import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import type { DepartmentRef } from "@/lib/ai/departments";
import { suggestPeople } from "@/lib/desk/suggest";
import { dropLayer, pushLayer } from "@/components/desk/ui/layers";
import { addresseeLabel, departmentOptions, type Addressee, type DepartmentOption } from "@/lib/mindboard/handout";
import { shortName } from "@/lib/people/names";

/** A person «Кому» can find: the team's rows fit. */
export type WhoPerson = { id: string; full_name: string; position?: string | null; aliases?: string[] | null; is_active: boolean; availability?: string | null };

type Option = { kind: "person"; person: WhoPerson } | { kind: "department"; department: DepartmentOption };

/**
 * «Кому» of the desk's hand-out (D-177, D-254): a name typed — two letters, the desk's
 * `suggestPeople` — or a department («прод», «отдел»): its head gets the task, as a spoken «отделу
 * продаж» does (D-225), and the option says who that is before anything is sent. Enter takes the
 * match and goes on (`onNext`); a comma or Shift+Enter takes it and stays for one more person —
 * each of them gets a task of their own (D-02). The chosen are chips; Backspace in the empty field
 * takes the last one back; Esc clears what is typed and stops there — a dialog round the field
 * stays. `browse` — the whole team under the empty field, for the mouse; the arrows walk it too, and
 * Enter takes the row they stand on (none until they moved: Enter alone picks nobody by chance).
 */
export function WhoField({
  team,
  departments,
  chosen,
  onChange,
  onNext,
  onStep,
  onSubmit,
  placeholder = "Кому",
  browse = false,
  handout = false,
  autoFocus = false,
  testId,
  selfId = null,
}: {
  team: readonly WhoPerson[];
  departments: readonly DepartmentRef[];
  chosen: readonly Addressee[];
  onChange: (people: Addressee[]) => void;
  /** Enter took a match, or was pressed in the empty field: on to the next line. */
  onNext?: () => void;
  /** ↑/↓ with no list open: the field above or below. */
  onStep?: (to: 1 | -1) => void;
  /** Enter in the empty field with somebody chosen — a form sends itself. */
  onSubmit?: () => void;
  placeholder?: string;
  browse?: boolean;
  /** A field of «Раздать поручения»: the board's keys find it by `data-handout`. */
  handout?: boolean;
  autoFocus?: boolean;
  testId?: string;
  /** Who gives the task — left out of `team`; a department of his own is named as his. */
  selfId?: string | null;
}) {
  const [text, setText] = useState("");
  // −1 — no row yet: the list of the whole team waits for an arrow or a click
  const [at, setAt] = useState(-1);
  const [focused, setFocused] = useState(false);
  const list = useRef<HTMLSpanElement>(null);

  const options = useMemo<Option[]>(() => {
    const taken = new Set(chosen.map((person) => person.id));
    const free = team.filter((person) => !taken.has(person.id));
    if (text.trim().length < 2) {
      // the mouse's way: everybody, until the first one is chosen
      return browse && !text.trim() && chosen.length === 0 ? free.map((person) => ({ kind: "person" as const, person })) : [];
    }
    const viaTaken = new Set(chosen.flatMap((person) => (person.via ? [person.via.id] : [])));
    return [
      ...suggestPeople(free, text, 5).map((person) => ({ kind: "person" as const, person })),
      ...departmentOptions(text, departments, team, undefined, selfId)
        .filter((department) => !viaTaken.has(department.id))
        .map((department) => ({ kind: "department" as const, department })),
    ];
  }, [team, departments, chosen, text, browse, selfId]);

  const pickable = (option: Option | undefined): option is Option => Boolean(option && (option.kind === "person" || option.department.head));
  const typing = text.trim() !== "";
  const active = pickable(options[at]) ? options[at] : typing ? options.find(pickable) : undefined;

  // Esc clears the typed words first: while there are some, the field is the top layer, and a
  // dialog round it leaves this Esc alone (`layers.ts`)
  const holdsEsc = focused && text !== "";
  useEffect(() => {
    if (!holdsEsc) return;
    const layer = pushLayer();
    return () => dropLayer(layer);
  }, [holdsEsc]);

  // the arrows walk a list longer than its window: the option they stand on stays in sight
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const choose = (option: Option, stay: boolean) => {
    const person: Addressee | null =
      option.kind === "person"
        ? { id: option.person.id, full_name: option.person.full_name }
        : option.department.head
          ? { ...option.department.head, via: { id: option.department.id, name: option.department.name } }
          : null;
    if (!person) return;
    setText("");
    setAt(-1);
    // one task a person: a head already chosen by name is now chosen as the department
    onChange([...chosen.filter((other) => other.id !== person.id), person]);
    if (!stay) onNext?.();
  };

  const move = (by: 1 | -1) =>
    setAt((was) => {
      for (let next = was + by; next >= 0 && next < options.length; next += by) if (pickable(options[next])) return next;
      return was;
    });

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (focused && options.length > 0) move(event.key === "ArrowDown" ? 1 : -1);
      else onStep?.(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      if (active) choose(active, event.shiftKey);
      else if (!typing) {
        if (onSubmit && chosen.length > 0) onSubmit();
        else onNext?.();
      }
    } else if (event.key === "," && typing && active) {
      event.preventDefault();
      choose(active, true);
    } else if (event.key === "Backspace" && !text && chosen.length > 0) {
      event.preventDefault();
      onChange(chosen.slice(0, -1));
    } else if (event.key === "Escape" && text) {
      event.preventDefault();
      event.stopPropagation();
      setText("");
      setAt(-1);
    }
  };

  return (
    <span className="board-who relative" data-testid={testId}>
      {chosen.map((person) => (
        <span key={person.id} className="board-who-chip" data-testid="board-handout-chosen" title={person.via ? `Отдел «${person.via.name}» — задачу получит ${person.full_name}` : person.full_name}>
          {addresseeLabel(person)}
          <button type="button" tabIndex={-1} aria-label={`Убрать: ${addresseeLabel(person)}`} onClick={() => onChange(chosen.filter((other) => other.id !== person.id))} className="desk-focus">
            <X aria-hidden size={12} />
          </button>
        </span>
      ))}
      <input
        {...(handout ? { "data-handout": "" } : {})}
        {...(autoFocus ? { "data-autofocus": "" } : {})}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setAt(event.target.value.trim() ? 0 : -1);
        }}
        onKeyDown={onKey}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={chosen.length > 0 ? "" : placeholder}
        aria-label="Кому поручить"
        autoComplete="off"
        spellCheck={false}
        className={`board-who-field ${chosen.length > 0 ? "w-10" : ""}`}
      />
      {focused && options.length > 0 ? (
        <span ref={list} className="board-who-list" role="listbox" data-browse={text.trim() ? undefined : ""}>
          {options.map((option) => {
            const on = option === active;
            if (option.kind === "person") {
              return (
                <button
                  key={option.person.id}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={on}
                  // a press before the blur, so the click lands on the name
                  onMouseDown={(event) => {
                    event.preventDefault();
                    choose(option, event.shiftKey);
                  }}
                  className="board-who-option"
                >
                  <span className="truncate">{option.person.full_name}</span>
                  {option.person.position ? <span className="truncate text-muted">{option.person.position}</span> : null}
                </button>
              );
            }
            const { department } = option;
            return (
              <button
                key={department.id}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={on}
                aria-disabled={department.head ? undefined : true}
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(option, event.shiftKey);
                }}
                className="board-who-option"
                data-testid="board-who-department"
              >
                <span className="truncate">Отдел «{department.name}»</span>
                <span className="truncate text-muted">
                  {department.head ? `получит ${shortName(department.head.full_name)}${department.standsFor ? ` · ${department.standsFor}` : " · руководитель"}` : `${department.why} — выберите человека`}
                </span>
              </button>
            );
          })}
        </span>
      ) : null}
    </span>
  );
}
