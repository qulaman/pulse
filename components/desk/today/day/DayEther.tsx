"use client";

import { Check, ChevronRight, Clock, Megaphone } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";

import { useDeskScope } from "@/components/desk/DeskScope";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { humanAqtobe } from "@/lib/ai/time";
import { etherToday, reachOf, type EtherPin } from "@/lib/desk/ether";
import { shortWhen } from "@/lib/desk/home";
import { useEther, useHeldAnnouncements, type Announcement } from "@/lib/ether/queries";
import { shortName } from "@/lib/people/names";
import { isTeamMember, usePeople, type Person as TeamPerson } from "@/lib/people/queries";
import { pluralRu } from "@/lib/tasks/status-text";

import { RowsBone } from "../home/parts";
import { Card, Ghost, Head, Person, useArrivals } from "./kit";

/*
 * «Эфир» on «Сегодня» (D-235): the director's word to everyone and how far it got. One announcement
 * — the one waiting for the delivery window, else today's last — with its reach as a ring that
 * draws itself, the faces of who has not read yet, and «Объявить». A day with no announcement is a
 * capsule of the quiet strip (TodayScreen), not a card.
 */

export type DayPin = EtherPin<Announcement>;

/** Today's «Эфир» as the screen needs it: the card's data, and whether there is a card at all. */
export function useDayEther(now: Date) {
  const { role } = useDeskScope();
  const director = role === "director";
  const ether = useEther();
  // only the director reads the outbox (RLS): what still waits for the window
  const held = useHeldAnnouncements(director);
  const people = usePeople();
  const team = useMemo(() => (people.data ? people.data.filter(isTeamMember) : null), [people.data]);
  const today = useMemo(() => etherToday(ether.data ?? [], held.data, now), [ether.data, held.data, now]);
  return { ...today, team, director, query: ether };
}

/** Faces of who has not read yet before «+N». */
const WAIT_FACES = 8;
const RING = 52;
const RING_R = (RING - 6) / 2;
const RING_LEN = 2 * Math.PI * RING_R;

/**
 * How far the announcement got, as a ring: it draws itself to its share as the card comes and
 * glides on with every «Ознакомился»; the count stands inside. Everyone — the ring goes green and
 * a tick pops in. Still waiting for the window — a dashed ring with a clock, nothing to count yet.
 */
function ReachDial({ seen, of, held }: { seen: number; of: number | null; held: boolean }) {
  const all = !held && of !== null && of > 0 && seen >= of;
  const fill = held || !of ? 0 : Math.min(1, seen / of);
  return (
    <span
      className="day-dial"
      data-all={all ? "" : undefined}
      data-held={held ? "" : undefined}
      role="img"
      aria-label={held ? "Ещё не отправлено" : of ? `Ознакомились ${seen} из ${of}` : `Ознакомились: ${seen}`}
      data-testid="home-ether-reach"
    >
      <svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} aria-hidden>
        <circle cx={RING / 2} cy={RING / 2} r={RING_R} className="day-dial-track" />
        {held || fill === 0 ? null : (
          <circle
            cx={RING / 2}
            cy={RING / 2}
            r={RING_R}
            className="day-dial-fill"
            style={{ "--len": RING_LEN, "--fill": fill } as CSSProperties}
            transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
          />
        )}
      </svg>
      <span className="day-dial-in nums">
        {held ? (
          <Clock size={18} strokeWidth={2.25} aria-hidden />
        ) : all ? (
          <Check key="all" size={20} strokeWidth={2.5} aria-hidden className="day-dial-tick" />
        ) : (
          <>
            <RollingNumber value={seen} />
            {of ? <span className="day-dial-of">/{of}</span> : null}
          </>
        )}
      </span>
    </span>
  );
}

const UNFOLD = { height: { duration: 0.23, ease: [0.2, 0.8, 0.2, 1] }, opacity: { duration: 0.19, delay: 0.04 } } as const;
const FOLD = { height: { duration: 0.16, ease: [0.4, 0, 1, 1] }, opacity: { duration: 0.12 } } as const;

