"use client";

import { ArrowUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

import { useDeskScope } from "@/components/desk/DeskScope";
import { InPanel } from "@/components/desk/ui/DeskPanel";
import { Kbd } from "@/components/desk/ui/Kbd";
import { useShortcuts } from "@/components/desk/ui/Shortcuts";
import { Tooltip } from "@/components/desk/ui/Tooltip";
import { useLineBreakSend } from "@/components/desk/ui/useLineBreakSend";
import { cancelDeskVoice } from "@/components/desk/voice/control";
import { InFlight } from "@/components/desk/voice/InFlight";
import { MicButton, RecordingHint } from "@/components/desk/voice/MicButton";
import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { isSendEnter } from "@/lib/desk/enter";
import { formatWhen } from "@/lib/desk/when";
import { COMMAND_FIELD_ID } from "@/lib/desk/keys";
import { commandHint, DEPARTMENTS_SECTION, matchCommands, matchSections, matchTasks, taskLookup } from "@/lib/desk/palette";
import { useDepartments } from "@/lib/people/org-queries";
import { useEveryDepartmentTask } from "@/lib/tasks/department-queries";
import { DESK_PROFILE, DESK_PROFILE_KEY, deskNavFor } from "@/lib/desk/routes";
import { suggestPeople, wordAtCaret } from "@/lib/desk/suggest";
import { IN_FLIGHT, VOICE_KEY } from "@/lib/desk/voice";
import { chunkOf } from "@/lib/lazy-part";
import { shortName } from "@/lib/people/names";
import { usePeople } from "@/lib/people/queries";
import { searchPeople } from "@/lib/people/search";
import { useComposeStore, type ComposePin } from "@/lib/store/compose";
import { useIngestStore, type IngestStage } from "@/lib/store/ingest";
import { useMe, useSentTasks, useTaskSearch, type TaskWithPeople } from "@/lib/tasks/queries";
import { STAGE_LINE } from "@/lib/voice/stages";

/** Stages the line shows as a thin bar under itself; the phrase is never silently in flight (D-43). */
const WORKING: ReadonlySet<IngestStage> = new Set(["uploading", "transcribing", "parsing", "sending"]);
/**
 * Stages that have something to show in the panel (D-164): the phrase on its way — from the first
 * moment, so it never seems to vanish — then the cards, the question, the failure.
 */
const IN_PANEL: ReadonlySet<IngestStage> = new Set([...IN_FLIGHT, "confirm", "sending", "question", "error"]);

type ConfirmEditor = typeof import("@/components/desk/DeskConfirm")["DeskConfirm"];

/** The order's editor, fetched once; a failed fetch (no network) is tried again the next time (lib/lazy-part.ts). */
const confirmChunk = chunkOf(() => import("@/components/desk/DeskConfirm"));

/**
 * The parsed order's editor (DeskConfirm with its fields) stands in the panel only once a phrase has
 * landed, so it is not in the desk's first load: its code comes when the browser is idle after the
 * desk has drawn, or earlier when the line takes the caret or a phrase starts (`warm`) — seconds
 * before any parse returns, so the result shows at once. Fetched ahead, it is on this computer when
 * the network goes. Until it is here the panel shows the phrase on its way (`InFlight`), never an
 * error page; a fetch that failed offline is tried again when the network is back.
 */
function useConfirmEditor(): { Editor: ConfirmEditor | null; warm: () => void } {
  const [Editor, setEditor] = useState<ConfirmEditor | null>(null);
  const warm = useCallback(() => {
    confirmChunk.load().then(
      (module) => setEditor(() => module.DeskConfirm),
      () => undefined,
    );
  }, []);
  useEffect(() => {
    const idle = typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(warm, { timeout: 4000 }) : null;
    const late = idle === null ? window.setTimeout(warm, 2000) : null;
    window.addEventListener("online", warm);
    return () => {
      if (idle !== null) window.cancelIdleCallback(idle);
      if (late !== null) window.clearTimeout(late);
      window.removeEventListener("online", warm);
    };
  }, [warm]);
  return { Editor, warm };
}

const LIST_ID = "desk-command-list";
/** The sections the line offers: the director's navigation as it stands (no «Рейтинг», «Магазин» with the points off) and the profile. */
const sectionsOf = (pointsEnabled: boolean) => [...deskNavFor("director", pointsEnabled), { href: DESK_PROFILE, label: "Профиль", key: DESK_PROFILE_KEY }];

type Person = { id: string; full_name: string; position: string | null; aliases: string[] | null };

/** One row of the palette: a move named in words, pin a person to the order, or go somewhere. */
type Row =
  | { kind: "command"; key: string; label: string; href: string; lead: boolean }
  | { kind: "pin"; person: Person }
  | { kind: "section"; href: string; label: string; key?: string }
  | { kind: "person"; person: Person }
  /** `department` — a department's task, named by its department (D-224) */
  | { kind: "task"; task: TaskWithPeople; department: string | null };

const GROUP: Record<Row["kind"], string> = { command: "Действия", pin: "Поручить", section: "Разделы", person: "Люди", task: "Задачи" };

/** What goes in front of the phrase for a pinned person: the name they are called by (as on Пульс). */
/** The field's own width, kept up to date as the window or the panel changes it — for its example. */
function useFieldWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(Number.POSITIVE_INFINITY);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const watch = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width));
    });
    watch.observe(element);
    return () => watch.disconnect();
  }, [ref]);
  return width;
}

