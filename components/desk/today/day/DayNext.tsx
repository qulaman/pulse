"use client";

import { CalendarClock, Check, ChevronDown, Coffee, DoorOpen, StickyNote, Timer } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { humanAqtobe } from "@/lib/ai/time";
import { peopleCount, timeRange } from "@/lib/calendar/agenda";
import { isRunning } from "@/lib/calendar/overview";
import type { CalendarEvent } from "@/lib/calendar/queries";
import { doorHolds, minutesTo, standingNext, whenOf, type NextItem } from "@/lib/desk/next-up";
import { shortName } from "@/lib/people/names";
import { pluralRu } from "@/lib/tasks/status-text";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import type { Visit, VisitAnswer } from "@/lib/visits/queries";
import { waitedSince } from "@/lib/visits/text";

import { Bar, Ghost, Head, LiveDot, Mark, Person, Pill, toneOf, type Ink } from "./kit";
import { MOVE, ROW_FROM, ROW_IN, ROW_OUT, SWAP_FROM, SWAP_IN, SWAP_OUT } from "./motion";

export { doorHolds, nextUp, restOfDay, standingNext, type NextItem } from "@/lib/desk/next-up";

/*
 * «Дальше» of «Сегодня» (D-250): the band's third cell, always there, what stands in it changes in
 * place by seniority — who waits at the door for the director's word (the phone's three answers,
 * D-96) and what the secretary wrote; the meeting on now; one that starts within half an hour; else
 * the nearest thing ahead by the clock, its hour large on the plate of its ink; else a calm line. A
 * foot line says what comes after it. The cell is as tall as the band and never grows it: several
 * visitors scroll inside. Drawn by app/desk/today-band.css.
 */

const ANSWERS: { value: VisitAnswer; label: string; main?: boolean }[] = [
  { value: "invited", label: "Пусть заходит", main: true },
  { value: "wait", label: "Подождёт" },
  { value: "declined", label: "Не приму" },
];

/** What stands in the cell, the loudest first. */
type Shown =
  | { kind: "door" }
  | { kind: "on"; event: CalendarEvent }
  | { kind: "soon"; event: CalendarEvent }
  | { kind: "next"; item: NextItem }
  | { kind: "none" };

function shownOf(door: boolean, meeting: CalendarEvent | null, upcoming: readonly NextItem[], now: Date): Shown {
  // the nearest thing stands large only in a cell nothing louder holds (the rule «Встречи и сроки» read too)
  const standing = standingNext(door, meeting, upcoming);
  if (standing) return { kind: "next", item: standing };
  if (door) return { kind: "door" };
  if (meeting) return isRunning(meeting, now) ? { kind: "on", event: meeting } : { kind: "soon", event: meeting };
  return { kind: "none" };
}

/** The plate's ink: the door — warn, a meeting on — ok, a meeting ahead — sky, a deadline — pen, nothing — none. */
function inkOf(shown: Shown): Ink {
  if (shown.kind === "door") return "warn";
  if (shown.kind === "on") return "ok";
  if (shown.kind === "soon") return "sky";
  if (shown.kind === "next") return shown.item.kind === "event" ? "sky" : "pen";
  return "muted";
}

/** The swap's key: the same state of the same thing keeps its place, anything else changes in place. */
function keyOf(shown: Shown): string {
  if (shown.kind === "on" || shown.kind === "soon") return `${shown.kind}:${shown.event.id}`;
  if (shown.kind === "next") return shown.item.kind === "event" ? `event:${shown.item.event.id}` : `due:${shown.item.task.id}`;
  return shown.kind;
}

const meetingHref = (event: CalendarEvent) => `/desk/calendar?e=${encodeURIComponent(event.id)}`;

/** Who holds a task, as the side says it: «вы» for the one who looks. */
function holderOf(task: TaskWithPeople, meId: string | null): string {
  if (meId && task.assignee_id === meId) return "вы";
  return shortName(task.assignee?.full_name ?? "") || "без исполнителя";
}

