"use client";

import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { EventRow } from "@/components/calendar/CalendarList";
import { MessageRow } from "@/components/feed/MessageRow";
import { ReportDueRow } from "@/components/feed/ReportDueRow";
import { holdPoints } from "@/components/HeaderPoints";
import { Fold, Follow, HomeIcon, LineRow, Rise, SectionHead, StatTile } from "@/components/home/kit";
import kit from "@/components/home/kit/kit.module.css";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { hmAt } from "@/lib/datetime/calendar";
import { QuietEventSheet, QuietThreadSheet, useHomeThread } from "@/components/pulse/home/stage";
import { PointsFlight } from "@/components/pulse/PointsFlight";
import { useStableActions } from "@/components/pulse/stable";
import { SetupEntry } from "@/components/setup/SetupEntry";
import { SetupLaunch } from "@/components/setup/SetupLaunch";
import { humanAqtobe } from "@/lib/ai/time";
import { nextEvent } from "@/lib/calendar/agenda";
import { pendingInvites } from "@/lib/calendar/invites";
import { useCalendar, type CalendarEvent } from "@/lib/calendar/queries";
import { useReportDue } from "@/lib/daily-report/queries";
import { useBalance, usePointsArrival, usePointsEnabled } from "@/lib/points/queries";
import { hasUnread } from "@/lib/pulse/board";
import { onTimeStreak, unreadTitle } from "@/lib/pulse/employee";
import { useTaskActions } from "@/lib/tasks/mutations";
import type { Me } from "@/lib/tasks/queries";
import { pluralRu } from "@/lib/tasks/status-text";
import { POINTS_FORMS } from "@/lib/text/plural";
import { useNow } from "@/lib/useNow";

import { useArrival, useRingSlot } from "./dayPoints";
import styles from "./home.module.css";
import { useMyOrders } from "./useMyOrders";

/** How long «+5 очков» stands by the points tile. */
const PILL_MS = 1_400;
/** From the arrival of points to the landing of «+N» in the header's counter: the pill's beat and the flight of its copy (`PointsFlight`). The counter's figure waits this long and rolls as the copy lands. */
const LANDS_AFTER_MS = 350 + 650 - 60;
/** The meetings the block shows: every invitation waiting for an answer comes first, then the next one. */
const MEETINGS_MAX = 3;

/** The day of a meeting before its hour, as a hint says it: nothing for today, «завтра », «пт ». */
function humanDay(at: Date, now: Date): string {
  const said = humanAqtobe(at, now);
  const day = said.slice(0, said.lastIndexOf(" ") + 1);
  return day === "сегодня " ? "" : day;
}

/** The meetings of the home: what waits for an answer, then what comes next; one declined is not «the next» (D-167). */
function useMeetings(meId: string, now: Date) {
  const calendar = useCalendar();
  const events = useMemo(() => calendar.data ?? [], [calendar.data]);
  const invites = useMemo(() => pendingInvites(events, meId, now), [events, meId, now]);
  const meetings = useMemo(() => {
    const attending = events.filter((event) => event.participants?.find((person) => person.user_id === meId)?.status !== "declined");
    const next = nextEvent(attending, now);
    const shown = [...invites];
    if (next && !shown.some((event) => event.id === next.id)) shown.push(next);
    return shown.sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, MEETINGS_MAX);
  }, [events, invites, meId, now]);
  return { invites, meetings };
}

/**
 * The word of whoever runs an order, not read yet (D-264): read it, answer it — here, without
 * opening the order. A department's word is its head's (D-222). Holds no room with nothing unread.
 */
const DayWords = memo(function DayWords({ me, i = 0 }: { me: Me; i?: number }) {
  const meId = me.userId;
  const companyId = me.companyId;
  const orders = useMyOrders(me);
  const actions = useStableActions(useTaskActions(me));
  const { thread, openThread, closeThread } = useHomeThread();
  const unread = useMemo(() => orders.open.filter((task) => hasUnread(task, meId)), [orders.open, meId]);
  return (
    <>
      {unread.length > 0 ? (
        <Rise i={i} className="flex flex-col gap-3" testId="home-words">
          {/* «Слово директора / руководителя» only over the word of whoever gave each order; anybody else's — «Новые сообщения» */}
          <SectionHead title={unreadTitle(unread, meId)} count={unread.length} tone="warn" />
          {unread.map((task) => (
            <MessageRow
              key={task.id}
              task={task}
              companyId={companyId}
              meId={meId}
              actions={actions}
              onRead={(seq) => actions.markRead({ taskId: task.id, companyId, seq })}
              onOpen={() => openThread(task)}
              roomy
            />
          ))}
        </Rise>
      ) : null}
      <QuietThreadSheet
        open={Boolean(thread)}
        onClose={closeThread}
        taskId={thread?.id ?? null}
        title={thread?.title ?? ""}
        companyId={companyId}
        userId={meId || undefined}
        actions={actions}
        boss={thread}
      />
    </>
  );
});

