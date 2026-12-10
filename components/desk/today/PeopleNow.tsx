"use client";

import { Users } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";

import { LoadNote } from "@/components/desk/tasks/LoadState";
import { PersonMovesBar, usePersonMoves } from "@/components/desk/team/PersonMoves";
import { InPanel, PanelHeader } from "@/components/desk/ui/DeskPanel";
import { EmptyState } from "@/components/desk/ui/EmptyState";
import type { MenuItem } from "@/components/desk/ui/Menu";
import { MenuButton } from "@/components/desk/ui/Menu";
import { SectionLabel } from "@/components/desk/ui/SectionLabel";
import { StageGlyph } from "@/components/desk/ui/StageGlyph";
import { TONE_VAR, type Tone } from "@/components/desk/ui/tone";
import { When } from "@/components/desk/ui/When";
import { CrewCircle, IdleCircle } from "@/components/pulse/CrewCircle";
import { Button } from "@/components/ui/Button";
import { Bone, SkeletonGroup } from "@/components/ui/Skeleton";
import { humanAqtobe } from "@/lib/ai/time";
import { busyFirst, crewLanes } from "@/lib/desk/crew-lanes";
import { DESK_STATUS_LABEL, loadStateOf, relaySmall, type RelayStage } from "@/lib/desk/tasks";
import type { Look } from "@/lib/idle/look";
import { initialsOf, RING_OUT } from "@/lib/idle/people";
import { shortName } from "@/lib/people/names";
import type { Department, OrgPerson } from "@/lib/people/org";
import { useDepartments } from "@/lib/people/org-queries";
import { AVAILABILITY_LABEL, ROLE_LABEL, usePeople, type Person } from "@/lib/people/queries";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { deadlineLabel, isOverdue } from "@/lib/tasks/status-text";
import { DEEP_REST_MS, useDeepRest } from "@/lib/useDeepRest";

import { Head, toneOf } from "./day/kit";
import { hintFacts, PersonHint } from "./day/PersonHint";
import { PeopleLanes } from "./PeopleLanes";

/** A person of «Люди»: what they are at now, in the words of «Команда сейчас» (`personNow`). */
export type PersonRow = {
  id: string;
  name: string;
  ring: Tone | null;
  line: string;
  /** the open tasks on them, the director's own */
  active: number;
  report: string | null;
  /** the channel does not reach them — said in words, never a bare mark */
  push: string | null;
  away: boolean;
  /** away: until when, in words — «до 15:00», «до 14 декабря» (the hint says it); none — not known or not away */
  until?: string | null;
  /** the phone's circle of this person (D-118): the colour, the ring and the badge of their work */
  look: Look;
};

/** The circle of a person (D-168): larger than the phone's — a photo is to go in it. */
const CIRCLE = 52;
/** The ring of the chosen one stands this far out of the circle: clear of a lit circle's stage ring. */
const CHOSEN_OUT = RING_OUT + 8;
/** The square the circle stands in: its rings and the chosen one's never reach the name under it. */
const STAGE = CIRCLE + CHOSEN_OUT * 2 + 2;
/** Tiles per row follow the column: never narrower than this. */
const TILES = "grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-x-1 gap-y-2";

/** The count of the late ones is the one colour of the line (D-158). */
function Line({ row }: { row: PersonRow }) {
  const cut = row.line.indexOf(" · ");
  if (row.ring !== "danger" || cut < 0) return <>{row.line}</>;
  return (
    <>
      <span className="text-danger">{row.line.slice(0, cut)}</span>
      {row.line.slice(cut)}
    </>
  );
}

/** The loading frame of «Люди»: a row of round places with the names' room under them. */
export function PeopleBone({ count = 8 }: { count?: number }) {
  return (
    <div className={`desk-crew-bones ${TILES}`}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex flex-col items-center gap-1 pb-1">
          <div className="flex items-center justify-center" style={{ width: STAGE, height: STAGE }}>
            <Bone round w={CIRCLE} h={CIRCLE} />
          </div>
          <Bone h={12} w={52} />
        </div>
      ))}
    </div>
  );
}

type PeopleNowProps = {
  rows: readonly PersonRow[];
  loading: boolean;
  /** whose card is open in the window (`?p=`): their circle is marked */
  chosenId: string | null;
  /** a click on a circle: the screen opens that person's card as a window (`PersonWindow`) */
  onOpen: (id: string) => void;
  onMenu: (id: string, event: MouseEvent) => void;
  /** the people or their load did not load, or are an old copy */
  note: ReactNode;
  failed: boolean;
};

