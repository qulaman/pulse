"use client";

import { Activity, CalendarDays, ChevronDown, CircleCheck, Gift, Inbox, Megaphone, Play, Send, Sparkles, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { Fragment, useMemo, useState, type CSSProperties, type ReactNode } from "react";

import { RollingNumber } from "@/components/ui/RollingNumber";
import {
  dayLines,
  dayMoves,
  dayTally,
  minuteOf,
  moveHas,
  pulseColumns,
  shareOf,
  SLOT_MINUTES,
  SLOTS,
  STAGES,
  DAY_FROM,
  type DayLine,
  type DayMove,
  type StageKind,
  type TallyKind,
} from "@/lib/desk/day-feed";
import { shortWhen } from "@/lib/desk/home";
import { shortName } from "@/lib/people/names";
import { pluralRu } from "@/lib/tasks/status-text";
import type { TvEvent, TvKind } from "@/lib/tv/feed";

import { RowsBone } from "../home/parts";
import { Card, Head, Mark, Person, Pill, toneOf, useArrivals, type Ink } from "./kit";

/*
 * «Лента дня» (D-235): what the company did today, and nothing else — the announcements have a card
 * of their own («Эфир», DayEther). The working day as a line of small columns, a brick an event at
 * its quarter of an hour; the day's total as chips that sift the rows; the rows themselves — a task
 * is one row that says how far it got today, its steps folded into a track.
 */

/** What an event of the day is about, at a glance: its icon, its ink, its word. */
const KIND: Record<TvKind, { icon: LucideIcon; ink: Ink; word: string }> = {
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
/** Bricks in one column of the line; a busier quarter of an hour says its count in the hint. */
const BRICKS = 5;
const TICKS = [8, 11, 14, 17, 19] as const;

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (minute: number) => `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
const share = (value: number) => `${(value * 100).toFixed(2)}%`;

/** A line in words, nominal — a name gives no gender: «Стас · готово «Отчёт»». */
function wordsOf(line: DayLine): string {
  const what = line.kind === "points" && line.amount ? `+${line.amount}` : KIND[line.kind].word.toLowerCase();
  return `${shortName(line.name)} · ${what}${line.detail ? ` «${line.detail}»` : ""}`;
}

/* -------------------------------------------------------------------------------------------- */
/* The day's line                                                                                 */
/* -------------------------------------------------------------------------------------------- */

/**
 * The working day, 08–19: a column a quarter of an hour, a brick an event in its ink, a stroke at
 * now. The bricks rise once as the card comes; nothing loops. `hot` — the events under the hand
 * (a row's, or a brick's own): the rest step back; `only` — the kind the total sifts by.
 */
function PulseLine({ lines, now, hot, only, onHot }: { lines: readonly DayLine[]; now: Date; hot: ReadonlySet<string> | null; only: TvKind | null; onHot: (ids: string[] | null) => void }) {
  const columns = useMemo(() => pulseColumns(lines), [lines]);
  const nowAt = share(shareOf(minuteOf(now)));
  return (
    <div className="day-pulse" role="img" aria-label={`События дня по времени: ${lines.length}`} data-sift={hot || only ? "" : undefined} data-testid="today-feed-pulse">
      <div className="day-pulse-field">
        {columns.map((column, index) => {
          const from = DAY_FROM + column.slot * SLOT_MINUTES;
          const bricks = column.lines.slice(-BRICKS);
          return (
            <span
              key={column.slot}
              className="day-pulse-col"
              style={{ left: share(column.slot / SLOTS), width: share(1 / SLOTS), "--col-i": index } as CSSProperties}
              title={column.lines.length > BRICKS ? `${clock(from)}–${clock(from + SLOT_MINUTES)} · событий: ${column.lines.length}` : undefined}
            >
              {bricks.map((line) => (
                <i
                  key={line.id}
                  className="day-brick"
                  style={toneOf(KIND[line.kind].ink)}
                  data-on={(hot ? hot.has(line.id) : only ? line.kind === only : false) ? "" : undefined}
                  title={`${shortWhen(line.at, now)} · ${wordsOf(line)}`}
                  onMouseEnter={() => onHot([line.id])}
                  onMouseLeave={() => onHot(null)}
                />
              ))}
            </span>
          );
        })}
        <span className="day-pulse-now" style={{ left: nowAt }} />
      </div>
      <span className="day-pulse-axis" />
      <span className="day-pulse-past" style={{ width: nowAt }} />
      {TICKS.map((hour) => (
        <span key={hour} className="day-pulse-tick" style={{ left: share(shareOf(hour * 60)) }}>
          {hour}
        </span>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------------------------- */
/* The day's total                                                                                */
/* -------------------------------------------------------------------------------------------- */

/** The day in small figures; one pressed leaves only its kind in the rows and on the line, pressed again — all of them. */
function Tally({ lines, only, onOnly }: { lines: readonly DayLine[]; only: TvKind | null; onOnly: (kind: TvKind | null) => void }) {
  const tally = useMemo(() => dayTally(lines), [lines]);
  if (tally.length === 0) return null;
  return (
    <div className="day-tally" role="group" aria-label="Итог дня" data-testid="today-feed-tally">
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

const UNFOLD = { height: { duration: 0.23, ease: [0.2, 0.8, 0.2, 1] }, opacity: { duration: 0.19, delay: 0.04 } } as const;
const FOLD = { height: { duration: 0.16, ease: [0.4, 0, 1, 1] }, opacity: { duration: 0.12 } } as const;
const SLIDE = { type: "spring", stiffness: 520, damping: 42, mass: 0.9 } as const;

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
  // the events under the hand: a row lights its bricks, a brick its row
  const [hotIds, setHotIds] = useState<string[] | null>(null);
  const hot = useMemo(() => (hotIds ? new Set(hotIds) : null), [hotIds]);

  const sifted = useMemo(() => (sieve ? moves.filter((move) => moveHas(move, sieve)) : moves), [moves, sieve]);

  const recent = lines.some((line) => now.getTime() - line.at.getTime() < RECENT_MS);
  const ready = !loading && !failed;

  return (
    <Card ink="sky" index={index} testId="today-feed">
      <Head icon={Activity} title="Лента дня" corner={recent ? "news" : null} />
      {failed ? null : <PulseLine lines={lines} now={now} hot={hot} only={sieve} onHot={setHotIds} />}
      {note}
      {loading ? <RowsBone rows={4} height={34} /> : null}
      {ready ? <Tally lines={lines} only={sieve} onOnly={setOnly} /> : null}
      {ready && moves.length > 0 ? <FeedRows moves={sifted} lines={lines} now={now} hot={hot} idOf={idOf} taskOf={taskOf} onOpenTask={onOpenTask} etherHrefOf={etherHrefOf} onHot={setHotIds} /> : null}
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
 * that comes later unfolds the card, a task that takes a step slides up to the top, and both wear
 * the marker of «только что». Seven moves stand in the card; «Весь день» unfolds the rest in place.
 */
function FeedRows({
  moves,
  lines,
  now,
  hot,
  idOf,
  taskOf,
  onOpenTask,
  etherHrefOf,
  onHot,
}: {
  moves: readonly DayMove[];
  lines: readonly DayLine[];
  now: Date;
  hot: ReadonlySet<string> | null;
  idOf: (name: string) => string | null;
  taskOf: (title: string | null) => string | null;
  onOpenTask: (id: string) => void;
  etherHrefOf: (line: DayLine) => string;
  onHot: (ids: string[] | null) => void;
}) {
  const ids = useMemo(() => lines.map((line) => line.id), [lines]);
  const arrived = useArrivals(ids);
  // a row that came after the first paint is news only while it is new: the sieve and «Весь день»
  // take rows out and put them back, and an hour-old row must not play its marker again
  const isFresh = (move: DayMove) => arrived.has(move.id) && now.getTime() - move.at.getTime() < JUST_NOW_MS;
  const [open, setOpen] = useState(false);
  const rows = open ? moves : moves.slice(0, SHOWN);
  const more = moves.length - SHOWN;
  return (
    <>
      {/* a row that goes from under the hand takes no leave of its own: the list's does */}
      <ul className="day-list" data-testid="today-feed-list" onMouseLeave={() => onHot(null)}>
        <AnimatePresence initial={false}>
          {rows.map((move) => (
            <motion.li
              key={move.key}
              layout="position"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1, transition: UNFOLD }}
              exit={{ height: 0, opacity: 0, transition: FOLD }}
              transition={{ layout: SLIDE }}
              style={{ overflow: "hidden" }}
            >
              <MoveRow
                move={move}
                now={now}
                fresh={isFresh(move)}
                hot={hot ? move.ids.some((id) => hot.has(id)) : false}
                idOf={idOf}
                taskOf={taskOf}
                onOpenTask={onOpenTask}
                etherHrefOf={etherHrefOf}
                onHot={onHot}
              />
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
  hot,
  idOf,
  taskOf,
  onOpenTask,
  etherHrefOf,
  onHot,
}: {
  move: DayMove;
  now: Date;
  fresh: boolean;
  hot: boolean;
  idOf: (name: string) => string | null;
  taskOf: (title: string | null) => string | null;
  onOpenTask: (id: string) => void;
  etherHrefOf: (line: DayLine) => string;
  onHot: (ids: string[] | null) => void;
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
  const shared = {
    className: "day-row day-move",
    "data-testid": "today-feed-row",
    "data-kind": kind,
    "data-moved": fresh ? "" : undefined,
    "data-hot": hot ? "" : undefined,
    onMouseEnter: () => onHot(move.ids),
    onMouseLeave: () => onHot(null),
  };
  const taskId = move.type === "task" ? (move.taskId ?? taskOf(move.title)) : null;
  if (taskId) {
    return (
      <button type="button" {...shared} data-task="" onClick={() => onOpenTask(taskId)}>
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
