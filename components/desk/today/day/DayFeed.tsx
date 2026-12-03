"use client";

import { Activity, CalendarDays, ChevronDown, CircleCheck, Gift, Inbox, Megaphone, Play, Send, Sparkles, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { RollingNumber } from "@/components/ui/RollingNumber";
import { dayLines, dayMoves, dayTally, moveHas, STAGES, type DayLine, type DayMove, type StageKind, type TallyKind } from "@/lib/desk/day-feed";
import { shortWhen } from "@/lib/desk/home";
import { shortName } from "@/lib/people/names";
import { pluralRu } from "@/lib/tasks/status-text";
import type { TvEvent, TvKind } from "@/lib/tv/feed";

import { RowsBone } from "../home/parts";
import { mirrorOnly } from "./hot";
import { Card, Head, Mark, Person, Pill, toneOf, useArrivals, type Ink } from "./kit";
import { MOVE, ROW_FROM, ROW_IN, ROW_OUT } from "./motion";

/*
 * «Лента дня» (D-235): what the company did today, and nothing else — the announcements have a card
 * of their own («Эфир», DayEther), the day's events by the hour stand on «Линия дня» (DayLine, D-250).
 * The day's total as chips that sift the rows; the rows themselves — a task is one row that says how
 * far it got today, its steps folded into a track. A row carries the ids of its events (`data-ev`)
 * and of its task (`data-task`): under the hand it lights its bricks on the line and its deadline
 * (hot.ts), with no state of its own.
 */

/** What an event of the day is about, at a glance: its icon, its ink, its word. */
export const KIND: Record<TvKind, { icon: LucideIcon; ink: Ink; word: string }> = {
  task_sent: { icon: Send, ink: "sky", word: "Новая задача" },
  task_accepted: { icon: Play, ink: "violet", word: "В работе" },
  task_review: { icon: Inbox, ink: "pen", word: "На проверке" },
  task_done: { icon: CircleCheck, ink: "ok", word: "Готово" },
  points: { icon: Sparkles, ink: "gold", word: "Очки" },
  announcement: { icon: Megaphone, ink: "pen", word: "Объявление" },
  merch: { icon: Gift, ink: "gold", word: "Награда" },
  event: { icon: CalendarDays, ink: "sky", word: "Скоро" },
};

/** The total's words: what happened, not where the tasks stand now — a task done today was also taken today. */
const TALLY_WORD: Record<Exclude<TallyKind, "points">, string> = {
  task_sent: "выдано",
  task_accepted: "взяли",
  task_review: "сдали",
  task_done: "готово",
};
const TALLY_HINT: Record<TallyKind, string> = {
  task_sent: "Выдано задач",
  task_accepted: "Взяли в работу",
  task_review: "Сдали на проверку",
  task_done: "Принято как готовое",
  points: "Начислено очков",
};

/** How many moves of the day stand in the card before «Весь день». */
const SHOWN = 7;
/** The company moved this recently: the plate's corner beats. */
const RECENT_MS = 5 * 60_000;
/** A row is «только что» for as long as its time says «сейчас»: past that, coming back into the list is no news. */
const JUST_NOW_MS = 60_000;

/** A line in words, nominal — a name gives no gender: «Стас · готово «Отчёт»». */
export function wordsOf(line: DayLine): string {
  const what = line.kind === "points" && line.amount ? `+${line.amount}` : KIND[line.kind].word.toLowerCase();
  return `${shortName(line.name)} · ${what}${line.detail ? ` «${line.detail}»` : ""}`;
}

/* -------------------------------------------------------------------------------------------- */
/* The day's total                                                                                */
/* -------------------------------------------------------------------------------------------- */

/**
 * The day in small figures; one pressed leaves only its kind in the rows, pressed again — all of
 * them. The pressed kind is mirrored on the page's root (`data-only`), where the line steps back the
 * bricks of the other kinds.
 */
function Tally({ lines, only, onOnly }: { lines: readonly DayLine[]; only: TvKind | null; onOnly: (kind: TvKind | null) => void }) {
  const tally = useMemo(() => dayTally(lines), [lines]);
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => mirrorOnly(group.current, only), [only]);
  if (tally.length === 0) return null;
  return (
    <div ref={group} className="day-tally" role="group" aria-label="Итог дня" data-testid="today-feed-tally">
      {tally.map((entry) => {
        const kind = KIND[entry.kind];
        const on = only === entry.kind;
        const points = entry.kind === "points";
        return (
          <button
            key={entry.kind}
            type="button"
            className="day-chip desk-focus"
            style={toneOf(kind.ink)}
            aria-pressed={on}
            title={`${TALLY_HINT[entry.kind]}: ${points ? entry.amount : entry.count} — ${on ? "показать всё" : "показать только это"}`}
            onClick={() => onOnly(on ? null : entry.kind)}
            data-testid="today-feed-chip"
            data-kind={entry.kind}
          >
            <span>
              <kind.icon size={14} strokeWidth={2.25} aria-hidden />
              <b className="nums">
                {points ? "+" : null}
                <RollingNumber value={points ? entry.amount : entry.count} />
              </b>
            </span>
            {points ? pluralRu(entry.amount, ["очко", "очка", "очков"]) : TALLY_WORD[entry.kind as Exclude<TallyKind, "points">]}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------------------------- */
/* The rows                                                                                       */
/* -------------------------------------------------------------------------------------------- */

/**
 * How far a task got today: four places of a task's way, the passed ones filled, the stage's own
 * icon where it stands now, its word beside. The hint tells each step of today with its time.
 */
function StageTrack({ move, now }: { move: Extract<DayMove, { type: "task" }>; now: Date }) {
  const at = STAGES.indexOf(move.stage);
  const kind = KIND[move.stage];
  const steps = move.steps.map((step) => `${shortWhen(step.at, now)} — ${KIND[step.kind].word.toLowerCase()}`).join("\n");
  return (
    <span className="day-track" style={toneOf(kind.ink)} title={steps} data-stage={move.stage}>
      <span className="day-track-way" aria-hidden>
        {STAGES.map((stage: StageKind, index) => (
          <Fragment key={stage}>
            {index > 0 ? <i className="day-track-link" data-on={index <= at ? "" : undefined} /> : null}
            {index === at ? (
              // a new step is a new icon: it pops into its place (only on a row that has just moved)
              <span key={move.id} className="day-track-now">
                <kind.icon size={14} strokeWidth={2.25} />
              </span>
            ) : (
              <i className="day-track-dot" data-on={index < at ? "" : undefined} />
            )}
          </Fragment>
        ))}
      </span>
      <span className="day-track-word">{kind.word}</span>
    </span>
  );
}

export function DayFeed({
  events,
  loading,
  failed,
  note,
  now,
  idOf,
  taskOf,
  onOpenTask,
  etherHrefOf,
  index,
  emptyWords = "Здесь встанет день компании: кто взял задачу, кто сдал, кому начислены очки",
}: {
  /** what an empty day will hold — a head's day is his department's (D-245) */
  emptyWords?: string;
  /** the day's events of the wall (`useTvDay`); another day's are left out here */
  events: readonly TvEvent[];
  loading: boolean;
  failed: boolean;
  note: ReactNode;
  now: Date;
  /** a person's id by the name the wall knows them by (their photo); a name two people share finds none */
  idOf: (name: string) => string | null;
  /** an event that carries no task finds it by its title among the director's own */
  taskOf: (title: string | null) => string | null;
  onOpenTask: (id: string) => void;
  /** where an announcement of the feed opens in «Эфир» */
  etherHrefOf: (line: DayLine) => string;
  index: number;
}) {
  const lines = useMemo(() => dayLines(events, now), [events, now]);
  const moves = useMemo(() => dayMoves(lines), [lines]);

  // the total sifts: one kind, or all of them
  const [only, setOnly] = useState<TvKind | null>(null);
  // a kind whose last event left the day (a task deleted) is no sieve any more
  const sieve = only && lines.some((line) => line.kind === only) ? only : null;

  const sifted = useMemo(() => (sieve ? moves.filter((move) => moveHas(move, sieve)) : moves), [moves, sieve]);

  const recent = lines.some((line) => now.getTime() - line.at.getTime() < RECENT_MS);
  const ready = !loading && !failed;

  return (
    <Card ink="sky" index={index} testId="today-feed">
      <Head icon={Activity} title="Лента дня" corner={recent ? "news" : null} />
      {note}
      {loading ? <RowsBone rows={4} height={34} /> : null}
      {ready ? <Tally lines={lines} only={sieve} onOnly={setOnly} /> : null}
      {ready && moves.length > 0 ? <FeedRows moves={sifted} lines={lines} now={now} idOf={idOf} taskOf={taskOf} onOpenTask={onOpenTask} etherHrefOf={etherHrefOf} /> : null}
      {ready && moves.length === 0 ? (
        <p className="py-2 text-[13px] leading-5" data-testid="today-feed-empty">
          <span className="font-medium">Пока тихо</span>
          <span className="day-muted block text-[12px] leading-4">{emptyWords}</span>
        </p>
      ) : null}
    </Card>
  );
}

/**
 * Mounted once the day is in, so the rows standing then are the first paint and stand still; a move
 * that comes later is placed at once and fades in while the rows under it slide down, a task that
 * takes a step slides up to the top, and both wear the marker of «только что». A row that goes fades
 * out of the flow (`popLayout`) and the rest close up. Seven moves stand in the card; «Весь день»
 * unfolds the rest in place.
 */
function FeedRows({
  moves,
  lines,
  now,
  idOf,
  taskOf,
  onOpenTask,
  etherHrefOf,
}: {
  moves: readonly DayMove[];
  lines: readonly DayLine[];
  now: Date;
  idOf: (name: string) => string | null;
  taskOf: (title: string | null) => string | null;
  onOpenTask: (id: string) => void;
  etherHrefOf: (line: DayLine) => string;
}) {
  const ids = useMemo(() => lines.map((line) => line.id), [lines]);
  const arrived = useArrivals(ids);
  // a row that came after the first paint is news only while it is new: the sieve and «Весь день»
  // take rows out and put them back, and an hour-old row must not play its marker again
  const isFresh = (move: DayMove) => arrived.has(move.id) && now.getTime() - move.at.getTime() < JUST_NOW_MS;
  const [open, setOpen] = useState(false);
  const rows = open ? moves : moves.slice(0, SHOWN);
  const more = moves.length - SHOWN;
  // the rows' order and each one's last step: only a change of these measures the list — the
  // minute's tick re-renders the rows and moves nothing
  const order = rows.map((move) => `${move.key}:${move.id}`).join(" ");
  return (
    <>
      <ul className="day-list day-feed-rows" data-testid="today-feed-list">
        <AnimatePresence initial={false} mode="popLayout">
          {rows.map((move) => (
            <motion.li key={move.key} layout="position" layoutDependency={order} initial={ROW_FROM} animate={ROW_IN} exit={ROW_OUT} transition={{ layout: MOVE }}>
              <MoveRow move={move} now={now} fresh={isFresh(move)} idOf={idOf} taskOf={taskOf} onOpenTask={onOpenTask} etherHrefOf={etherHrefOf} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {more > 0 ? (
        <button type="button" className="day-more desk-focus" aria-expanded={open} onClick={() => setOpen((was) => !was)} data-testid="today-feed-more">
          <ChevronDown size={14} aria-hidden />
          {open ? "Свернуть" : `Весь день · ещё ${more}`}
        </button>
      ) : null}
    </>
  );
}

/**
 * One move of the day. A task opens in the panel, an announcement in «Эфир»; anything else is told
 * and leads nowhere. A row that has just moved wears the journal's marker once.
 */
function MoveRow({
  move,
  now,
  fresh,
  idOf,
  taskOf,
  onOpenTask,
  etherHrefOf,
}: {
  move: DayMove;
  now: Date;
  fresh: boolean;
  idOf: (name: string) => string | null;
  taskOf: (title: string | null) => string | null;
  onOpenTask: (id: string) => void;
  etherHrefOf: (line: DayLine) => string;
}) {
  const kind = move.type === "task" ? move.stage : move.line.kind;
  const name = move.type === "task" ? move.name : move.line.name;
  const about = move.type === "task" ? move.title : move.line.detail;
  const Glyph = KIND[kind].icon;
  // a meeting is nobody's: its sign stands where a face would
  const nobody = kind === "event";
  const body = (
    <>
      {/* a new step is a new marker: it plays over the row and goes */}
      {fresh ? <span key={move.id} aria-hidden className="day-move-flash" /> : null}
      <span className="day-when">{now.getTime() - move.at.getTime() < JUST_NOW_MS ? "сейчас" : shortWhen(move.at, now)}</span>
      <span className="flex min-w-0 items-center gap-2">
        {nobody ? <Mark icon={Glyph} ink={KIND[kind].ink} size={16} /> : <Person id={idOf(name)} name={name} size={22} />}
        <span className="min-w-0 truncate" title={`${shortName(name)}${about ? ` · ${about}` : ""}`}>
          {nobody ? null : <span className="font-medium">{shortName(name)}</span>}
          {about ? (
            <span className="day-muted">
              {nobody ? "" : " · "}
              {about}
            </span>
          ) : null}
        </span>
      </span>
      {move.type === "task" ? (
        <StageTrack move={move} now={now} />
      ) : kind === "points" && move.line.amount ? (
        <Pill ink="gold" icon={Sparkles}>
          +{move.line.amount}
        </Pill>
      ) : (
        <span className="day-track" style={toneOf(KIND[kind].ink)}>
          {/* a meeting already wears its sign where a face would stand */}
          {nobody ? null : (
            <span className="day-track-now" aria-hidden>
              <Glyph size={14} strokeWidth={2.25} />
            </span>
          )}
          <span className="day-track-word">{KIND[kind].word}</span>
        </span>
      )}
    </>
  );
  const taskId = move.type === "task" ? (move.taskId ?? taskOf(move.title)) : null;
  const shared = {
    className: "day-row day-move",
    "data-testid": "today-feed-row",
    "data-kind": kind,
    "data-moved": fresh ? "" : undefined,
    // the row's events and its task, for the linking under the hand (hot.ts)
    "data-ev": move.ids.join(" "),
    "data-task": taskId ?? undefined,
  };
  if (taskId) {
    return (
      <button type="button" {...shared} onClick={() => onOpenTask(taskId)}>
        {body}
      </button>
    );
  }
  if (move.type === "line" && kind === "announcement") {
    return (
      <Link href={etherHrefOf(move.line)} prefetch={false} {...shared}>
        {body}
      </Link>
    );
  }
  return <div {...shared}>{body}</div>;
}