const NO_PEOPLE: Person[] = [];

/**
 * «Люди» of «Сегодня» as the screen puts it (D-239): the block reads the company's departments and
 * the people's cards itself — the same live reads as the screen's own (`useDepartments` is the
 * director's alarm rule's too, `usePeople` the rows'), no new request. While the departments are on
 * their way the block keeps its frame; when they fail, the people stand flat with a note.
 */
export function PeopleNow(props: PeopleNowProps) {
  const people = usePeople();
  const departments = useDepartments();
  const state = loadStateOf(departments);
  const note =
    state.kind === "failed" ? (
      <>
        {props.note}
        <LoadNote state={state} failed="Отделы не загрузились — люди показаны без них" onRetry={() => void departments.refetch()} />
      </>
    ) : (
      props.note
    );
  return (
    <PeopleNowView
      {...props}
      loading={props.loading || state.kind === "loading"}
      note={note}
      people={people.data ?? NO_PEOPLE}
      departments={departments.data ?? null}
    />
  );
}

/** The busy ones first in the block (D-168): lit by work, or holding any. */
const isBusy = (row: PersonRow) => row.look.busy || row.active > 0;
const crewOrder = busyFirst(isBusy);

/**
 * The red of a lane's head line (D-239): the person's line is red only for the viewer's own late
 * tasks (`personNow` over `alarmLoad`, D-234) and then starts with their count — the very number the
 * circle's line paints red (`Line`). Nothing else is counted, so the head line never says more than
 * the circles under it.
 */
const lateOf = (row: PersonRow) => (row.ring === "danger" ? Number.parseInt(row.line, 10) || 0 : 0);

/**
 * «Люди» on the desk's home (D-164, circles since D-168) — the phone's circles of people as tiles:
 * those with work first, lit in the colour of the stage with the ring that says whether the work is
 * moving (the phone's `CrewCircle`), then the free ones, grey (`IdleCircle`); by name inside each,
 * so a place stands still while the tasks move. A company with departments sees them as lanes in the
 * order of «Структура», each head first and the people of no department last (D-239, `PeopleLanes`);
 * one without stays the two groups. A click opens the person's card as a window in the middle of the
 * page (D-252, `PersonWindow`): it comes out of the circle and goes back into it, and while it stands
 * the circle wears a still ring. The right button — the same moves at the cursor.
 */
