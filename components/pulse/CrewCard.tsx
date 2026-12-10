"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useLayoutEffect, useRef, useState, type Ref } from "react";

import { StatusGlyph } from "@/components/tasks/list/StatusGlyph";
import { springs } from "@/lib/design/tokens";
import { crewLook, peopleOrder, personLine } from "@/lib/idle/crew";
import { isLate, lookOf, wordOf, type Look } from "@/lib/idle/look";
import type { Member, Seat } from "@/lib/idle/people";
import { initialsOf, shortName } from "@/lib/people/names";
import { untilWords } from "@/lib/tasks/lifecycle";
import { pluralRu } from "@/lib/tasks/status-text";

/** `--ease-out` of DESIGN §2. */
const EASE_OUT = [0.2, 0, 0, 1] as const;
/** `--ease-in` of DESIGN §2 — what leaves gathers speed. */
const EASE_IN = [0.4, 0, 1, 1] as const;
/** The step into a person of «Люди отдела» and back: a short slide, the card's height follows. */
const STEP = { duration: 0.2, ease: EASE_OUT };
/** The head of the card (name, «+», «×») — what stays above the part that scrolls. */
const HEAD_PX = 52;

/** The person a card shows: the head of the field, or somebody of his people `trail` deep. */
function personAt(top: Member, trail: readonly string[]): { person: Member; parent: Member | null; depth: number } {
  let person = top;
  let parent: Member | null = null;
  let depth = 0;
  for (const id of trail) {
    const next = person.people?.find((member) => member.id === id);
    if (!next) break;
    parent = person;
    person = next;
    depth += 1;
  }
  return { person, parent, depth };
}

/**
 * The card of a person at work (D-118, replaces the read-only star card of D-73 §3): who he is
 * and what he is on, each task a tap away from its own screen — with the same stage mark the
 * task has on «Задачи», so the circle, the card and the screen speak one language. A refusal
 * says why, a question is quoted, an unread word is flagged. «Все дела» opens his card. «⋯» on
 * a row is everything the task allows, right here — revoke, delete, another deadline — without
 * the trip to its screen (D-139). «+» in the corner gives him one more task: the card goes, the
 * face turns to him and asks, as it does for somebody with nothing to do (D-84, D-216).
 *
 * A head's card (D-228) lists under his tasks «Люди отдела» — the people right under him, the ones
 * that need the director first: a small circle, the name, what matters most of his work or «дел
 * нет», how many tasks, a group's head with how many people. A tap on a row steps into that person
 * — his tasks, «+», his own people when he heads a group — and «‹ Марат» steps back. The card is
 * never taller than its side of the screen: what does not fit scrolls inside it, and its height
 * follows each step.
 *
 * It stands next to him — under him when he is high up, above him when not — and never runs
 * off the screen. `reach` — how far out of his seat the card starts (his ring and a gap).
 * It grows out of his circle — the point it scales from is the circle, wherever along the card's edge that is — on
 * the object spring, and, closed or given way to another person's card, goes back into the circle in 140 ms (the
 * field keeps it in an AnimatePresence, keyed by person).
 */