export function DayEther({
  pin,
  more,
  team,
  director,
  loading,
  note,
  now,
  onAnnounce,
  index,
  allWords = "ознакомились все",
}: {
  pin: DayPin | null;
  /** today's other announcements, waiting or gone */
  more: number;
  /** the people working now; not read yet — the count alone, never «3 из 0». A head's — his branch (D-245) */
  team: readonly TeamPerson[] | null;
  /** everybody counted has read it: a head's card says «в отделе ознакомились все» (D-245) */
  allWords?: string;
  director: boolean;
  loading: boolean;
  /** the block's failure or staleness, said by the screen */
  note: ReactNode;
  now: Date;
  onAnnounce: () => void;
  index: number;
}) {
  // «Объявить»: each press plays two arcs out of the megaphone, once
  const [arcs, setArcs] = useState(0);
  return (
    <Card ink="pen" index={index} testId="home-ether">
      <Head icon={Megaphone} sign="ether" title="Эфир" href="/desk/ether">
        {director ? (
          <Ghost
            icon={Megaphone}
            pen
            arcs={arcs}
            onPress={() => {
              setArcs((n) => n + 1);
              onAnnounce();
            }}
            title="Строка поручения начнётся со слова «всем»"
            testId="home-ether-announce"
          >
            Объявить
          </Ghost>
        ) : null}
      </Head>
      {note}
      {loading ? <RowsBone rows={2} height={34} /> : <Pinned pin={pin} team={team} now={now} allWords={allWords} />}
      {more > 0 && !loading ? (
        <Link href="/desk/ether" prefetch={false} className="day-more desk-focus" data-testid="home-ether-more">
          ещё {more} {pluralRu(more, ["объявление", "объявления", "объявлений"])} сегодня
          <ChevronRight size={14} aria-hidden />
        </Link>
      ) : null}
    </Card>
  );
}

/**
 * Mounted once the announcements are in: what stands then is the first paint and stays still; an
 * announcement that comes later unfolds, a new one in its place lights once.
 */
function Pinned({ pin, team, now, allWords }: { pin: DayPin | null; team: readonly TeamPerson[] | null; now: Date; allWords: string }) {
  const fresh = useArrivals(useMemo(() => (pin ? [pin.item.id] : []), [pin]));

  const reach = pin && team ? reachOf(pin.item.acks, team) : null;
  const held = Boolean(pin?.until);
  const seen = reach ? reach.seen : (pin?.item.acks.length ?? 0);
  const of = reach && reach.of > 0 ? reach.of : null;
  const all = !held && of !== null && seen >= of;
  const missing = held || !reach ? [] : reach.missing;

  return (
    <AnimatePresence initial={false}>
      {pin ? (
        <motion.div key="pin" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1, transition: UNFOLD }} exit={{ height: 0, opacity: 0, transition: FOLD }} style={{ overflow: "hidden" }}>
          <Link
            key={pin.item.id}
            href={`/desk/ether?id=${encodeURIComponent(pin.item.id)}`}
            prefetch={false}
            className="day-air"
            data-testid="home-ether-row"
            data-held={held ? "" : undefined}
            data-all={all ? "" : undefined}
            data-fresh={fresh.has(pin.item.id) ? "" : undefined}
          >
            <ReachDial seen={seen} of={of} held={held} />
            <span className="day-air-body">
              <span className="day-air-words" title={pin.item.transcript}>
                {pin.item.transcript}
              </span>
              <span className="day-air-meta">
                <span className="nums">{shortWhen(new Date(pin.item.created_at), now)}</span>
                {held && pin.until ? (
                  <span className="day-air-held" title="Ждёт окна доставки — отправить сейчас можно в «Эфире»">
                    <Clock size={12} strokeWidth={2.5} aria-hidden />
                    уйдёт {humanAqtobe(new Date(pin.until), now)}
                  </span>
                ) : all ? (
                  <span className="day-air-all">{allWords}</span>
                ) : of ? (
                  <span className="nums">
                    ознакомились {seen} из {of}
                  </span>
                ) : (
                  <span className="nums">ознакомились: {seen}</span>
                )}
              </span>
              {missing.length > 0 ? (
                <span className="day-air-wait" title={`Ещё не ознакомились: ${missing.map((person) => shortName(person.full_name)).join(", ")}`} data-testid="home-ether-wait">
                  <span className="day-air-wait-word">ещё нет</span>
                  <span className="day-air-faces">
                    <AnimatePresence initial={false} mode="popLayout">
                      {missing.slice(0, WAIT_FACES).map((person) => (
                        <motion.span
                          key={person.id}
                          layout="position"
                          className="day-air-face"
                          exit={{ scale: 0.3, opacity: 0, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }}
                          transition={{ layout: { type: "spring", stiffness: 520, damping: 42 } }}
                        >
                          <Person id={person.id} name={person.full_name} size={22} />
                        </motion.span>
                      ))}
                    </AnimatePresence>
                    {missing.length > WAIT_FACES ? <span className="day-air-rest nums">+{missing.length - WAIT_FACES}</span> : null}
                  </span>
                </span>
              ) : null}
            </span>
            <ChevronRight size={16} aria-hidden className="day-air-go" />
          </Link>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