export function DayNext({
  visitors,
  messages,
  onAnswer,
  busyId,
  doorNote,
  doorFailed,
  meeting,
  upcoming,
  calendarNote,
  now,
  onOpenTask,
  meId = null,
}: {
  /** the visitors waiting for the director's word, the one just come first */
  visitors: readonly Visit[];
  /** the secretary's notes to the screen */
  messages: readonly Visit[];
  onAnswer: (visit: Visit, answer: VisitAnswer) => void;
  /** the visit whose answer is on its way */
  busyId: string | null;
  /** the reception did not load, or is an old copy; null — fine */
  doorNote: ReactNode;
  /** the reception did not load: the door stands even with nobody in it, to carry the note */
  doorFailed: boolean;
  /** `meetingNow(events, now)`: on now, or starting within half an hour */
  meeting: CalendarEvent | null;
  /** `nextUp(events, tasks, now, meeting)`: [0] is «Дальше», [1] the foot line */
  upcoming: readonly NextItem[];
  /** the calendar is loading (bones) or did not load (a note); null — fine */
  calendarNote: ReactNode;
  now: Date;
  onOpenTask: (id: string) => void;
  /** who looks: a deadline of his own says «вы», not his name (a head's day) */
  meId?: string | null;
}) {
  const door = doorHolds(visitors.length, messages.length, doorFailed);
  const shown = shownOf(door, meeting, upcoming, now);
  const ink = inkOf(shown);

  // the foot: what comes after the thing the cell shows — with the door in it, the meeting of the moment first
  let foot: ReactNode = null;
  if (shown.kind === "door") {
    foot = meeting ? <MeetingFoot event={meeting} now={now} /> : upcoming[0] ? <ItemFoot item={upcoming[0]} lead="дальше" now={now} meId={meId} onOpenTask={onOpenTask} /> : null;
  } else if (shown.kind === "on" || shown.kind === "soon") {
    foot = upcoming[0] ? <ItemFoot item={upcoming[0]} lead="затем" now={now} meId={meId} onOpenTask={onOpenTask} /> : null;
  } else if (shown.kind === "next") {
    foot = upcoming[1] ? <ItemFoot item={upcoming[1]} lead="затем" now={now} meId={meId} onOpenTask={onOpenTask} /> : null;
  }

  return (
    <section className="day-card day-next" data-testid="today-next" data-state={shown.kind === "next" ? shown.item.kind : shown.kind} style={toneOf(ink)}>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={keyOf(shown)}
          className="day-next-slot"
          initial={SWAP_FROM}
          animate={SWAP_IN}
          exit={SWAP_OUT}
          data-testid={shown.kind === "door" ? "today-reception" : shown.kind === "on" || shown.kind === "soon" ? "today-meeting" : undefined}
          // the same hour on «Линия дня» lights under the hand (hot.ts)
          data-cal={shown.kind === "on" || shown.kind === "soon" ? shown.event.id : shown.kind === "next" && shown.item.kind === "event" ? shown.item.event.id : undefined}
          data-task={shown.kind === "next" && shown.item.kind === "due" ? shown.item.task.id : undefined}
        >
          {shown.kind === "door" ? (
            <DoorPart visitors={visitors} messages={messages} onAnswer={onAnswer} busyId={busyId} note={doorNote} now={now} />
          ) : shown.kind === "on" ? (
            <MeetingOn event={shown.event} now={now} />
          ) : shown.kind === "soon" ? (
            <MeetingSoon event={shown.event} now={now} />
          ) : shown.kind === "next" ? (
            <NextPart item={shown.item} note={calendarNote} now={now} meId={meId} onOpenTask={onOpenTask} />
          ) : (
            <NothingPart note={calendarNote} />
          )}
          {foot ? <div className="day-next-foot">{foot}</div> : null}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}

/* ---- «У двери» ------------------------------------------------------------------------------ */

/**
 * The visitors and the secretary's notes, as a list that scrolls inside the cell: one visitor
 * stands large, several stand compact; what is below sight is said as a quiet «ещё N».
 */
function DoorPart({
  visitors,
  messages,
  onAnswer,
  busyId,
  note,
  now,
}: {
  visitors: readonly Visit[];
  messages: readonly Visit[];
  onAnswer: (visit: Visit, answer: VisitAnswer) => void;
  busyId: string | null;
  note: ReactNode;
  now: Date;
}) {
  const waiting = visitors.some((visit) => visit.status === "waiting");
  const count = visitors.length + messages.length;
  const many = count > 1;
  // the rows slide only when somebody came or went: a minute's tick or the page moving measures nothing
  const keys = [...visitors, ...messages].map((visit) => visit.id).join(" ");
  const list = useRef<HTMLUListElement>(null);
  const below = useBelow(list, count);
  return (
    <>
      <Head icon={DoorOpen} title="У двери" corner={waiting ? "news" : count > 0 ? "state" : null} swing={waiting} count={count}>
        {below.count > 0 ? (
          <button type="button" className="day-next-more desk-focus" onClick={below.scroll} data-testid="today-door-more">
            ещё {below.count}
            <ChevronDown size={12} strokeWidth={2.5} aria-hidden />
          </button>
        ) : null}
      </Head>
      {note}
      <div className="day-next-door">
        <motion.ul ref={list} layoutScroll className="day-next-list" data-many={many ? "" : undefined} onScroll={below.measure}>
          <AnimatePresence initial={false} mode="popLayout">
            {visitors.map((visit) => {
              const fresh = visit.status === "waiting";
              const name = visit.note?.trim() || "Без имени";
              return (
                <motion.li key={visit.id} layout="position" layoutDependency={keys} transition={MOVE} initial={ROW_FROM} animate={ROW_IN} exit={ROW_OUT} className="day-next-entry" data-testid="today-visitor">
                  <div className="day-next-visitor">
                    <span className="day-face-wrap" style={toneOf("warn")}>
                      <Person id={null} name={name} size={many ? 32 : 44} />
                      {fresh ? <span aria-hidden className="day-face-ring" data-mode="now" /> : null}
                    </span>
                    <span className="min-w-0">
                      <span className="day-next-visitor-eye" data-fresh={fresh ? "" : undefined}>
                        {fresh ? <LiveDot ink="warn" mode="now" /> : null}
                        {fresh ? "К вам посетитель" : "Ждёт в приёмной"}
                      </span>
                      <span className="day-next-visitor-name">{name}</span>
                    </span>
                    <span className="day-when">ждёт {waitedSince(visit.created_at, now)}</span>
                  </div>
                  <div className="day-next-answers">
                    {ANSWERS.map((option) =>
                      option.value === "wait" && !fresh ? null : (
                        <button
                          key={option.value}
                          type="button"
                          className={`${option.main ? "btn-primary" : "btn-secondary"} day-btn`}
                          disabled={busyId === visit.id}
                          onClick={() => onAnswer(visit, option.value)}
                          data-testid={`visit-${option.value}`}
                        >
                          {option.label}
                        </button>
                      ),
                    )}
                  </div>
                </motion.li>
              );
            })}
            {messages.map((visit) => (
              <motion.li key={visit.id} layout="position" layoutDependency={keys} transition={MOVE} initial={ROW_FROM} animate={ROW_IN} exit={ROW_OUT} className="day-next-entry">
                <div className="day-next-message" data-testid="today-message">
                  <Mark icon={StickyNote} ink="warn" />
                  <span className="min-w-0">
                    <span className="day-next-message-who">Секретарь · {waitedSince(visit.created_at, now)}</span>
                    <span className="day-next-message-text">{visit.note?.trim() || "Без текста"}</span>
                  </span>
                  <Ghost icon={Check} disabled={busyId === visit.id} onPress={() => onAnswer(visit, "read")} testId="visit-read">
                    Понятно
                  </Ghost>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      </div>
    </>
  );
}

/**
 * How many entries of a list that scrolls stand wholly below its visible edge — the «ещё N» — and
 * the move that brings them up. Measured as the list scrolls, changes or is resized.
 */
function useBelow(ref: RefObject<HTMLElement | null>, size: number) {
  const [count, setCount] = useState(0);
  const measure = useCallback(() => {
    const list = ref.current;
    if (!list) return;
    const edge = list.scrollTop + list.clientHeight;
    let hidden = 0;
    for (const child of Array.from(list.children)) {
      // an entry on its way out stands aside (Motion pops it out of the flow): it is not «ещё»
      if (child instanceof HTMLElement && getComputedStyle(child).position !== "absolute" && child.offsetTop + 12 >= edge) hidden += 1;
    }
    setCount(hidden);
  }, [ref]);
  useLayoutEffect(() => {
    measure();
  }, [measure, size]);
  useEffect(() => {
    const list = ref.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(list);
    return () => observer.disconnect();
  }, [ref, measure]);
  const scroll = useCallback(() => {
    const list = ref.current;
    if (list) list.scrollBy({ top: list.clientHeight * 0.8, behavior: "smooth" });
  }, [ref]);
  return { count, measure, scroll };
}

/* ---- the meeting of the moment ------------------------------------------------------------- */

function Faces({ event }: { event: CalendarEvent }) {
  const people = event.participants.filter((person) => person.status !== "declined");
  const count = peopleCount(event);
  if (count === 0) return null;
  return (
    <span className="day-next-faces" title={`Участников: ${count}`}>
      <span className="day-stack-faces">
        {people.slice(0, 4).map((person) => (
          <Person key={person.user_id} id={person.user_id} name={person.person?.full_name ?? "?"} size={20} />
        ))}
      </span>
      <span className="nums">
        {people.length > 4 ? `+${people.length - 4} · ` : ""}
        {count} {pluralRu(count, ["участник", "участника", "участников"])}
      </span>
    </span>
  );
}

/** «Идёт встреча»: how much is left large, how much has gone as a bar, who sits in it. */
function MeetingOn({ event, now }: { event: CalendarEvent; now: Date }) {
  const start = new Date(event.starts_at).getTime();
  const end = event.ends_at ? new Date(event.ends_at).getTime() : null;
  const length = end ? Math.max(1, Math.round((end - start) / 60_000)) : 0;
  const gone = end ? Math.max(0, Math.min(length, Math.round((now.getTime() - start) / 60_000))) : 0;
  const left = Math.max(0, length - gone);
  const href = meetingHref(event);
  return (
    <>
      <Head icon={CalendarClock} title="Идёт встреча" href={href} corner="state" />
      <Link href={href} prefetch={false} className="day-next-main desk-focus" title={`${event.title} · ${timeRange(event)}`}>
        <span className="day-next-when">
          {end ? (
            <>
              <span className="day-next-day">осталось</span>
              <span className="day-next-hour nums">
                {left}
                <span className="day-next-unit">мин</span>
              </span>
            </>
          ) : (
            <>
              <span className="day-next-day">идёт с</span>
              <span className="day-next-hour nums">{whenOf(new Date(event.starts_at), now).hour}</span>
            </>
          )}
        </span>
        <span className="day-next-what">
          <span className="day-next-title">{event.title}</span>
          <span className="day-next-meta">
            <span className="nums">{timeRange(event)}</span>
            <Faces event={event} />
          </span>
        </span>
      </Link>
      {end ? <Bar value={gone} of={length} ink="ok" className="day-next-bar" label={`Прошло ${gone} мин из ${length}, осталось ${left} мин`} /> : null}
    </>
  );
}

/** «Скоро встреча»: within half an hour — «через N мин», the hour large. */
function MeetingSoon({ event, now }: { event: CalendarEvent; now: Date }) {
  const href = meetingHref(event);
  const when = whenOf(new Date(event.starts_at), now);
  return (
    <>
      <Head icon={CalendarClock} title="Скоро встреча" href={href}>
        <Pill ink="sky" icon={Timer}>
          через {minutesTo(event.starts_at, now)} мин
        </Pill>
      </Head>
      <Link href={href} prefetch={false} className="day-next-main desk-focus" title={`${event.title} · ${timeRange(event)}`}>
        <span className="day-next-when">
          <span className="day-next-day">{when.day}</span>
          <span className="day-next-hour nums">{when.hour}</span>
        </span>
        <span className="day-next-what">
          <span className="day-next-title">{event.title}</span>
          <span className="day-next-meta">
            <span className="nums">встреча · {timeRange(event)}</span>
            <Faces event={event} />
          </span>
        </span>
      </Link>
    </>
  );
}

/* ---- «Дальше»: the nearest thing ahead ------------------------------------------------------ */

function NextPart({ item, note, now, meId, onOpenTask }: { item: NextItem; note: ReactNode; now: Date; meId: string | null; onOpenTask: (id: string) => void }) {
  const when = whenOf(item.at, now);
  const figure = (
    <span className="day-next-when">
      <span className="day-next-day">{when.day}</span>
      <span className="day-next-hour nums">{when.hour}</span>
    </span>
  );
  return (
    <>
      <Head icon={CalendarClock} sign="calendar" title="Дальше" href="/desk/calendar" />
      {note}
      {item.kind === "event" ? (
        <Link href={meetingHref(item.event)} prefetch={false} className="day-next-main desk-focus" title={`${item.event.title} · ${timeRange(item.event)}`} data-testid="today-next-event">
          {figure}
          <span className="day-next-what">
            <span className="day-next-title">{item.event.title}</span>
            <span className="day-next-meta">
              <span className="nums">встреча · {timeRange(item.event)}</span>
              <Faces event={item.event} />
            </span>
          </span>
        </Link>
      ) : (
        <button type="button" className="day-next-main desk-focus" onClick={() => onOpenTask(item.task.id)} title={`«${item.task.title}» — в панели`} data-testid="today-next-due">
          {figure}
          <span className="day-next-what">
            <span className="day-next-title">{item.task.title}</span>
            <span className="day-next-meta">
              <span>срок задачи ·</span>
              <span className="day-next-holder">
                <Person id={item.task.assignee_id} name={item.task.assignee?.full_name || "?"} size={20} />
                <span className="truncate">{holderOf(item.task, meId)}</span>
              </span>
            </span>
          </span>
        </button>
      )}
    </>
  );
}

/** Nothing ahead: a calm line in the cell's place — or what the calendar says while it is not known. */
function NothingPart({ note }: { note: ReactNode }) {
  return (
    <>
      <Head icon={CalendarClock} sign="calendar" title="Дальше" href="/desk/calendar" />
      {note ?? (
        <p className="day-next-calm">
          <Mark icon={Coffee} ink="muted" size={16} />
          Встреч и сроков нет
        </p>
      )}
    </>
  );
}

/* ---- the foot line -------------------------------------------------------------------------- */

/** «сегодня 16:00» → «16:00»; another day keeps its word: «завтра 10:00», «пт 10:00». */
const hourWords = (at: Date, now: Date) => humanAqtobe(at, now).replace(/^сегодня /, "");

/** «затем 16:00 · срок — «Смета по объекту» · Бекзат»: the next thing after the one shown, the way to it. */
function ItemFoot({ item, lead, now, meId, onOpenTask }: { item: NextItem; lead: string; now: Date; meId: string | null; onOpenTask: (id: string) => void }) {
  const words =
    item.kind === "event" ? (
      <>
        встреча — «{item.event.title}»
      </>
    ) : (
      <>
        срок — «{item.task.title}» · {holderOf(item.task, meId)}
      </>
    );
  const body = (
    <>
      <span className="day-next-foot-lead">{lead}</span>
      <b className="nums">{hourWords(item.at, now)}</b>
      <span className="day-next-foot-words">· {words}</span>
    </>
  );
  if (item.kind === "event") {
    return (
      <Link href={meetingHref(item.event)} prefetch={false} className="day-next-foot-link desk-focus" data-testid="today-next-foot">
        {body}
      </Link>
    );
  }
  return (
    <button type="button" className="day-next-foot-link desk-focus" onClick={() => onOpenTask(item.task.id)} data-testid="today-next-foot">
      {body}
    </button>
  );
}

/** With the door in the cell, the meeting of the moment is said at its foot. */
function MeetingFoot({ event, now }: { event: CalendarEvent; now: Date }) {
  const live = isRunning(event, now);
  const left = event.ends_at ? Math.max(0, Math.round((new Date(event.ends_at).getTime() - now.getTime()) / 60_000)) : null;
  return (
    <Link href={meetingHref(event)} prefetch={false} className="day-next-foot-link desk-focus" data-testid="today-next-foot">
      <LiveDot ink={live ? "ok" : "sky"} mode="state" />
      {live ? (
        <>
          <span className="day-next-foot-lead">идёт встреча</span>
          <b className="nums">{timeRange(event)}</b>
          <span className="day-next-foot-words">
            · «{event.title}»{left !== null ? ` · осталось ${left} мин` : ""}
          </span>
        </>
      ) : (
        <>
          <span className="day-next-foot-lead">через {minutesTo(event.starts_at, now)} мин встреча</span>
          <b className="nums">{whenOf(new Date(event.starts_at), now).hour}</b>
          <span className="day-next-foot-words">· «{event.title}»</span>
        </>
      )}
    </Link>
  );
}