export function PeopleNowView({
  rows,
  loading,
  chosenId,
  onOpen,
  onMenu,
  note,
  failed,
  people,
  departments,
  meId = null,
  empty = null,
}: PeopleNowProps & {
  /** the cards behind the rows: who sits in which department; the director and the wall are no rows */
  people: readonly OrgPerson[];
  /** the company's departments; null or none — the flat block */
  departments: readonly Department[] | null;
  /** who looks: a head's own department says «вы» in its head's place (D-245) */
  meId?: string | null;
  /** the block with nobody in it, in the viewer's words (a head's branch); null — the director's */
  empty?: ReactNode;
}) {
  const lanes = useMemo(() => crewLanes(rows, people, departments, { order: crewOrder, lateOf }), [rows, people, departments]);
  const busy = rows.filter(isBusy).sort((a, b) => a.name.localeCompare(b.name, "ru"));
  const free = rows.filter((row) => !isBusy(row)).sort((a, b) => a.name.localeCompare(b.name, "ru"));
  // a board left open stops its rings (lib/useDeepRest.ts), as the phone's does
  const asleep = useDeepRest(DEEP_REST_MS, "hand");

  const tiles = (list: readonly PersonRow[], testId?: string) => (
    <div className={TILES} data-testid={testId}>
      {list.map((row, place) => (
        <PersonTile key={row.id} row={row} place={place} chosen={chosenId === row.id} onOpen={onOpen} onMenu={onMenu} />
      ))}
    </div>
  );

  return (
    <section className="desk-crew @container flex flex-col gap-1" style={toneOf("muted")} data-testid="today-team" data-asleep={asleep ? "" : undefined}>
      <Head icon={Users} sign="team" title="Люди" href="/desk/team" count={rows.length} />
      {note}
      {failed ? null : loading ? (
        <SkeletonGroup>
          <PeopleBone />
        </SkeletonGroup>
      ) : rows.length === 0 ? (
        (empty ?? <EmptyState title="В команде пока никого" hint="Сотрудники появятся здесь со своими делами — добавить можно в «Команде» (N)" />)
      ) : lanes ? (
        <PeopleLanes lanes={lanes} tiles={tiles} meId={meId} />
      ) : (
        <>
          {busy.length > 0 ? (
            <div className="flex flex-col gap-1 pt-1">
              <p className="text-[12px] font-medium leading-4 text-muted">С задачами · {busy.length}</p>
              {tiles(busy, "today-team-list")}
            </div>
          ) : null}
          {free.length > 0 ? (
            <div className="flex flex-col gap-1 pt-1" data-testid="today-free">
              <p className="text-[12px] font-medium leading-4 text-muted">Без задач · {free.length}</p>
              {tiles(free)}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

/** The hand rests on a circle this long before its hint comes; the keyboard's focus brings it at once. */
const HINT_REST_MS = 140;

/**
 * One person as a tile: the circle and the short name under it. The phone's own circles — lit with
 * the stage ring when there is work and moving as on the phone, grey when there is none and standing
 * until the hand is on it (D-253, app/desk/today-people.css). The circle is
 * the place the person's window comes out of and goes back into (`data-pop-origin`, lib/desk/pop.ts);
 * while the window stands, the circle wears a still ring of the pen's colour and its name turns the
 * same. The hand resting on it, or the keyboard's focus, brings the
 * person's hint (`PersonHint`); leaving, Esc or a click takes it away.
 */
function PersonTile({
  row,
  place,
  chosen,
  onOpen,
  onMenu,
}: {
  row: PersonRow;
  /** the tile's place in its row: its turn in the first showing's wave */
  place: number;
  chosen: boolean;
  onOpen: (id: string) => void;
  onMenu: (id: string, event: MouseEvent) => void;
}) {
  const lit = row.look.busy;
  const name = shortName(row.name);
  const initials = initialsOf(row.name);
  // the hint's words for a screen reader: the drawn hint is for the eye only
  const words = [row.name, ...hintFacts(row).map((fact) => `${fact.text}${fact.rest ?? ""}`)].join(" · ");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // the tile the hint stands over while it shows
  const [hintAt, setHintAt] = useState<HTMLElement | null>(null);
  const rest = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const hide = () => {
    rest();
    setHintAt(null);
  };
  useEffect(() => rest, []);
  // the page scrolls under a still hand: the hint does not hang where the circle was
  useEffect(() => {
    if (!hintAt) return;
    const away = () => setHintAt(null);
    // a frame later: the scroll that brings a focused tile into view is the hint's own, not a reason to go
    const frame = requestAnimationFrame(() => window.addEventListener("scroll", away, true));
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", away, true);
    };
  }, [hintAt]);
  return (
    <button
      type="button"
      onClick={() => {
        // Enter and Space open the person too: the hint does not stay under the window that opens
        hide();
        onOpen(row.id);
      }}
      onContextMenu={(event) => {
        hide();
        onMenu(row.id, event);
      }}
      onMouseEnter={(event) => {
        const at = event.currentTarget;
        rest();
        timer.current = setTimeout(() => setHintAt(at), HINT_REST_MS);
      }}
      onMouseLeave={hide}
      onMouseDown={hide}
      onFocus={(event) => {
        // only a keyboard's focus: a click focuses too, and the hint would come back under the hand
        if (event.currentTarget.matches(":focus-visible")) setHintAt(event.currentTarget);
      }}
      onBlur={hide}
      onKeyDown={(event) => {
        // Esc takes the hint away first; an open window waits for the next one
        if (event.key === "Escape" && hintAt) {
          event.preventDefault();
          hide();
        }
      }}
      aria-haspopup="dialog"
      aria-expanded={chosen}
      aria-label={words}
      data-testid={lit || row.active > 0 ? "today-person" : "today-free-person"}
      data-person={row.id}
      data-chosen={chosen ? "" : undefined}
      className="desk-crew-tile crew-hit flex min-w-0 flex-col items-center gap-1 pb-1"
      style={{ "--i": Math.min(place, 20) } as CSSProperties}
    >
      <span className="relative flex items-center justify-center" style={{ width: STAGE, height: STAGE }}>
        <span className="crew-press block" style={{ opacity: row.away && !chosen ? 0.45 : 1 }} data-idle={lit ? undefined : ""} data-pop-origin={`person:${row.id}`}>
          {lit ? <CrewCircle id={row.id} initials={initials} size={CIRCLE} look={row.look} /> : <IdleCircle id={row.id} initials={initials} size={CIRCLE} />}
        </span>
        {chosen ? <ChosenRing /> : null}
      </span>
      <span className={`block max-w-full truncate px-1 text-[13px] leading-4 ${chosen ? "font-semibold text-accent" : "text-text"}`}>{name}</span>
      {row.away ? <span className="block max-w-full truncate px-1 text-[11px] leading-[14px] text-muted">{row.line}</span> : null}
      {hintAt ? <PersonHint anchor={hintAt} row={row} /> : null}
    </button>
  );
}

/**
 * The ring of the one whose window is open, out past a lit circle's own stage ring: still — it marks
 * the place the window goes back into, under the veil, and has nothing to call for.
 */
function ChosenRing() {
  const size = CIRCLE + CHOSEN_OUT * 2;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute rounded-full border-2 border-accent"
      style={{ width: size, height: size, left: "50%", top: "50%", marginLeft: -size / 2, marginTop: -size / 2 }}
    />
  );
}

/**
 * A person's card on «Сегодня» as a window in the middle of the page (D-164, D-252): the screen stays
 * behind it under the veil. `panelKey` `person:<id>` — the window comes out of that person's circle
 * and goes back into it; ×, Esc and a click beside it call `onClose`. A task opened from the card
 * opens over it and, closed, gives the card back (the panel's stack, components/desk/ui/DeskPanel.tsx):
 * the screen renders this before its task's `InPanel`. `children` — the card (`PersonHome`); null
 * while the people are still on their way (an address with `?p=` opened cold), the card's frame
 * stands in for it.
 */
export function PersonWindow({ id, onClose, children }: { id: string; onClose: () => void; children: ReactNode }) {
  return (
    <InPanel panelKey={`person:${id}`} onClose={onClose} size="card">
      <div data-testid="today-person-card">{children ?? <PersonHomeBone />}</div>
    </InPanel>
  );
}

/** The card's frame while the people land: the name, the line under it, the moves, a few rows. */
function PersonHomeBone() {
  return (
    <SkeletonGroup className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 pb-3 pr-10">
        <Bone h={24} w="48%" />
        <Bone h={14} w="32%" />
        <div className="mt-2 flex gap-2">
          <Bone h={32} w={112} />
          <Bone h={32} w={96} />
          <Bone h={32} w={96} />
        </div>
      </div>
      {[72, 58, 64].map((wide) => (
        <div key={wide} className="flex h-[46px] items-center gap-2.5">
          <Bone round h={16} w={16} />
          <Bone h={14} w={`${wide}%`} />
        </div>
      ))}
    </SkeletonGroup>
  );
}

/**
 * The person's card (D-164) — the phone's `CrewCard`, drawn in its window (`PersonWindow`): who,
 * where they are, what they are at, their open tasks from the viewer with the stage and the
 * deadline; a task opens over the card, its «⋯» and right button hold every move (срок, напомнить,
 * передать, отозвать). The head of the card stays at the top while the tasks scroll; the person's
 * moves under the name are every desk card's (`PersonMovesBar`): «Дать задачу» puts the person into
 * the order line (T), «Изменить», «Карточка», «⋯». The window's × closes it.
 */
export function PersonHome({
  person,
  row,
  tasks,
  theirs = [],
  now,
  onGive,
  onOpenTask,
  menuOf,
  onMenu,
  branch,
  relayOf,
}: {
  person: Person;
  /** an order the person took and passed down (D-269): «делегирована · Ерлан · в работе» for its stage */
  relayOf?: (task: TaskWithPeople) => RelayStage | null;
  /**
   * A head's people (D-245): his moves on them are his own (D-229) — «Изменить» his people's cards,
   * «Отчёты человека» — and «Дать задачу» opens his «Новая задача» (`onGive`), not the order line
   */
  branch?: ReadonlySet<string>;
  /** what the tile says about them; none while the team's load is unknown */
  row: PersonRow | null;
  tasks: readonly TaskWithPeople[];
  /**
   * The person's open tasks from their department (D-222): under the director's own, a quiet group
   * per issuer — the circles show all the work, the director's lists stay his own (CONTRACT §4).
   */
  theirs?: readonly TaskWithPeople[];
  now: Date;
  onGive: (() => void) | null;
  onOpenTask: (id: string) => void;
  menuOf: (task: TaskWithPeople) => MenuItem[];
  onMenu: (task: TaskWithPeople, event: MouseEvent) => void;
}) {
  const moves = usePersonMoves("today", branch);
  const away = person.availability !== "active";
  const extra = row ? [row.report, row.push ? `${row.push} — задачи увидит, только открыв Pulse` : null].filter(Boolean).join(" · ") : "";
  // a group per issuer, the most first: «Выдал: Марат»
  const issued = new Map<string, { name: string; tasks: TaskWithPeople[] }>();
  for (const task of theirs) {
    const pile = issued.get(task.author_id) ?? { name: task.author?.full_name ?? "", tasks: [] };
    pile.tasks.push(task);
    issued.set(task.author_id, pile);
  }
  const issuers = [...issued.entries()].sort((a, b) => b[1].tasks.length - a[1].tasks.length || a[1].name.localeCompare(b[1].name, "ru"));
  const taskList = (list: readonly TaskWithPeople[], quiet: boolean, testId: string) => (
    <ul className="desk-list" data-testid={testId}>
      {list.map((task) => {
        const late = isOverdue(task, now);
        const due = deadlineLabel(task, now);
        const relay = relayOf?.(task) ?? null;
        return (
          <li key={task.id}>
            <div
              role="button"
              tabIndex={0}
              onClick={(event) => {
                if ((event.target as Element).closest("button, a")) return;
                onOpenTask(task.id);
              }}
              onKeyDown={(event) => {
                if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  onOpenTask(task.id);
                }
              }}
              onContextMenu={(event) => onMenu(task, event)}
              className="desk-row grid min-h-[46px] cursor-pointer grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-x-2.5 py-1"
              data-testid="today-person-task"
            >
              <StageGlyph status={relay?.ring ?? task.status} overdue={late} tone={relay?.tone ?? null} size={16} />
              <span className="min-w-0">
                <span className={`block truncate text-[14px] leading-5 ${quiet ? "text-text/75" : ""}`} title={task.title}>
                  {task.title}
                </span>
                <span className="block truncate text-[12px] leading-4 text-muted" title={relay?.text}>
                  {relay ? (
                    <span style={{ color: TONE_VAR[relay.tone] }} data-relay={relay.reader} data-testid="today-person-relay">
                      {relaySmall(relay)}
                    </span>
                  ) : (
                    DESK_STATUS_LABEL[task.status].toLowerCase()
                  )}
                  {" · "}
                  <When overdue={late}>{due.text}</When>
                  {` · дана ${humanAqtobe(new Date(task.created_at), now)}`}
                </span>
              </span>
              <MenuButton
                items={menuOf(task)}
                label="Все действия"
                className="flex h-8 w-8 items-center justify-center rounded-[2px] text-[16px] leading-none text-muted hover:bg-surface-2 hover:text-text"
              >
                ⋯
              </MenuButton>
            </div>
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="flex flex-col gap-3" data-testid="today-person-panel">
      {/* the name over the moves: the window is a column of words, the moves never squeeze the name */}
      <PanelHeader>
        <p className="desk-figure truncate text-[20px] leading-7" title={person.full_name}>
          {person.full_name}
        </p>
        <p className="truncate text-[13px] leading-[18px] text-muted">
          {[person.position || ROLE_LABEL[person.role], away ? AVAILABILITY_LABEL[person.availability].toLowerCase() : null].filter(Boolean).join(" · ")}
        </p>
        {row && (!away || extra) ? (
          <p className="text-[13px] leading-[18px] text-muted" data-testid="today-person-now">
            {away ? null : <Line row={row} />}
            {extra ? `${away ? "" : " · "}${extra}` : null}
          </p>
        ) : null}
        {/* the same moves in the same order as every desk card (D-194); T gives from the screen's own keys */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {/* a head gives with his «Новая задача» (D-229, D-245): the card's moves have no order line for him */}
          {branch && onGive ? (
            <Button size="sm" onClick={onGive} title="Новая задача этому человеку · T" data-testid="today-person-give">
              Дать задачу
            </Button>
          ) : null}
          <PersonMovesBar person={person} moves={moves} handlers={onGive ? { give: onGive } : undefined} testId="today-person" />
        </div>
      </PanelHeader>
      <section className="flex flex-col gap-1">
        <SectionLabel count={tasks.length}>Задачи от вас</SectionLabel>
        {tasks.length === 0 ? (
          <p className="py-[7px] text-[13px] leading-5 text-muted">{onGive ? "Открытых задач нет — «Дать задачу» или T" : "Открытых задач нет"}</p>
        ) : (
          taskList(tasks, false, "today-person-tasks")
        )}
      </section>
      {issuers.map(([authorId, pile]) => (
        <section key={authorId} className="flex flex-col gap-1" data-testid="today-person-theirs">
          <SectionLabel count={pile.tasks.length}>
            <span className="font-normal text-muted">Выдал: {shortName(pile.name) || "руководитель"}</span>
          </SectionLabel>
          {taskList(pile.tasks, true, "today-person-theirs-list")}
        </section>
      ))}
      {moves.node}
    </div>
  );
}