export function CrewCard({
  ref,
  member,
  seat,
  box,
  reach,
  allHref,
  onMore,
  onAdd,
  onClose,
}: {
  ref?: Ref<HTMLDivElement>;
  member: Member;
  seat: Seat;
  /** the play area the card has to stay inside, px */
  box: { w: number; h: number };
  reach: number;
  /** where «Все дела» of a person goes — his card on «Команда» (a sandbox points it elsewhere) */
  allHref?: (id: string) => string;
  /** «⋯» on a row: the task's «Действия» (D-139); without it the row only leads to the task */
  onMore?: (taskId: string) => void;
  /** «+»: one more task for the person the card shows; without it the card only shows what he has */
  onAdd?: (person: Member) => void;
  onClose: () => void;
}) {
  const width = Math.min(box.w - 24, 304);
  const left = Math.max(-box.w / 2 + 12, Math.min(box.w / 2 - 12 - width, seat.x - width / 2));
  const below = seat.y < -box.h / 6;
  // where his circle is along the card's edge — the card comes out of there
  const originX = Math.round(Math.max(20, Math.min(width - 20, seat.x - left)));
  // the room on its side of the circle, on the screen itself: from where the card starts to the tab bar
  // (under him) or to the top (over him) — the card stays inside it and scrolls what does not fit
  const frame = useRef<HTMLDivElement | null>(null);
  const [room, setRoom] = useState(360);
  useLayoutEffect(() => {
    const node = frame.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    setRoom(Math.max(180, below ? window.innerHeight - rect.top - 104 : rect.bottom - 64));
  }, [below, seat.x, seat.y]);

  // which of the head's people the card shows, by id, so a live change of the team keeps the place
  const [trail, setTrail] = useState<string[]>([]);
  const [forward, setForward] = useState(true);
  const { person, parent, depth } = personAt(member, trail);
  const go = (next: string[]) => {
    setForward(next.length >= trail.length);
    setTrail(next);
  };

  // the part under the head follows its content's height on every step, up to the room it has
  const body = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<number | null>(null);
  useLayoutEffect(() => {
    const node = body.current;
    if (!node) return;
    const measure = () => setNatural(node.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const limit = room - HEAD_PX;
  const height = natural === null ? undefined : Math.min(natural, limit);
  const setFrame = (node: HTMLDivElement | null) => {
    frame.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };

  return (
    <div
      ref={setFrame}
      className="pointer-events-auto absolute left-1/2 top-1/2 z-30"
      style={{ width, transform: below ? `translate(${left}px, ${seat.y + reach}px)` : `translate(${left}px, calc(${seat.y - reach}px - 100%))` }}
    >
      <motion.div
        className="rounded-[20px] border border-border bg-surface p-3"
        // out of the circle and back into it. A thing arriving — the object spring, no bounce; the light comes on
        // at once (120 ms), the size follows; the way back is shorter and gathers speed
        style={{ boxShadow: "var(--shadow-raised)", transformOrigin: `${originX}px ${below ? "0" : "100%"}` }}
        initial={{ opacity: 0, scale: 0.78 }}
        animate={{ opacity: 1, scale: 1, transition: { ...springs.object, opacity: { duration: 0.12, ease: EASE_OUT } } }}
        exit={{ opacity: 0, scale: 0.86, transition: { duration: 0.14, ease: EASE_IN } }}
        data-testid="crew-card"
        data-person={person.id}
      >
        <div className="flex items-center gap-2 pl-1">
          {parent ? (
            <button
              type="button"
              onClick={() => go(trail.slice(0, depth - 1))}
              className="-my-1 -ml-1 flex h-8 shrink-0 items-center gap-0.5 rounded-full pl-1 pr-2 text-[14px] font-semibold text-accent active:bg-surface-2"
              data-testid="crew-back"
            >
              <span aria-hidden className="text-[18px] leading-none">
                ‹
              </span>
              <span className="max-w-[7rem] truncate">{shortName(parent.fullName)}</span>
            </button>
          ) : null}
          <p className="min-w-0 truncate font-display text-[17px] font-semibold leading-6">{parent ? shortName(person.fullName) : person.fullName}</p>
          {onAdd ? (
            <button
              type="button"
              aria-label={`Ещё задача: ${person.fullName}`}
              onClick={() => onAdd(person)}
              className="-my-1 ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-accent transition-colors duration-[120ms] active:bg-surface-2"
              style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)" }}
              data-testid="crew-add"
            >
              <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M8 3v10M3 8h10" />
              </svg>
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Закрыть"
            onClick={onClose}
            className={`-my-1 -mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[18px] text-muted${onAdd ? "" : " ml-auto"}`}
          >
            ×
          </button>
        </div>
        {/* its height follows each step (a CSS transition: the first measure lands without one) */}
        <div
          className="overflow-y-auto overscroll-contain"
          style={{ touchAction: "pan-y", height, maxHeight: limit, transition: "height 200ms cubic-bezier(0.2, 0, 0, 1)" }}
          data-testid="crew-body"
        >
          <div ref={body} className="relative">
            <AnimatePresence mode="popLayout" initial={false} custom={forward}>
              <motion.div
                key={person.id}
                custom={forward}
                variants={{
                  enter: (ahead: boolean) => ({ opacity: 0, x: ahead ? 18 : -18 }),
                  still: { opacity: 1, x: 0 },
                  leave: (ahead: boolean) => ({ opacity: 0, x: ahead ? -18 : 18 }),
                }}
                initial="enter"
                animate="still"
                exit="leave"
                transition={STEP}
              >
                <PersonPage person={person} onMore={onMore} allHref={allHref} onOpen={(id) => go([...trail, id])} />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/** One person in the card: his tasks, his people when he heads some, «Все дела». */
function PersonPage({
  person,
  onMore,
  allHref,
  onOpen,
}: {
  person: Member;
  onMore?: (taskId: string) => void;
  allHref?: (id: string) => string;
  onOpen: (id: string) => void;
}) {
  const tasks = person.tasks.filter((t) => t.status !== "done");
  const people = person.people?.length ? peopleOrder(person.people) : [];
  const shown = tasks.slice(0, 3);
  const rest = tasks.length - shown.length;
  const count = tasks.length;
  return (
    <>
      <p className="pl-1 text-[13px] leading-4 text-muted">
        {count > 0 ? `${count} ${pluralRu(count, ["задача", "задачи", "задач"])}` : "дел нет"}
        {person.size ? ` · ${person.size} ${pluralRu(person.size, ["человек", "человека", "человек"])}` : ""}
      </p>
      <ul className="mt-1.5 flex flex-col">
        {shown.map((task) => {
          // a department's task (D-224): under the director's, quieter, with who gave it — and no
          // decision of the director's on this layer: he opens the task and decides there
          const quiet = Boolean(task.department);
          const more = onMore && !quiet ? onMore : null;
          return (
            <li key={task.id} className="flex items-start" data-department={quiet ? "1" : undefined}>
              <Link href={task.href} prefetch={false} className="flex min-w-0 flex-1 items-start gap-2.5 rounded-[14px] px-1 py-2 active:bg-surface-2" data-testid="crew-task">
                <span className="pt-px" style={quiet ? { opacity: 0.6 } : undefined}>
                  <StatusGlyph status={task.status} overdue={!quiet && isLate(task)} size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[15px] leading-5${quiet ? " text-text/70" : ""}`}>{task.title}</span>
                  <span
                    className="block truncate text-[12px] leading-4"
                    style={{ color: !quiet && (task.status === "declined" || isLate(task)) ? "var(--danger)" : "var(--text-muted)" }}
                  >
                    {quiet && task.from ? `${task.from} · ${wordOf(task)}` : wordOf(task)}
                  </span>
                  {quiet ? null : task.question ? (
                    <span className="mt-0.5 block truncate text-[12px] leading-4 text-warn">вопрос: «{task.question}»</span>
                  ) : task.request ? (
                    <span className="mt-0.5 block truncate text-[12px] leading-4 text-warn">просит срок {untilWords(task.request)}</span>
                  ) : task.unread ? (
                    <span className="mt-0.5 block text-[12px] leading-4 text-accent">новое сообщение</span>
                  ) : null}
                </span>
                {more ? null : (
                  <span aria-hidden className="pt-0.5 text-[18px] leading-5 text-muted">
                    ›
                  </span>
                )}
              </Link>
              {more ? (
                <button
                  type="button"
                  aria-label={`Действия: ${task.title}`}
                  onClick={() => more(task.id)}
                  className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[20px] leading-none text-muted transition-colors duration-[120ms] active:bg-surface-2"
                  data-testid="crew-task-more"
                >
                  ⋯
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="mt-0.5 flex items-center justify-between px-1">
        <span className="text-[12px] leading-4 text-muted">{rest > 0 ? `и ещё ${rest}` : ""}</span>
        <Link href={allHref?.(person.id) ?? `/people/${person.id}`} className="text-[13px] font-semibold leading-5 text-accent" data-testid="crew-all">
          Все дела ›
        </Link>
      </div>
      {people.length > 0 ? (
        <section className="mt-2 border-t border-border/60 pt-2" data-testid="crew-people">
          <h3 className="px-1 pb-1 font-display text-[11px] font-semibold uppercase leading-4 tracking-[0.09em] text-muted">
            Люди отдела <span className="nums">{people.length}</span>
          </h3>
          <ul className="flex flex-col">
            {people.map((member) => (
              <PersonRow key={member.id} member={member} onOpen={onOpen} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** A person of «Люди отдела»: the circle with its ring's colour, the name, what matters most, how many. */
function PersonRow({ member, onOpen }: { member: Member; onOpen: (id: string) => void }) {
  // the circle carries his group's alarms too; the words are his own work, red only by his own late or refused task
  const look = crewLook(member);
  const line = personLine(member);
  const own = lookOf(member.tasks.filter((task) => task.status !== "done"));
  const loud = own.badge === "declined" || Boolean(own.lead && !own.lead.department && isLate(own.lead));
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(member.id)}
        className="flex w-full items-center gap-2.5 rounded-[14px] px-1 py-1.5 text-left active:bg-surface-2"
        data-testid="crew-person"
        data-person={member.id}
      >
        <MiniCircle name={member.fullName} look={look} count={member.size ?? 0} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-5">{shortName(member.fullName)}</span>
          <span className="block truncate text-[12px] leading-4" style={{ color: loud ? "var(--danger)" : "var(--text-muted)" }}>
            {[line.word, line.tasks, line.people].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span aria-hidden className="text-[18px] leading-5 text-muted">
          ›
        </span>
      </button>
    </li>
  );
}

/**
 * A person's circle in a row: still — the colour of his circle and its ring drawn plain (no turning
 * in a list of thirty), the badge's colour as a dot when there is one.
 */
function MiniCircle({ name, look, count }: { name: string; look: Look; count: number }) {
  const size = 28;
  const tone = look.busy ? look.tone : "var(--text-muted)";
  const badge = look.badge === "declined" ? "var(--danger)" : look.badge === "question" ? "var(--warn)" : look.badge === "message" ? "var(--accent)" : null;
  return (
    <span className="relative block shrink-0" style={{ width: size, height: size }} data-ring={look.ring}>
      <span
        className="absolute inset-0 flex items-center justify-center rounded-full font-display text-[10px] font-bold"
        style={
          look.busy
            ? {
                color: `color-mix(in srgb, ${tone} 80%, white)`,
                background: `color-mix(in srgb, ${tone} 16%, var(--surface))`,
                boxShadow: `inset 0 0 0 1.5px ${tone}`,
              }
            : { color: "var(--bg)", background: "var(--text-muted)" }
        }
      >
        {initialsOf(name)}
      </span>
      {badge ? <span aria-hidden className="absolute -right-0.5 -top-0.5 block h-2 w-2 rounded-full" style={{ background: badge, boxShadow: "0 0 0 2px var(--surface)" }} /> : null}
      {count > 0 ? (
        <span
          aria-hidden
          className="nums absolute -bottom-1 -right-2 flex h-3.5 min-w-3.5 items-center justify-center rounded-full border border-border bg-surface px-1 font-display text-[9px] font-bold leading-none text-muted"
        >
          {count}
        </span>
      ) : null}
    </span>
  );
}