function addressOf(person: Person): string {
  return `${person.aliases?.[0] ?? person.full_name.trim().split(/\s+/)[0]}, `;
}

function rowKey(row: Row): string {
  if (row.kind === "command") return `command:${row.key}`;
  if (row.kind === "section") return `section:${row.href}`;
  if (row.kind === "task") return `task:${row.task.id}`;
  return `${row.kind}:${row.person.id}`;
}

/**
 * The director's order line over the whole desk (D-153 §5, D-154): the product's signature — a
 * line of a form standing on the sheet's heavy rule, a real example in the field, the rule turning
 * to the pen when it has the caret (D-158). Free text goes through the very same parser as speech (principle 1; the errand matcher of D-79 §9 is
 * inside `submitText`); the stage shows under the line, the parsed order in the right-hand panel.
 *
 * It is the desk's palette too (D-154 wave 3): while the words are typed, what they may also mean
 * shows under the line from data already read — whom to give it to (the name under the caret;
 * Tab pins the person by id, D-84, and the parser no longer guesses «кому из них»), a section, a
 * person's card, a task already given — the ones loaded at once, the rest of history from the
 * server a moment later (`useTaskSearch`, never while a person is pinned: then the words are an
 * order). ↑/↓ pick a row and Enter opens it; with no row picked Enter sends the order, as always —
 * except a move named in words (D-160): «новый сотрудник», «удалить Ерлана» stand first under
 * «Действия», and when the words are short and start with the verb the row is picked by itself:
 * Enter opens the form or the «Удалить» dialog instead of sending a «не разобрал» to the parser.
 * The roster and the tasks are asked on the first focus only: asked by the shell at once, they
 * landed before the screen under it hydrated (#418).
 *
 * The line speaks too (D-164): the microphone at its right end (or «V» outside a field) records
 * the order for the pinned person or for whoever the words name — the phone's pipeline, the same
 * parse. The panel on the right opens the moment a phrase starts — «Слушаю…», «Разбираю…» with
 * the words — and the parsed order replaces it there.
 *
 * A tablet sends without a physical Enter: «Отправить» stands beside the microphone while there
 * are words (it does what Enter does), the on-screen keyboard's action key
 * is «send» (`enterKeyHint`) — without it Chrome on Android makes that key «Next» when another
 * field follows on the screen and moves the caret there — and its Enter counts while the
 * keyboard's predicted word is still open (`isSendEnter`); a keyboard that types its Enter as a
 * line break sends too (`useLineBreakSend`).
 */
