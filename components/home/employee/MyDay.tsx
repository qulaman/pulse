"use client";

import { memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { EventRow } from "@/components/calendar/CalendarList";
import { MessageRow } from "@/components/feed/MessageRow";
import { ReportDueRow } from "@/components/feed/ReportDueRow";
import { Follow, LineRow, Rise, SectionHead, StatTile } from "@/components/home/kit";
import { QuietEventSheet, QuietThreadSheet, useHomeThread } from "@/components/pulse/home/stage";
import { PointsFlight } from "@/components/pulse/PointsFlight";
import { useStableActions } from "@/components/pulse/stable";
import { SetupEntry } from "@/components/setup/SetupEntry";
import { SetupLaunch } from "@/components/setup/SetupLaunch";
import { nextEvent } from "@/lib/calendar/agenda";
import { pendingInvites } from "@/lib/calendar/invites";
import { useCalendar, type CalendarEvent } from "@/lib/calendar/queries";
import { useReportDue } from "@/lib/daily-report/queries";
import { useBalance, usePointsArrival, usePointsEnabled } from "@/lib/points/queries";
import { hasUnread } from "@/lib/pulse/board";
import { onTimeStreak } from "@/lib/pulse/employee";
import { bossTextOf } from "@/lib/tasks/issued";
import { useTaskActions } from "@/lib/tasks/mutations";
import type { Me } from "@/lib/tasks/queries";
import { pluralRu } from "@/lib/tasks/status-text";
import { POINTS_FORMS } from "@/lib/text/plural";
import { useNow } from "@/lib/useNow";

import styles from "./home.module.css";
import { useMyOrders } from "./useMyOrders";

/** How long «+5 очков» stands by the points tile. */
const PILL_MS = 4_000;
/** The meetings the block shows: every invitation waiting for an answer comes first, then the next one. */
const MEETINGS_MAX = 3;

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
          <SectionHead title={bossTextOf("Слово директора", unread)} count={unread.length} tone="warn" />
          {unread.map((task) => (
            <MessageRow
              key={task.id}
              task={task}
              companyId={companyId}
              meId={meId}
              actions={actions}
              onRead={(seq) => actions.markRead({ taskId: task.id, companyId, seq })}
              onOpen={() => openThread(task)}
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
 */
const DayMeetings = memo(function DayMeetings({ me, i = 0, when = "always" }: { me: Me; i?: number; when?: "always" | "invited" | "settled" }) {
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
  return (
    <>
      {here && meetings.length > 0 ? (
        <Rise i={i} className="flex flex-col gap-2" testId="home-meetings">
          <SectionHead title="Встречи" count={invites.length} tone="warn" href="/calendar" link="Календарь" />
          {meetings.map((event) => (
            <EventRow key={event.id} event={event} now={now} meId={meId} onOpen={setOpenEvent} />
          ))}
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
 */
export const MyDay = memo(function MyDay({ me, i = 0, part = "all", setup = true }: { me: Me; i?: number; part?: "all" | "rest"; setup?: boolean }) {
  const meId = me.userId;
  const now = useNow();
  const orders = useMyOrders(me);

  // through the day the report is a quiet line here; in the evening it stands with the work
  const report = useReportDue(now);

  // points, behind the company's switch (D-40): the balance is the sum of the transactions (principle 4)
  const pointsEnabled = usePointsEnabled().data === true;
  const balance = useBalance(pointsEnabled ? meId : undefined);
  const streak = useMemo(() => onTimeStreak(orders.all ?? []), [orders.all]);
  const arrival = usePointsArrival(meId, pointsEnabled);
  // «+N» by the tile for a few seconds; its copy flies into the counter under the name (D-165)
  const [pill, setPill] = useState<{ key: number; text: string } | null>(null);
  const [arrivalSeen, setArrivalSeen] = useState(arrival.key);
  if (arrivalSeen !== arrival.key) {
    setArrivalSeen(arrival.key);
    if (arrival.amount > 0) setPill({ key: arrival.key, text: `+${arrival.amount} ${pluralRu(arrival.amount, POINTS_FORMS)}` });
  }
  const pillKey = pill?.key ?? 0;
  useEffect(() => {
    if (!pillKey) return;
    const timer = setTimeout(() => setPill(null), PILL_MS);
    return () => clearTimeout(timer);
  }, [pillKey]);

  return (
    <section className="flex flex-col gap-3" data-testid="home-my-day" data-user={meId}>
      {part === "all" ? <DayWords me={me} i={i} /> : null}
      <DayMeetings me={me} i={i + 1} when={part === "all" ? "always" : "settled"} />

      {!report.evening ? (
        <Follow className="empty:hidden" testId="home-report-day">
          <ReportDueRow now={now} />
        </Follow>
      ) : null}

      {pointsEnabled ? (
        <Rise i={i + 2} className="grid grid-cols-2 gap-3" testId="home-points">
          <div className="relative grid">
            <StatTile icon="coin" value={balance.data ?? 0} label={pluralRu(balance.data ?? 0, POINTS_FORMS)} tone="gold" href="/shop" testId="home-tile-points" />
            {pill ? (
              <div className="pointer-events-none absolute -top-3 right-3 flex" data-testid="face-pill">
                <span
                  key={pill.key}
                  className={`${styles.pill} nums rounded-full px-3 py-1 text-[14px] font-semibold leading-5`}
                  style={{ background: "color-mix(in srgb, var(--gold) 22%, var(--surface))", color: "var(--gold)" }}
                >
                  {pill.text}
                </span>
              </div>
            ) : null}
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
          <SetupEntry from="feed" />
        </Follow>
      ) : null}
      <SetupLaunch />
    </section>
  );
});
