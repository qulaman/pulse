"use client";

import Link from "next/link";
import { Fragment, memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { ActionButton, Fold, HomeIcon, LineRow, SectionHead, usePick } from "@/components/home/kit";
import kit from "@/components/home/kit/kit.module.css";
import { CrewCircle, IdleCircle } from "@/components/pulse/CrewCircle";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { Sheet } from "@/components/ui/Sheet";
import { humanAqtobe } from "@/lib/ai/time";
import { laneFacts } from "@/lib/desk/crew-lanes";
import { HINT_PIECES, loadFacts, peopleHint } from "@/lib/home/team/folds";
import { RING_OUT } from "@/lib/idle/people";
import { ABSENCE_WORD, briefName, byNeed, isBusy, isOff, type PeopleLane, type TeamLoad, type TeamPerson } from "@/lib/home/team/people";
import { reachNote, reachWords, type ReachFigure } from "@/lib/home/team/signals";
import { initialsOf, shortName } from "@/lib/people/names";
import type { BoardTask } from "@/lib/pulse/board";
import { fromName } from "@/lib/tasks/issued";
import { IN_PLAY } from "@/lib/tasks/lifecycle";
import { statusWord } from "@/lib/tasks/overview";
import { isOverdue } from "@/lib/tasks/status-text";
import { TONE_VAR, toneOf } from "@/lib/tasks/tone";

import styles from "./head.module.css";

/** The circle of a person: the phone's own (D-118), a little larger than on the director's field. */
const CIRCLE = 52;
/** Up to this many people a lane stands whole, four in a row; more — a strip of two rows under the finger. */
const WHOLE = 8;
/** The badge on a circle's ring, at one o'clock — the size and the place of the circle's own (`CrewCircle`). */
const BADGE = 16;
const BADGE_AT = (CIRCLE / 2 + RING_OUT - 1) * 0.707;

/**
 * The people of the department (D-264). Folded — one row: how many they are and, in one line, how
 * loaded («заняты 6 из 7 · без дел: Тимур»; somebody pushes do not reach is said there in amber). The
 * row stands open by itself on a day when nothing waits for the head's tap (`openByDefault`) and
 * remembers his own hand (`Fold`, the homes' one memory). Opened — the circles with the ring of
 * their work, the circles of «Люди» of the computer's «Сегодня» (D-253): lit in the colour of the
 * stage with a ring that turns while the work is in hand (one turn in a little over three seconds),
 * grey and shivering with none; under each the name and one fact — «2 просрочки» red, «на проверке»
 * amber, «3 в работе». The line over them says how many are busy, who is free to take the next task
 * and who carries a lot. A big branch does not become a sheet: the head's own department is a strip
 * under the finger, its groups are folded rows that open one at a time (the open one is remembered
 * too). A tap opens the person: their tasks and «Новая задача» to them. Folded, nothing of the
 * circles is mounted; open and off the screen, the rings and shivers stand still (`data-asleep`).
 */
export const TeamPeople = memo(function TeamPeople({
  people,
  lanes,
  load,
  reach,
  tasks,
  quiet,
  now,
  onGive,
  moreHref,
  openByDefault,
  i = 0,
}: {
  people: readonly TeamPerson[];
  /** the branch as lanes (`peopleLanes`); null — one flat block */
  lanes: readonly PeopleLane[] | null;
  load: TeamLoad;
  /** whether pushes reach the people (S2 of D-245); null — the read is not there */
  reach: ReachFigure | null;
  /** every row of «Отдел»: a person's sheet lists theirs */
  tasks: readonly BoardTask[];
  /** what the head sees and does not run: said by who gave it */
  quiet: ReadonlySet<string>;
  now: Date;
  /** «Новая задача» to this person */
  onGive: (personId: string) => void;
  /** «Отдел» */
  moreHref: string;
  /** nothing waits for his tap: the people stand open until he folds them himself */
  openByDefault: boolean;
  /** the place of the circles in the screen's entrance cascade */
  i?: number;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  // the last person opened stays in the sheet while it slides away
  const [heldId, setHeldId] = useState<string | null>(null);
  // one identity for good: the tiles are memoised by what they show
  const [open] = useState(() => (id: string) => {
    setHeldId(id);
    setOpenId(id);
  });
  const shown = people.find((person) => person.id === (openId ?? heldId)) ?? null;

  if (people.length === 0) {
    return (
      <section className="flex flex-col gap-2" data-testid="head-people">
        <SectionHead title="Люди отдела" />
        <p className="rounded-[24px] bg-surface px-4 py-6 text-center text-[15px] leading-5 text-muted" data-testid="head-people-empty">
          В отделе пока никого. Людей добавляет директор — в «Структуре»
        </p>
      </section>
    );
  }

  // the row's one line: the load in the words of the line over the circles, as much as fits whole;
  // with nobody free to name, whom pushes do not reach — in amber
  const pieces = peopleHint(load);
  const said: ReactNode[] = pieces.slice(0, HINT_PIECES);
  if (reach && !reach.ok && load.free.length === 0) said.splice(Math.min(1, said.length), said.length, <span className="text-warn">{reachWords(reach)}</span>);

  return (
    <>
      <Fold
        id="head:people"
        defaultOpen={openByDefault}
        i={i}
        icon="people"
        title="Люди отдела"
        count={people.length}
        hint={said.map((part, index) => (
          <Fragment key={index}>
            {index > 0 ? " · " : ""}
            {part}
          </Fragment>
        ))}
        testId="head-people-fold"
      >
        <PeopleBody people={people} lanes={lanes} load={load} reach={reach} onOpen={open} moreHref={moreHref} />
      </Fold>

      <Sheet open={openId !== null} onClose={() => setOpenId(null)} title={shown ? shown.name : "Сотрудник"}>
        {shown ? (
          <PersonSheet
            person={shown}
            tasks={tasks.filter((task) => task.assignee_id === shown.id && IN_PLAY.includes(task.status))}
            quiet={quiet}
            now={now}
            onGive={() => {
              setOpenId(null);
              onGive(shown.id);
            }}
            moreHref={moreHref}
          />
        ) : null}
      </Sheet>
    </>
  );
});

/** How many names the line of the pushes holds before «и ещё N». */
const REACH_NAMES = 3;

/** The circles under the row of «Люди отдела»: the load in a line, the head's own department, its groups, the pushes, the way to «Отдел». */
function PeopleBody({
  people,
  lanes,
  load,
  reach,
  onOpen,
  moreHref,
}: {
  people: readonly TeamPerson[];
  lanes: readonly PeopleLane[] | null;
  load: TeamLoad;
  reach: ReachFigure | null;
  onOpen: (id: string) => void;
  moreHref: string;
}) {
  // the group opened by hand, kept for the day: back from a task's screen it is open in the first frame
  const [unfolded, setUnfolded] = usePick("head:people-group", null);
  // scrolled away, nothing here turns: the loops are paused until the block is near the screen again
  const root = useRef<HTMLElement>(null);
  const [asleep, setAsleep] = useState(false);
  useEffect(() => {
    const node = root.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver(([entry]) => setAsleep(!entry.isIntersecting), { rootMargin: "120px 0px" });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  const tile = (person: TeamPerson, place: number) => <PersonTile key={person.id} person={person} place={place} onOpen={onOpen} />;
  const block = (rows: readonly TeamPerson[], testId?: string) =>
    rows.length > WHOLE ? (
      <div className={styles.strip} data-rows="2" data-testid={testId}>
        {rows.map(tile)}
      </div>
    ) : (
      <div className={styles.wrap} data-testid={testId}>
        {rows.map(tile)}
      </div>
    );
  const own = lanes?.[0] ?? null;
  const groups = lanes ? lanes.slice(1) : [];
  const missing = reach && !reach.ok ? reach.missing.slice(0, REACH_NAMES).map((one) => shortName(one.name)) : [];
  const more = reach && !reach.ok ? reach.missing.length - missing.length : 0;

  return (
    <section ref={root} className="flex flex-col gap-2" data-testid="head-people" data-asleep={asleep ? "" : undefined}>
      <LoadLine load={load} />
      {lanes && own ? (
        <>
          {block(own.rows, "head-people-own")}
          {groups.map((lane) => {
            const facts = laneFacts(lane);
            const isOpen = unfolded === lane.key;
            return (
              <div key={lane.key} className="rounded-[22px] bg-surface" data-testid="head-people-group" data-open={isOpen ? "" : undefined}>
                <button type="button" onClick={() => setUnfolded(isOpen ? null : lane.key)} aria-expanded={isOpen} className="relative flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left">
                  <span className="flex -space-x-1" aria-hidden>
                    {lane.rows.slice(0, 3).map((person) => (
                      <Dot key={person.id} person={person} />
                    ))}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[15px] font-semibold leading-5 text-text">{lane.name}</span>
                    <span className="nums line-clamp-2 text-[13px] leading-[18px] text-muted">
                      {facts.late ? <span className="text-danger">{facts.late} · </span> : null}
                      {[facts.people, lane.head ? `ведёт ${shortName(lane.head.full_name)}` : "без руководителя"].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span aria-hidden className={`${kit.chevDown} shrink-0 text-muted`} data-open={isOpen ? "" : undefined}>
                    <HomeIcon name="arrow" size={18} />
                  </span>
                  <HapticSwitch />
                </button>
                {isOpen ? <div className="px-4 pb-2">{block(lane.rows)}</div> : null}
              </div>
            );
          })}
        </>
      ) : (
        block(byNeed(people), "head-people-own")
      )}

      {/* the pushes: somebody they do not reach is said by name (S2 of D-245); «доходят всем» is a line */}
      {reach && !reach.ok ? (
        <LineRow testId="head-reach" wrap icon="bellOff" tone="warn" title={`${reachWords(reach)}: ${missing.join(", ")}${more > 0 ? ` и ещё\u00A0${more}` : ""}`} sub={reachNote(reach)} />
      ) : reach ? (
        <p className="flex min-h-[32px] items-center gap-2 px-1 text-[13px] leading-[18px] text-muted" data-testid="head-reach" data-ok="">
          <span className="flex text-ok">
            <HomeIcon name="checks" size={18} />
          </span>
          Уведомления доходят всем
        </p>
      ) : null}

      <Link href={moreHref} prefetch={false} className={`${kit.press} relative flex min-h-[44px] items-center justify-center gap-1.5 text-[14px] font-semibold leading-5 text-muted`} data-testid="head-department">
        Открыть «Отдел»
        <HomeIcon name="arrow" size={16} />
        <HapticSwitch />
      </Link>
    </section>
  );
}

/**
 * «заняты: 6 из 8 · без дел: Тимур» — how loaded the people are, in two facts and no more (`loadFacts`,
 * the folded row's own): the circles under the line show the rest — who is lit, who is grey, who is
 * away. The base is everybody of the department, the number of the row and of the line over the
 * verdict. A number stays on the line of its words: the spaces inside «6 из 8» and «Айгуль · 6» and
 * after a label's colon before a number do not break.
 */
function LoadLine({ load }: { load: TeamLoad }) {
  const parts = loadFacts(load).slice(0, HINT_PIECES);
  if (parts.length === 0) return null;
  return (
    <p className="nums px-1 text-[13px] leading-[18px] text-muted" data-testid="head-people-load">
      {parts.map((part, index) => {
        const text = part.key === "busy" ? part.full.replaceAll(" ", "\u00A0") : part.full.replaceAll(" · ", "\u00A0·\u00A0").replace(/ещё (\d)/, "ещё\u00A0$1");
        return (
          <span key={part.key} data-fact={part.key}>
            {index > 0 ? " · " : ""}
            {part.label}:{/^\d/.test(text) ? "\u00A0" : " "}
            <span className="font-semibold text-text">{text}</span>
          </span>
        );
      })}
    </p>
  );
}

/** A person's small mark on a folded group: the colour of what they are at. */
function Dot({ person }: { person: TeamPerson }) {
  const busy = isBusy(person);
  return (
    <span
      className="flex h-7 w-7 items-center justify-center rounded-full font-display text-[10px] font-bold leading-none"
      style={{
        background: busy ? `color-mix(in srgb, ${person.look.tone} 22%, var(--surface-2))` : "var(--surface-2)",
        color: busy ? person.look.tone : "var(--text-muted)",
        boxShadow: "0 0 0 2px var(--surface)",
      }}
    >
      {initialsOf(person.name)}
    </span>
  );
}

/**
 * A person's tile is redrawn only when what it shows has changed: the people are folded anew from the
 * tasks on every change of any task, and a move on one card must not redraw the circles of everybody.
 */
const samePerson = (was: { person: TeamPerson; place: number; onOpen: (id: string) => void }, now: { person: TeamPerson; place: number; onOpen: (id: string) => void }) =>
  was.place === now.place && was.onOpen === now.onOpen && (was.person === now.person || JSON.stringify(was.person) === JSON.stringify(now.person));

const PersonTile = memo(function PersonTile({ person, place, onOpen }: { person: TeamPerson; place: number; onOpen: (id: string) => void }) {
  const lit = person.look.busy;
  const initials = initialsOf(person.name);
  const away = person.absence !== null;
  // the fact as the line says it: «срок завтра 15:10» keeps its word — a bare time under a name says nothing
  const word = person.absence && !lit ? ABSENCE_WORD[person.absence] : person.word;
  // an order passed down further: the word is its stage, in the stage's colour (D-269)
  const colour = person.relay && lit ? "var(--relay)" : person.ring === "danger" ? "var(--danger)" : person.ring === "warn" ? "var(--warn)" : "var(--text-muted)";
  // a deadline asked for wears a clock; the circle's own «?» stays the question's
  const look = person.asksTime ? { ...person.look, badge: null } : person.look;
  return (
    <button
      type="button"
      onClick={() => onOpen(person.id)}
      aria-haspopup="dialog"
      aria-label={`${person.name} · ${person.line}${person.noPush ? " · уведомления не доходят" : ""}`}
      className={`${styles.person} ${styles.personIn}`}
      style={{ "--p": Math.min(place, 12) } as CSSProperties}
      data-testid="head-person"
      data-person={person.id}
      data-busy={lit ? "" : undefined}
    >
      <span className="relative flex items-center justify-center" style={{ width: CIRCLE + 14, height: CIRCLE + 14, opacity: away ? 0.5 : 1 }}>
        {lit ? <CrewCircle id={person.id} initials={initials} size={CIRCLE} look={look} /> : <IdleCircle id={person.id} initials={initials} size={CIRCLE} />}
        {lit && person.asksTime ? (
          <span
            aria-hidden
            className="absolute flex items-center justify-center rounded-full"
            style={{ width: BADGE, height: BADGE, left: 7 + CIRCLE / 2 + BADGE_AT - BADGE / 2, top: 7 + CIRCLE / 2 - BADGE_AT - BADGE / 2, background: "var(--state-attention)", color: "var(--bg)", boxShadow: "0 0 0 2px var(--bg)" }}
            data-testid="head-person-asks-time"
          >
            <HomeIcon name="clock" size={11} weight={2.6} />
          </span>
        ) : null}
      </span>
      {person.noPush ? (
        <span className={styles.mute} aria-hidden>
          <HomeIcon name="bellOff" size={12} weight={2.2} />
        </span>
      ) : null}
      {/* one line of the name, so the facts of a row stand on one line too */}
      <span className="mt-0.5 block max-w-full truncate px-0.5 text-center text-[13px] font-medium leading-[18px] text-text" data-testid="head-person-name">
        {briefName(person.name)}
      </span>
      <span className="nums line-clamp-2 max-w-full px-0.5 text-center text-[13px] leading-4" style={{ color: colour }} data-testid="head-person-word">
        {word}
      </span>
      <HapticSwitch />
    </button>
  );
}, samePerson);

/** A person opened from their circle: what they are at, their tasks, «Новая задача» to them. */
function PersonSheet({
  person,
  tasks,
  quiet,
  now,
  onGive,
  moreHref,
}: {
  person: TeamPerson;
  tasks: readonly BoardTask[];
  quiet: ReadonlySet<string>;
  now: Date;
  onGive: () => void;
  moreHref: string;
}) {
  const away = isOff(person);
  const colour = person.ring === "danger" ? "var(--danger)" : person.ring === "warn" ? "var(--warn)" : "var(--text-muted)";
  return (
    <div className="flex flex-col gap-3 pb-2" data-testid="head-person-sheet">
      <p className="nums text-[15px] leading-5" style={{ color: colour }}>
        {person.line}
        {person.noPush ? <span className="mt-1 block text-[13px] leading-[18px] text-warn">уведомления не доходят — о задаче узнает, только открыв приложение</span> : null}
      </p>
      {tasks.length > 0 ? (
        <div className="flex flex-col gap-2">
          {tasks.slice(0, 6).map((task) => {
            const late = isOverdue(task, now);
            const tone = toneOf(task.status, late);
            return (
              <LineRow
                key={task.id}
                plate
                wrap
                linkTestId="head-person-task"
                // the colour of the task's state as a rule on the row's left
                lead={<span aria-hidden className="h-9 w-1 shrink-0 rounded-full" style={{ background: TONE_VAR[tone] }} />}
                title={task.title}
                sub={
                  <>
                    <span style={{ color: late ? "var(--danger)" : undefined }}>{statusWord(task, "director", now)}</span>
                    {task.deadline ? ` · срок ${humanAqtobe(new Date(task.deadline), now)}` : ""}
                    {quiet.has(task.id) && task.author?.full_name ? ` · ${fromName(task.author.full_name)}` : ""}
                  </>
                }
                href={`/tasks/${task.id}`}
              />
            );
          })}
          {tasks.length > 6 ? (
            <Link href={moreHref} prefetch={false} className="relative flex min-h-[44px] items-center justify-center text-[14px] font-semibold leading-5 text-muted">
              Ещё {tasks.length - 6} — в «Отделе»
              <HapticSwitch />
            </Link>
          ) : null}
        </div>
      ) : (
        <p className="rounded-[16px] bg-surface-2 px-4 py-4 text-center text-[15px] leading-5 text-muted">Открытых задач нет</p>
      )}
      {away ? null : (
        <ActionButton icon="plus" size="xl" onClick={onGive} testId="head-person-give">
          Новая задача · {shortName(person.name)}
        </ActionButton>
      )}
    </div>
  );
}