/**
 * Whether the meetings stand among what calls in this visit. Two parts of the home draw the block
 * (`invited` on top, `settled` below) and it stands once: the top part takes it with the first
 * invitation and keeps it till the screen is left — answered, the row stays under the thumb and says
 * so, it does not jump a screen down.
 */
const onTop = {
  held: false,
  listeners: new Set<() => void>(),
  subscribe(listener: () => void) {
    onTop.listeners.add(listener);
    return () => void onTop.listeners.delete(listener);
  },
  set(held: boolean) {
    if (onTop.held === held) return;
    onTop.held = held;
    for (const listener of onTop.listeners) listener();
  },
};
const readOnTop = () => onTop.held;
const neverOnTop = () => false;

/**
 * The meetings of the home (D-264): the invitations that wait for «Буду / Не смогу» and the next
 * meeting. `when` — which part of the home this one stands in: `invited` shows the block from the
 * moment an invitation waits for an answer (it is then one of the things that call) and for the rest
 * of the visit, `settled` — only while the top part does not hold it; `always` — whenever there is a
 * meeting. Between the two parts the block stands once.
 *
 * `fold` — the home folds what does not wait for a tap (its name in the homes' memory): meetings
 * with no invitation among them stand as one row «Встречи · N» with the next one's hour and name as
 * its hint, and open in place. A day with no order at all opens them by itself — the meeting is
 * then what the day holds. An invitation is never folded: it waits for «Буду / Не смогу».
 */
const DayMeetings = memo(function DayMeetings({ me, i = 0, when = "always", fold, idle = false }: { me: Me; i?: number; when?: "always" | "invited" | "settled"; fold?: string; idle?: boolean }) {
  const meId = me.userId;
  const now = useNow();
  const { invites, meetings } = useMeetings(meId, now);
  const [openEvent, setOpenEvent] = useState<CalendarEvent | null>(null);
  const closeEvent = useCallback(() => setOpenEvent(null), []);
  const held = useSyncExternalStore(onTop.subscribe, readOnTop, neverOnTop);
  const invited = invites.length > 0;
  useEffect(() => {
    if (when === "invited" && invited) onTop.set(true);
  }, [when, invited]);
  // the top part leaves with the screen: the next visit decides anew
  useEffect(() => (when === "invited" ? () => onTop.set(false) : undefined), [when]);
  const here = when === "always" || (when === "invited") === (invited || held);
  const rows = meetings.map((event) => <EventRow key={event.id} event={event} now={now} meId={meId} onOpen={setOpenEvent} />);
  const next = meetings[0];
  return (
    <>
      {here && next && fold !== undefined && !invited && !held ? (
        <Rise i={i} testId="home-meetings">
          <Fold
            id={`${fold}:meetings`}
            defaultOpen={idle}
            icon="calendar"
            tone="muted"
            look="still"
            title="Встречи"
            count={meetings.length}
            hint={`${humanDay(new Date(next.starts_at), now)}${hmAt(new Date(next.starts_at))} · ${next.title}`}
            testId="home-fold-meetings"
            bodyTestId="home-meetings-body"
          >
            <div className="flex flex-col gap-2">
              {rows}
              <Link href="/calendar" prefetch={false} className={`${kit.press} relative flex min-h-[44px] items-center gap-1 self-start px-1 text-[15px] leading-5 text-muted`} data-testid="home-meetings-calendar">
                Календарь
                <HomeIcon name="arrow" size={16} />
                <HapticSwitch />
              </Link>
            </div>
          </Fold>
        </Rise>
      ) : here && meetings.length > 0 ? (
        <Rise i={i} className="flex flex-col gap-2" testId="home-meetings">
          <SectionHead title="Встречи" count={invites.length} tone="warn" href="/calendar" link="Календарь" />
          {rows}
        </Rise>
      ) : null}
      <QuietEventSheet event={openEvent} onClose={closeEvent} meId={meId} isDirector={false} />
    </>
  );
});

/**
 * What of the person's day waits for their answer (D-264): the unread word of whoever runs an order,
 * and the meetings while an invitation waits for «Буду / Не смогу». A home puts it high, with the
 * orders that call — an answer somebody waits for is not left under a long scroll — and mounts
 * `MyDay part="rest"` under the work for everything else. Its blocks are the caller's own flex items
 * (the wrapper has no box), so it holds no room while nothing asks.
 */
export const DayCalls = memo(function DayCalls({ me, i = 0 }: { me: Me; i?: number }) {
  return (
    <div className="contents" data-testid="home-day-calls" data-user={me.userId}>
      <DayWords me={me} i={i} />
      <DayMeetings me={me} i={i + 1} when="invited" />
    </div>
  );
});