export function CommandLine() {
  const router = useRouter();
  const submitText = useIngestStore((state) => state.submitText);
  const stage = useIngestStore((state) => state.stage);
  const reset = useIngestStore((state) => state.reset);
  const phrase = useIngestStore((state) => state.clientRequestId);
  // the phrase whose travelling panel was closed: it comes back by itself with the result
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [pin, setPin] = useState<ComposePin | null>(null);
  const [caret, setCaret] = useState(0);
  const [chosen, setChosen] = useState(-1);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const fieldWidth = useFieldWidth(field);
  const { Editor, warm } = useConfirmEditor();
  // a phrase has started (typed, spoken with «V», replayed from this computer): the editor comes now
  useEffect(() => {
    if (stage !== "idle") warm();
  }, [stage, warm]);
  const [touched, setTouched] = useState(false);
  const people = usePeople(touched);
  const me = useMe().data;
  const sent = useSentTasks(touched ? me?.userId : undefined);
  // the departments' tasks are found too, marked with their department (D-224); a company without
  // departments reads nothing more
  const departments = useDepartments(touched && me?.role === "director");
  const departmentNames = useMemo(() => new Map((departments.data ?? []).map((one) => [one.id, one.name])), [departments.data]);
  const theirs = useEveryDepartmentTask(touched && departmentNames.size > 0);
  const { pointsEnabled } = useDeskScope();
  const sections = useMemo(() => [...sectionsOf(pointsEnabled), ...(departmentNames.size > 0 ? [DEPARTMENTS_SECTION] : [])], [pointsEnabled, departmentNames.size]);

  useShortcuts("Строка поручения", [
    { keys: ["Ctrl K"], label: "Встать в строку" },
    { keys: ["/"], label: "Встать в строку (вне поля)" },
    { keys: ["Enter"], label: "Отправить поручение — или открыть выбранное" },
    { keys: ["↑", "↓"], label: "Выбрать раздел, человека, задачу" },
    { keys: ["Tab"], label: "Поручить человеку из подсказки" },
    { keys: ["Shift Enter"], label: "Открыть карточку человека" },
    { keys: ["Ctrl K"], label: "«новый сотрудник» или «удалить Ерлана» + Enter — действие, не поручение" },
    { keys: ["Esc"], label: "Убрать подсказку, выйти из строки" },
    { keys: [VOICE_KEY], label: "Сказать поручение голосом (вне поля); закреплённому человеку — ему" },
    { keys: ["Enter"], label: "Пока идёт запись — готово, на разбор" },
    { keys: ["Esc"], label: "Пока идёт запись — отменить, ничего не отправлять" },
  ]);

  // the recording has gone to the parser: the person pinned for it is used up, as after Enter
  useEffect(
    () =>
      useIngestStore.subscribe((state, previous) => {
        if (previous.stage === "recording" && state.stage === "uploading" && state.pinned) setPin(null);
      }),
    [],
  );

  // «Дать задачу» on a person's card: one-shot, consumed here (the phone's sheet does the same)
  useEffect(
    () =>
      useComposeStore.subscribe((state, previous) => {
        if (state.requestId === previous.requestId) return;
        const request = useComposeStore.getState().consume();
        setPin(request.pin);
        if (request.prefill) {
          setValue(request.prefill);
          // the hint under the line reads the word at the caret: it stands after the words put in
          setCaret(request.prefill.length);
        }
        field.current?.focus();
      }),
    [],
  );

  const team = useMemo<Person[]>(
    () => (people.data ?? []).filter((person) => person.is_active && person.role !== "tv" && person.role !== "director"),
    [people.data],
  );
  // the server reads titles: a name among the words goes to the assignee (`taskLookup`)
  const lookup = useMemo(() => taskLookup(value.trim(), team), [value, team]);
  const searched = useTaskSearch({ text: lookup.text, assignees: lookup.assignees, enabled: touched && focused && !pin });
  const tasks = useMemo(() => {
    // a loaded list's own copy wins
    const byId = new Map([...searched.rows, ...(theirs.data ?? []), ...(sent.data ?? [])].map((task) => [task.id, task]));
    return {
      byId,
      // the palette matches the assignee's name too: «смета ерлан», and a department's name: «продажи»
      plain: [...byId.values()].map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        assignee: task.assignee?.full_name ?? null,
        deadline: task.deadline,
        created_at: task.created_at,
        department: task.department_id ? (departmentNames.get(task.department_id) ?? null) : null,
      })),
      // hits of an older text stand under the new words only in the list of known tasks, not as hits
      found: new Set(searched.stale ? [] : searched.rows.map((task) => task.id)),
    };
  }, [sent.data, theirs.data, searched.rows, searched.stale, departmentNames]);

  // who the word under the caret may be — only while no one is pinned yet
  const at = pin ? null : wordAtCaret(value, caret);
  const query = value.trim();
  const rows = useMemo<Row[]>(() => {
    if (!query) return [];
    const offers = at ? suggestPeople(team, at.word) : [];
    const offered = new Set(offers.map((person) => person.id));
    const places = matchSections(query, sections);
    const others = searchPeople(team, query, 3).filter((person) => !offered.has(person.id));
    const found = matchTasks(query, tasks.plain, 5, tasks.found).flatMap((hit) => {
      const task = tasks.byId.get(hit.id);
      return task ? [task] : [];
    });
    const commands = matchCommands(query, team).map((command): Row => {
      if (command.kind === "new") return { kind: "command", key: "new", label: "Новый сотрудник", href: "/desk/team/new", lead: command.lead };
      if (command.kind === "list") return { kind: "command", key: "list", label: "Добавить списком из Excel", href: "/desk/team/new?tab=list", lead: false };
      if (command.kind === "team") return { kind: "command", key: "team", label: "Удалить сотрудника — выбрать в «Команде»", href: "/desk/team", lead: false };
      const who = command.person;
      return { kind: "command", key: `remove:${who.id}`, label: `Удалить: ${who.full_name}…`, href: `/desk/team?p=${who.id}&remove=1`, lead: command.lead };
    });
    // a command's words are not a name to pin: «удалить ерлана» offers no «Поручить Ерлану»
    const pinning = commands.length === 0;
    return [
      ...commands,
      ...(pinning ? offers : []).map((person): Row => ({ kind: "pin", person })),
      ...places.map((section): Row => ({ kind: "section", ...section })),
      ...others.map((person): Row => ({ kind: "person", person })),
      ...found.map((task): Row => ({ kind: "task", task, department: task.department_id ? (departmentNames.get(task.department_id) ?? "Отдел") : null })),
    ];
  }, [at, query, team, tasks, sections, departmentNames]);
  const pins = rows.filter((row) => row.kind === "pin").length;
  const open = focused && rows.length > 0 && dismissed !== value;
  // a move named in short words is picked by itself; the arrows take over (-2: nothing, on purpose)
  const lead = rows[0]?.kind === "command" && rows[0].lead;
  const current = chosen >= 0 ? chosen : chosen === -1 && lead ? 0 : -1;
  const picked = open && current >= 0 && current < rows.length ? rows[current] : null;

  const pinPerson = (person: Person) => {
    // the typed word gives way to the pin; what was before and after it stays
    const rest = at ? `${value.slice(0, at.start)}${value.slice(at.start + at.word.length)}`.replace(/^\s+/, "") : value;
    setPin({ id: person.id, name: shortName(person.full_name), address: addressOf(person) });
    setValue(rest);
    setChosen(-1);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(rest.length, rest.length);
      setCaret(rest.length);
    });
  };

  const go = (href: string) => {
    setValue("");
    setChosen(-1);
    field.current?.blur();
    router.push(href);
  };

  const act = (row: Row, alt: boolean) => {
    if (row.kind === "command") go(row.href);
    else if (row.kind === "pin" && !alt) pinPerson(row.person);
    else if (row.kind === "pin" || row.kind === "person") go(`/desk/team/${row.person.id}`);
    else if (row.kind === "section") go(row.href);
    // a department's task opens in its lane, where its row stands (its group opens for it)
    else go(`/desk/tasks?id=${row.task.id}${row.department ? "&whose=departments" : ""}`);
  };

  const working = WORKING.has(stage);
  const recording = stage === "recording";
  const inPanel = IN_PANEL.has(stage) && !(IN_FLIGHT.has(stage) && !recording && hiddenFor !== null && hiddenFor === phrase);
  const closePanel = () => {
    const now = useIngestStore.getState();
    // × or Esc on the panel: a recording is dropped; a phrase on its way only hides — the parse
    // cannot be called back, and its result opens the panel again
    if (now.stage === "recording") void cancelDeskVoice();
    else if (IN_FLIGHT.has(now.stage)) setHiddenFor(now.clientRequestId);
    else reset();
  };
  // the words go now — never while the microphone listens (its own «Готово» takes the recording),
  // never while a phrase is on its way; the field empties first, so a second call finds nothing
  const submit = () => {
    const text = value.trim();
    if (!text || working || recording) return;
    const person = pin;
    setValue("");
    setPin(null);
    setCaret(0);
    setChosen(-1);
    // the address still goes in front, so the words read as an order to that person
    void submitText(person ? `${person.address}${text}` : text, person ? { id: person.id, name: person.name } : undefined);
  };
  // what Enter does: the picked row opens, otherwise the words go
  const enter = (alt: boolean) => {
    if (picked) act(picked, alt);
    else submit();
  };
  useLineBreakSend(field, () => enter(false));
  // «Отправить» stands in the line while there are words to send
  const sendable = Boolean(value.trim()) && !working && !recording;

  return (
    <div className="relative min-w-0 flex-1">
      <div className="desk-command field flex h-12 items-center gap-2.5 rounded-[2px] pl-3.5 pr-2.5">
        {pin ? (
          <span className="inline-flex shrink-0 items-center gap-0.5 text-[14px] font-medium leading-5 text-accent" data-testid="command-pin">
            {pin.name}
            <button type="button" aria-label="Убрать исполнителя" onClick={() => setPin(null)} className="flex h-5 w-5 items-center justify-center text-[14px] leading-none text-muted hover:text-text">
              ×
            </button>
          </span>
        ) : null}
        <input
          ref={field}
          id={COMMAND_FIELD_ID}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setCaret(event.target.selectionStart ?? event.target.value.length);
            setChosen(-1);
            setDismissed(null);
          }}
          onSelect={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
          onFocus={() => {
            setTouched(true);
            setFocused(true);
            warm();
          }}
          onBlur={() => {
            setFocused(false);
            setChosen(-1);
          }}
          onKeyDown={(event) => {
            if (!open && event.code === "ArrowDown" && rows.length > 0) {
              // the list hidden by Esc comes back with its first row picked
              event.preventDefault();
              setDismissed(null);
              setChosen(0);
              return;
            }
            if (open && (event.code === "ArrowDown" || event.code === "ArrowUp")) {
              event.preventDefault();
              const down = event.code === "ArrowDown";
              const index = current;
              setChosen(down ? (index + 1 >= rows.length ? -2 : index + 1) : index <= -1 ? rows.length - 1 : index === 0 ? -2 : index - 1);
              return;
            }
            if (open && pins > 0 && event.key === "Tab" && !event.shiftKey) {
              event.preventDefault();
              const row = picked?.kind === "pin" ? picked : rows[0];
              if (row.kind === "pin") pinPerson(row.person);
              return;
            }
            if (isSendEnter(event.nativeEvent)) {
              event.preventDefault();
              enter(event.shiftKey);
              return;
            }
            if (open && event.key === "Escape") {
              // the list goes; the next Esc lets go of the field (the desk's own Esc)
              event.preventDefault();
              event.stopPropagation();
              setDismissed(value);
              setChosen(-1);
              return;
            }
            if (event.key === "Backspace" && !value && pin) setPin(null);
          }}
          // while the microphone listens the hint beside it speaks; an example here would be squeezed to a letter
          placeholder={recording ? "" : commandHint(fieldWidth, Boolean(pin))}
          aria-label="Поручение"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? LIST_ID : undefined}
          aria-activedescendant={picked ? `${LIST_ID}-${current}` : undefined}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="send"
          data-testid="command-line"
          className="min-w-0 flex-1 bg-transparent text-[14px] leading-5 outline-none placeholder:text-text/45"
          style={{ caretColor: "var(--accent)" }}
        />
        {recording ? (
          <RecordingHint />
        ) : working ? (
          <span className="shrink-0 text-[12px] font-medium leading-4 text-accent" data-testid="command-stage">
            {STAGE_LINE[stage]}
          </span>
        ) : sendable ? (
          <Tooltip label="Отправить поручение" keys={["Enter"]} side="bottom">
            <button
              type="button"
              // the caret stays in the line: a press must not take the focus (and a tablet's keyboard) first
              onMouseDown={(event) => event.preventDefault()}
              // what Enter does: a move picked by its words («удалить Ерлана») opens, anything else is sent
              onClick={() => enter(false)}
              aria-label="Отправить поручение"
              data-testid="command-send"
              // 32 px drawn inside the 36 px line; the strip above and below makes a finger's 40
              className="desk-move desk-focus relative flex h-8 shrink-0 items-center gap-1.5 px-2.5 text-[13px] font-medium leading-4 after:absolute after:inset-x-0 after:-inset-y-1"
            >
              Отправить
              <ArrowUp aria-hidden size={14} />
            </button>
          </Tooltip>
        ) : (
          <span className="hidden shrink-0 items-center gap-1 lg:flex" aria-hidden>
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </span>
        )}
        <MicButton pin={pin} />
      </div>
      {working ? (
        // the bar runs along the sheet's heavy rule: the pen on a pale track, whatever the rule's own ink
        <span aria-hidden className="absolute inset-x-0 -bottom-[10px] h-[2px] overflow-hidden bg-border">
          <span className="desk-progress block h-full w-1/3 bg-accent" />
        </span>
      ) : null}
      {open ? <Palette rows={rows} chosen={current} onHover={setChosen} onAct={act} pins={pins} picked={picked} /> : null}
      {inPanel ? (
        // the result claims the panel anew: a task opened over the travelling phrase does not hide it
        <InPanel panelKey={IN_FLIGHT.has(stage) ? "ingest-flight" : "ingest"} onClose={closePanel} side="right">
          {/* on its way the phrase needs no editor; the result waits a moment for it only if it is not here yet */}
          {IN_FLIGHT.has(stage) || !Editor ? <InFlight /> : <Editor />}
        </InPanel>
      ) : null}
    </div>
  );
}

