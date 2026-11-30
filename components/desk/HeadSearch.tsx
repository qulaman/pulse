"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";

import { Kbd } from "@/components/desk/ui/Kbd";
import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { COMMAND_FIELD_ID } from "@/lib/desk/keys";
import { matchSections, matchTasks, type PaletteSection } from "@/lib/desk/palette";
import { DESK_NAV, DESK_PROFILE, DESK_PROFILE_KEY } from "@/lib/desk/routes";
import { shortName } from "@/lib/people/names";
import { useMyBranch } from "@/lib/people/org-queries";
import { useHeadTasks } from "@/lib/tasks/department-queries";
import { useMe, useMyTasks, type TaskWithPeople } from "@/lib/tasks/queries";

const LIST_ID = "desk-head-search-list";

/** A head's places (D-229): his sections, the two parts of «Задачи», «Новая задача». */
const PLACES: (PaletteSection & { words?: string })[] = [
  ...DESK_NAV.manager,
  { href: "/desk/tasks?view=mine", label: "Задачи → Мои дела" },
  { href: "/desk/tasks?view=department", label: "Задачи → Отдел" },
  { href: "/desk/tasks?view=department&new=1", label: "Новая задача" },
  { href: DESK_PROFILE, label: "Профиль", key: DESK_PROFILE_KEY },
];

type Row = { kind: "place"; place: PaletteSection } | { kind: "task"; task: TaskWithPeople };

/**
 * The head's line at the top of the desk (D-229): voice and the parser are the director's (the owner,
 * 2026-11-30), so a head has no order line — this one finds. Ctrl+K or «/» puts the caret in it; the
 * words find his sections and his tasks — his own orders and his department's — and Enter opens the
 * first (or the one ↑/↓ chose). Nothing typed here is ever sent: a task is given with «Новая задача».
 */
export function HeadSearch() {
  const router = useRouter();
  const me = useMe().data;
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);
  const [chosen, setChosen] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const own = useMyTasks(touched ? me?.userId : undefined);
  const { reach } = useMyBranch(me?.userId, touched);
  const theirs = useHeadTasks(me?.userId, reach, touched);

  useShortcuts("Поиск", [
    { keys: ["Ctrl K"], label: "Найти задачу или раздел" },
    { keys: ["/"], label: "Найти (вне поля)" },
    { keys: ["↑", "↓"], label: "Выбрать" },
    { keys: ["Enter"], label: "Открыть выбранное" },
    { keys: ["Esc"], label: "Выйти из поиска" },
  ]);

  const query = value.trim();
  const rows = useMemo<Row[]>(() => {
    if (!query) return [];
    const byId = new Map([...(theirs.data ?? []), ...(own.data ?? [])].map((task) => [task.id, task]));
    const plain = [...byId.values()].map((task) => ({ id: task.id, title: task.title, status: task.status, assignee: task.assignee?.full_name ?? null, deadline: task.deadline, created_at: task.created_at }));
    const tasks = matchTasks(query, plain, 6).flatMap((hit) => {
      const task = byId.get(hit.id);
      return task ? [task] : [];
    });
    return [...matchSections(query, PLACES, 4).map((place): Row => ({ kind: "place", place })), ...tasks.map((task): Row => ({ kind: "task", task }))];
  }, [query, own.data, theirs.data]);
  const open = focused && rows.length > 0;
  const current = Math.min(chosen, rows.length - 1);

  const go = (row: Row) => {
    setValue("");
    setChosen(0);
    field.current?.blur();
    router.push(row.kind === "place" ? row.place.href : `/desk/tasks?id=${row.task.id}${row.task.assignee_id === me?.userId ? "&view=mine" : "&view=department"}`);
  };

  return (
    <div className="relative min-w-0 flex-1" data-testid="desk-head-search">
      {/* the order line's own frame (D-214): the same place, the same field — it finds, it never sends */}
      <div className="desk-command field flex h-12 items-center gap-2.5 rounded-[2px] pl-3.5 pr-2.5">
        <Search aria-hidden size={16} className="shrink-0 text-muted" />
        <input
          ref={field}
          id={COMMAND_FIELD_ID}
          type="search"
          value={value}
          placeholder="Найти задачу или раздел"
          aria-label="Найти задачу или раздел"
          aria-controls={open ? LIST_ID : undefined}
          aria-expanded={open}
          aria-activedescendant={open ? `${LIST_ID}-${current}` : undefined}
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          onFocus={() => {
            setFocused(true);
            setTouched(true);
          }}
          onBlur={() => setFocused(false)}
          onChange={(event) => {
            setValue(event.target.value);
            setChosen(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              if (value) setValue("");
              else field.current?.blur();
              return;
            }
            if (!open) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setChosen((at) => (at + (event.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length);
            } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              go(rows[current]);
            }
          }}
          data-testid="desk-head-search-field"
          className="min-w-0 flex-1 bg-transparent text-[14px] leading-5 outline-none placeholder:text-text/45"
          style={{ caretColor: "var(--accent)" }}
        />
        <span aria-hidden className="pointer-events-none flex shrink-0 items-center gap-1">
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </span>
      </div>
      {open ? (
        <ul
          id={LIST_ID}
          role="listbox"
          aria-label="Найдено"
          className="desk-pop absolute left-0 top-[calc(100%+6px)] z-30 max-h-[min(60vh,440px)] w-[min(560px,100%)] overflow-y-auto rounded-[12px] border border-border bg-surface py-1"
          style={{ boxShadow: "var(--shadow-raised)" }}
          data-testid="desk-head-search-list"
        >
          {rows.map((row, index) => (
            <li
              key={row.kind === "place" ? `place:${row.place.href}` : `task:${row.task.id}`}
              id={`${LIST_ID}-${index}`}
              role="option"
              aria-selected={index === current}
              data-kind={row.kind}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => index !== current && setChosen(index)}
              onClick={() => go(row)}
              className={`flex h-9 cursor-default items-center gap-2.5 px-3 text-[14px] leading-5 ${index === current ? "bg-surface-2" : ""}`}
            >
              {row.kind === "place" ? (
                <span className="truncate">{row.place.label}</span>
              ) : (
                <>
                  <StatusGlyph status={row.task.status} size={16} />
                  <span className="min-w-0 truncate">{row.task.title}</span>
                  <span className="ml-auto shrink-0 truncate pl-2 text-[12px] leading-4 text-muted">
                    {row.task.assignee_id === me?.userId ? "мои дела" : shortName(row.task.assignee?.full_name)}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