/**
 * The rest of the person's day on the home dashboard (D-264), under their work: the director's
 * word not read yet (read it, answer it — here), the meetings that wait for «Буду / Не смогу» and
 * the next one, the day's report while the day is still going (from `ask_from` it stands with the
 * work, on top), the points and the run of «в срок» when the company keeps points, a quiet way to
 * «Эфир» (it has no tab of its own; the calendar has, and is not repeated here), and the phone's
 * own line. Each part holds room only while it has something to show. Reads everything itself by
 * `me` — the head's home mounts the same block. `i` — where the block starts in the screen's
 * entrance cascade.
 *
 * `part="rest"` — the home has put what waits for an answer higher (`DayCalls`): the unread word and
 * the meetings with an invitation in them are not repeated here. `setup={false}` — the home has put
 * the phone's line higher too (no push reaches this phone): it is not drawn here a second time.
 * `fold` — the home folds what does not wait for a tap (`DayMeetings`); without it nothing is folded.
 */
export const MyDay = memo(function MyDay({ me, i = 0, part = "all", setup = true, fold }: { me: Me; i?: number; part?: "all" | "rest"; setup?: boolean; fold?: string }) {
  const meId = me.userId;
  const now = useNow();
  const orders = useMyOrders(me);

  // through the day the report is a quiet line here; in the evening it stands with the work
  const report = useReportDue(now);

  // points, behind the company's switch (D-40): the balance is the sum of the transactions (principle 4)
  const pointsEnabled = usePointsEnabled().data === true;
  const balance = useBalance(pointsEnabled ? meId : undefined);
  const streak = useMemo(() => onTimeStreak(orders.all ?? []), [orders.all]);
  const arrival = useArrival(usePointsArrival(meId, pointsEnabled));
  // «+N» by the tile for a few seconds; its copy flies into the counter under the name (D-165). On a
  // day whose ring is closed the same pill stands at the ring instead (`dayPoints`): the reward of a
  // closed day leaves for the header from the ring
  const ringSlot = useRingSlot();
  const [pill, setPill] = useState<{ key: number; text: string } | null>(null);
  const [arrivalSeen, setArrivalSeen] = useState(arrival.key);
  if (arrivalSeen !== arrival.key) {
    setArrivalSeen(arrival.key);
    if (arrival.amount > 0) setPill({ key: arrival.key, text: `+${arrival.amount} ${pluralRu(arrival.amount, POINTS_FORMS)}` });
  }
  const pillKey = pill?.key ?? 0;
  useEffect(() => {
    if (!pillKey) return;
    holdPoints(LANDS_AFTER_MS);
    const timer = setTimeout(() => setPill(null), PILL_MS);
    return () => clearTimeout(timer);
  }, [pillKey]);

  // one pill wherever it stands: `PointsFlight` finds it by this name
  const pillBody = pill ? (
    <div className="flex" data-testid="face-pill" data-at={ringSlot ? "ring" : "tile"}>
      <span
        key={pill.key}
        className={`${styles.pill} nums whitespace-nowrap rounded-full px-3 py-1 text-[14px] font-semibold leading-5`}
        style={{ background: "color-mix(in srgb, var(--gold) 22%, var(--surface))", color: "var(--gold)" }}
      >
        {pill.text}
      </span>
    </div>
  ) : null;

  return (
    <section className="flex flex-col gap-3" data-testid="home-my-day" data-user={meId}>
      {pillBody && ringSlot ? createPortal(pillBody, ringSlot) : null}
      {part === "all" ? <DayWords me={me} i={i} /> : null}
      <DayMeetings me={me} i={i + 1} when={part === "all" ? "always" : "settled"} fold={fold} idle={orders.open.length === 0} />

      {!report.evening ? (
        <Follow className="empty:hidden" testId="home-report-day">
          <ReportDueRow now={now} />
        </Follow>
      ) : null}

      {/* a day with nothing in hand and nothing earned yet shows no row of noughts (DESIGN §5) */}
      {pointsEnabled && !(orders.open.length === 0 && (balance.data ?? 0) === 0 && streak === 0 && !pill) ? (
        <Rise i={i + 2} className="grid grid-cols-2 gap-3" testId="home-points">
          <div className="relative grid">
            <StatTile icon="coin" value={balance.data ?? 0} label={pluralRu(balance.data ?? 0, POINTS_FORMS)} tone="gold" href="/shop" testId="home-tile-points" />
            {pill && !ringSlot ? <div className="pointer-events-none absolute -top-3 right-3 flex">{pillBody}</div> : null}
          </div>
          <div className="grid">
            <StatTile icon="streak" value={streak} label="подряд в срок" tone="gold" href="/rating" testId="home-tile-streak" />
          </div>
        </Rise>
      ) : null}
      <PointsFlight arrival={arrival.key} />

      {/* a quiet way further, the kit's one row: «Эфир» has no tab in the bar below */}
      <Rise i={i + 3} className="flex flex-col">
        <LineRow href="/ether" icon="megaphone" look="still" title="Эфир" sub="объявления всем" linkTestId="home-link-ether" />
      </Rise>

      {/* the phone's own line (D-190), and the first sign-in opens «Подключение» once */}
      {setup ? (
        <Follow className="empty:hidden">
          <SetupEntry from="feed" roomy />
        </Follow>
      ) : null}
      <SetupLaunch />
    </section>
  );
});