/** The rows under the line, grouped; the footer says what Enter and Tab do right now. */
function Palette({
  rows,
  chosen,
  onHover,
  onAct,
  pins,
  picked,
}: {
  rows: Row[];
  chosen: number;
  onHover: (index: number) => void;
  onAct: (row: Row, alt: boolean) => void;
  pins: number;
  picked: Row | null;
}) {
  return (
    <div
      className="absolute left-0 top-[calc(100%+6px)] z-30 w-[min(560px,100%)] overflow-hidden rounded-[2px] border border-text bg-surface"
      style={{ boxShadow: "var(--shadow-raised)" }}
      data-testid="command-palette"
    >
      <ul id={LIST_ID} role="listbox" aria-label="Подсказки" className="max-h-[min(60vh,440px)] overflow-y-auto py-1" data-testid="command-people">
        {rows.map((row, index) => {
          const head = index === 0 || rows[index - 1].kind !== row.kind;
          const active = index === chosen;
          return (
            <li key={rowKey(row)} role="presentation">
              {head ? <p className="desk-label px-3 pb-1 pt-2 uppercase">{GROUP[row.kind]}</p> : null}
              <div
                id={`${LIST_ID}-${index}`}
                role="option"
                aria-selected={active}
                data-kind={row.kind}
                // a mouse pick must not blur the field first
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => onAct(row, event.shiftKey)}
                onMouseMove={() => {
                  if (!active) onHover(index);
                }}
                className={`flex h-9 cursor-default items-center gap-2.5 px-3 ${active ? "bg-surface-2" : ""}`}
              >
                <RowBody row={row} />
                <span className="ml-auto flex shrink-0 items-center gap-1 pl-2">
                  {active ? (
                    row.kind === "command" ? (
                      <>
                        <Kbd>Enter</Kbd>
                        <span className="text-[12px] text-muted">сделать</span>
                      </>
                    ) : row.kind === "pin" ? (
                      <>
                        <Kbd>Enter</Kbd>
                        <span className="text-[12px] text-muted">поручить</span>
                      </>
                    ) : (
                      <>
                        <Kbd>Enter</Kbd>
                        <span className="text-[12px] text-muted">открыть</span>
                      </>
                    )
                  ) : row.kind === "pin" && index === 0 ? (
                    <Kbd>Tab</Kbd>
                  ) : row.kind === "section" && row.key ? (
                    <span className="flex items-center gap-1 opacity-70">
                      <Kbd>G</Kbd>
                      <Kbd>{row.key}</Kbd>
                    </span>
                  ) : null}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center gap-3 border-t border-border px-3 py-1.5 text-[12px] leading-4 text-muted">
        <Hint keys={["Enter"]}>{picked ? (picked.kind === "pin" ? "поручить" : picked.kind === "command" ? "сделать" : "открыть") : "отправить поручение"}</Hint>
        {pins > 0 ? <Hint keys={["Tab"]}>поручить первому</Hint> : null}
        {picked?.kind === "pin" ? <Hint keys={["Shift Enter"]}>карточка</Hint> : null}
        <span className="ml-auto">
          <Hint keys={["Esc"]}>скрыть</Hint>
        </span>
      </div>
    </div>
  );
}

function Hint({ keys, children }: { keys: string[]; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1">
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
      <span>{children}</span>
    </span>
  );
}

function RowBody({ row }: { row: Row }) {
  if (row.kind === "command") {
    return (
      <span className={`truncate text-[14px] leading-5 ${row.key.startsWith("remove") ? "text-danger" : "font-medium"}`} data-testid="command-action">
        {row.label}
      </span>
    );
  }
  if (row.kind === "section") {
    return <span className="truncate text-[14px] leading-5">{row.label}</span>;
  }
  if (row.kind === "task") {
    const task = row.task;
    // closed work is found by when it closed; its deadline no longer says anything
    const closed = task.status === "done" || task.status === "revoked";
    // a task handed over is «передана», as in «Задачи» and on the person's card
    const closedWord = task.status === "revoked" && task.passed_to ? "передана" : "закрыта";
    const when = closed && task.closed_at ? `${closedWord} ${formatWhen(task.closed_at)}` : task.deadline ? `до ${formatWhen(task.deadline)}` : null;
    const sub = [row.department, task.assignee?.full_name ? shortName(task.assignee.full_name) : null, when].filter(Boolean).join(" · ");
    return (
      <>
        <StatusGlyph status={task.status} size={16} />
        <span className="min-w-0 truncate text-[14px] leading-5">{task.title}</span>
        {sub ? <span className="shrink-0 truncate text-[12px] leading-4 text-muted">{sub}</span> : null}
      </>
    );
  }
  const person = row.person;
  return (
    <>
      <span className="min-w-0 truncate text-[14px] leading-5">{person.full_name}</span>
      {person.position ? <span className="min-w-0 shrink truncate text-[12px] leading-4 text-muted">{person.position}</span> : null}
    </>
  );
}
