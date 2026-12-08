"use client";

import Link from "next/link";
import { memo, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { FlightTargetProvider } from "@/components/feed/FlightTarget";
import { ReportDueRow } from "@/components/feed/ReportDueRow";
import {
  ActionButton,
  Badge,
  Burst,
  DayRing,
  DeadlineCard,
  Glide,
  GlideList,
  KeyLook,
  Kicker,
  SectionHead,
  StatTile,
  ToneCard,
  useStamps,
  WeekStrip,
  type HomeIconName,
  type KeyStrength,
} from "@/components/home/kit";
import { workNewsTouch } from "@/components/home/kit/feel";
import { useStableActions, useStableCallback } from "@/components/pulse/stable";
import { useEmployeeEvents } from "@/components/pulse/useEmployeeEvents";
import type { EmployeeAction } from "@/components/tasks/list/EmployeeKeys";
import { useEmployeeControls } from "@/components/tasks/list/useEmployeeControls";
import { TimeRequestNote } from "@/components/tasks/TaskNotes";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { humanAqtobe } from "@/lib/ai/time";
import { useRefreshMyDay, useReportDue } from "@/lib/daily-report/queries";
import { startIsoOf } from "@/lib/home/countdown";
import { dayProgress, weekOf, type WeekDay } from "@/lib/home/day";
import { focusCalls, focusOf } from "@/lib/home/focus";
import { groupsOf, nearestDeadline, stageCalls, stageOf, summaryOf, waitingHint, waitingLabel, type HomeStage } from "@/lib/home/stage";
import type { BoardTask } from "@/lib/pulse/board";
import { canDelegate } from "@/lib/tasks/department";
import { bossText } from "@/lib/tasks/issued";
import { isWorking } from "@/lib/tasks/lifecycle";
import { useTaskActions } from "@/lib/tasks/mutations";
import { reviewTitleOf } from "@/lib/tasks/overview";
import type { Me } from "@/lib/tasks/queries";
import { STATUS_LABEL } from "@/lib/tasks/status-text";
import type { Tone } from "@/lib/tasks/tone";

import { WorkBones } from "./HomeBones";
import { OrderCard, OrderKeys } from "./OrderCard";
import { useHomeNow } from "./useHomeNow";
import { useMyOrders } from "./useMyOrders";
import { useNotifications } from "./useNotifications";

/** How long the card a key was tapped on keeps its place and says what the tap did («Принято · в работе», «Сдано · ждёт директора») before the screen moves on. */
const SETTLE_MS = 1_500;
/** How long an order that has left for good says goodbye before its card leaves. */
const FAREWELL_MS = 5_000;
/** The app's bar over the page: a part of the screen scrolled to stands clear of it. */
const UNDER_HEADER = 76;

/** What stands on top as «Главное сейчас»: an order, or the day's report. */
type Hero = { kind: "task"; id: string } | { kind: "report" } | null;

const sameHero = (a: Hero, b: Hero) => a?.kind === b?.kind && (a?.kind === "task" ? a.id : "") === (b?.kind === "task" ? b.id : "");

/** The three parts the orders stand in, as the tiles count them (`summaryOf`, `groupsOf`). */
type Slice = "mine" | "work" | "review";

const SLICE_OF: Record<HomeStage, Slice> = { waiting: "mine", rework: "mine", overdue: "mine", working: "work", soon: "work", review: "review" };

/** The order of the cards drawn among a head's moves (`liftAll`): new, returned, late, the deadline close. */
const UP_RANK: Record<HomeStage, number> = { waiting: 0, rework: 1, overdue: 2, soon: 3, working: 4, review: 4 };

type Farewell = { key: string; title: string; label: string; tone: Tone; icon: HomeIconName };

/**
 * The person's own work as a dashboard block (D-264). From the top: «Главное сейчас» — one deed
 * with one large button (`focusOf`); the numbers of the day — the ring «N из M · сдано на сегодня» and the
 * tiles; the nearest deadline counted down, when it is not the main deed's own — that order's whole
 * card, with its keys and «Нужно больше времени»; the week with its deadlines; then every other
 * order as a card of its stage. An order stands on the screen once: as the main deed, as the
 * deadline card, or in its group — and is counted in one tile: a tile's number is how many cards
 * its part of the screen holds, and a tap on it brings that part up, on this page. What waits for
 * the person's tap is on top and large (D-173).
 *
 * The brand's accent is on one key of the screen — the main deed's. Every other main key wears its
 * card's own colour (`KeyLook`); the deadline card of an order that is late or close has its key
 * filled with that colour.
 *
 * It reads everything itself by `me` — the head's home mounts the same block and gets «Делегировать»
 * and «делает Ерлан · стадия» with it (D-223). Every button is the product's own: one
 * `useEmployeeControls` for the block, so a key means here what it means on «Дела» and on the
 * order's screen. A tap writes at once; the flight, the burst and the rolling numbers play over
 * data already written (principle 1a). Every block is a row of one gliding list keyed by what it
 * holds: an order that changes its place — the main deed taken, the next one coming up — travels
 * there, and nothing under it jumps. `i` — where the block starts in the screen's entrance cascade.
 * `compact` — under a head's dashboard: the orders alone, without the day's numbers and the week
 * (his numbers are the department's).
 *
 * What waits for the person stands over what is merely in hand: the main deed, the numbers, the
 * nearest deadline, the other orders that call («Ещё ждут вас»), then `calls` — the caller's own
 * block of what else waits for an answer (the unread word, an invitation) — and only then the week
 * and the work going in time.
 *
 * `lift` — a head's home shows the deed that waits for his own tap among his moves on top, not
 * down in «Ваши дела»: while the main deed calls (or has just been answered), its card — the same
 * card, with the block's own keys and sheets — is drawn into that node, in the size of a card of
 * the list; the evening's report, when it is the main deed, goes there too. `null` — the node is not
 * there yet: the card waits a frame instead of flashing below. `liftAll` — every order of his own
 * that calls or has its deadline inside a day goes into that node, the main deed first; none of them
 * is repeated below or as the deadline card. `heroKey` — how the main deed's key is drawn there
 * (null — in the accent). `reportLift` — the evening's report is not a main deed of this block: it is
 * a row drawn into that node (`home-report-row`), and nowhere else.
 */
export const MyWork = memo(function MyWork({
  me,
  i = 0,
  compact = false,
  calls = null,
  lift,
  liftAll = false,
  heroKey = null,
  reportLift,
}: {
  me: Me;
  i?: number;
  compact?: boolean;
  calls?: ReactNode;
  lift?: HTMLElement | null;
  liftAll?: boolean;
  heroKey?: KeyStrength | null;
  reportLift?: HTMLElement | null;
}) {
  // «Принял» sends a copy of the card into the «В работе» tile (D-167's flight, a new target)
  const workTile = useRef<HTMLDivElement>(null);
  const [landed, setLanded] = useState(0);
  return (
    <FlightTargetProvider getTarget={() => workTile.current} onLand={() => setLanded((key) => key + 1)}>
      <Work me={me} i={i} compact={compact} calls={calls} lift={lift} liftAll={liftAll} heroKey={heroKey} reportLift={reportLift} workTile={workTile} landed={landed} />
    </FlightTargetProvider>
  );
});

function Work({
  me,
  i,
  compact,
  calls,
  lift,
  liftAll,
  heroKey,
  reportLift,
  workTile,
  landed,
}: {
  me: Me;
  i: number;
  compact: boolean;
  calls: ReactNode;
  lift: HTMLElement | null | undefined;
  liftAll: boolean;
  heroKey: KeyStrength | null;
  reportLift: HTMLElement | null | undefined;
  workTile: RefObject<HTMLDivElement | null>;
  landed: number;
}) {
  const orders = useMyOrders(me);
  const { open, rows, isHead, branch, headWho, delegates } = orders;
  // the minute clock, woken at every deadline too: a card turns «просрочено» with its own figures
  const now = useHomeNow(open);
  const notifications = useNotifications();
  const { stamp, layer } = useStamps();
  const root = useRef<HTMLElement>(null);
  // one identity for the block's life: the cards are memoised
  const actions = useStableActions(useTaskActions(me));
  const report = useReportDue(now);
  const controls = useEmployeeControls({
    actions,
    companyId: me.companyId,
    tasks: open,
    branch: isHead ? branch : null,
    me: me.role === "manager" ? headWho : null,
  });

  // an order taken, handed in or closed changes what today's report holds (D-167): read the day again;
  // and what came from the other side — a new order, a return, the work accepted — is felt once
  // (`kit/feel`): this block is the one place of a home that hears the person's own orders
  const happened = useEmployeeEvents(rows, undefined, me.userId);
  const refreshMyDay = useRefreshMyDay();
  const playedEvent = useRef(0);
  useEffect(() => {
    if (!happened.event || playedEvent.current === happened.key) return;
    playedEvent.current = happened.key;
    refreshMyDay();
    workNewsTouch(happened.event);
  }, [happened, refreshMyDay]);

  // ---- «Главное сейчас» -------------------------------------------------------------------------
  // an order passed down and going in time is somebody else's deed now (D-223): it is not what the
  // head is told to press — unless it calls (came back, or is late), which is his to move again
  const inOwnHands = useMemo(
    () =>
      open.filter((task) => {
        if (!delegates.has(task.id)) return true;
        const stage = stageOf(task, now);
        return stage !== null && stageCalls(stage);
      }),
    [open, delegates, now],
  );
  // with a place of its own for the report (`reportLift`) the report is never this block's main deed
  const asking = reportLift === undefined && report.asking;
  const natural = useMemo(() => focusOf(inOwnHands, now, { asking }), [inOwnHands, now, asking]);
  // the report was the main thing in this visit: handed in, its card stays where the thumb left it —
  // unless an order comes that asks for a tap
  const [reportLed, setReportLed] = useState(false);
  if (natural?.kind === "report" && !reportLed) setReportLed(true);
  const naturalHero: Hero =
    natural?.kind === "report" || (reportLed && report.submitted && report.evening && !focusCalls(natural, now))
      ? { kind: "report" }
      : natural
        ? { kind: "task", id: natural.task.id }
        : null;
  // a main key has just been tapped — «Принял», or «Выполнено» through its sheet: the screen holds
  // still under the thumb for a moment — the card says what the tap did where the key was, the main
  // deed and the deadline card stay the ones they were — then the next deed comes up
  const [held, setHeld] = useState<{ id: string; hero: Hero; deadlineId: string | null; up: boolean } | null>(null);
  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => setHeld(null), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [held]);
  const heldHero = held?.hero ?? null;
  const heldStands = held !== null && (heldHero === null || heldHero.kind !== "task" || open.some((task) => task.id === heldHero.id));
  const hero: Hero = heldStands ? heldHero : naturalHero;
  const heroTask = hero?.kind === "task" ? (open.find((task) => task.id === hero.id) ?? null) : null;
  // what the screen shows now: a tap freezes exactly this (kept as state — the tap's handler and the
  // read that brings a hand-in both need what was on the screen a moment before)
  const [shown, setShown] = useState<{ hero: Hero; deadlineId: string | null; up: readonly string[] }>({ hero: null, deadlineId: null, up: [] });
  const freeze = (id: string) => ({ id, hero: shown.hero, deadlineId: shown.deadlineId, up: shown.up.includes(id) });

  // «Выполнено» opens its sheet; where its card stood is remembered for the answer to the hand-in
  const completing = useRef<{ id: string; card: HTMLElement | null } | null>(null);
  const onAction = useStableCallback((action: EmployeeAction, task: BoardTask, card: HTMLElement | null) => {
    if (action === "accept") setHeld(freeze(task.id));
    if (action === "complete") completing.current = { id: task.id, card };
    controls.press(action, task, card);
  });

  // ---- the numbers ------------------------------------------------------------------------------
  const summary = useMemo(() => summaryOf(open, now), [open, now]);
  // the day and the week count closed orders too: «Мои дела» has them, the board has the freshest taps
  const dayTasks = useMemo(() => [...open, ...(orders.all ?? [])], [open, orders.all]);
  const progress = useMemo(() => dayProgress(dayTasks, now), [dayTasks, now]);
  const week = useMemo(() => weekOf(dayTasks, now), [dayTasks, now]);
  // one more handed in: the ring's tile celebrates it
  const [doneSeen, setDoneSeen] = useState(progress.done);
  const [ringParty, setRingParty] = useState(0);
  if (doneSeen !== progress.done) {
    if (progress.done > doneSeen && orders.all !== undefined) setRingParty((key) => key + 1);
    setDoneSeen(progress.done);
  }

  // ---- a head's home: what is drawn among his moves on top (`lift`) --------------------------------
  // the main deed while it calls; with `liftAll` every order of his own that calls or is close to its
  // deadline, the main deed first. The card just answered stays where it was tapped while its receipt stands.
  const upTasks = useMemo(() => {
    if (lift === undefined) return [];
    const heldUp = heldStands && held?.up ? held.id : null;
    const isUp = (task: BoardTask) => {
      if (task.id === heldUp) return true;
      const stage = stageOf(task, now);
      return stage !== null && (stageCalls(stage) || (liftAll && stage === "soon"));
    };
    const first = heroTask && isUp(heroTask) ? [heroTask] : [];
    if (!liftAll) return first;
    const rank = (task: BoardTask) => (task.id === heldUp ? 0 : UP_RANK[stageOf(task, now) ?? "working"]);
    const others = inOwnHands.filter((task) => task.id !== heroTask?.id && isUp(task)).sort((a, b) => rank(a) - rank(b));
    return [...first, ...others];
  }, [lift, liftAll, heldStands, held, heroTask, inOwnHands, now]);
  const upIds = useMemo(() => upTasks.map((task) => task.id), [upTasks]);

  // ---- the nearest deadline, when it is not the hero's own --------------------------------------
  const nearest = useMemo(() => nearestDeadline(open, now), [open, now]);
  // while a tap is being answered the card stays the one it was: the next deadline does not come up
  // under a thumb only to become the main deed a moment later
  const heldDeadline = heldStands && held?.deadlineId ? (open.find((task) => task.id === held.deadlineId && task.deadline !== null) ?? null) : null;
  const dueNext = heldStands ? heldDeadline : nearest;
  const deadlineTask = dueNext && dueNext.id !== heroTask?.id && !delegates.has(dueNext.id) && !upIds.includes(dueNext.id) ? dueNext : null;
  if (!sameHero(shown.hero, hero) || shown.deadlineId !== (deadlineTask?.id ?? null) || shown.up.join("|") !== upIds.join("|")) {
    setShown({ hero, deadlineId: deadlineTask?.id ?? null, up: upIds });
  }

  // ---- the cards: an order stands once — the hero, the deadline card, or its group ---------------
  const listed = useMemo(() => open.filter((task) => task.id !== heroTask?.id && task.id !== deadlineTask?.id && !upIds.includes(task.id)), [open, heroTask, deadlineTask, upIds]);
  const groups = useMemo(() => groupsOf(listed, now), [listed, now]);
  // on a head's home the deed that calls — or the one just answered there, while its receipt stands —
  // is drawn among his moves on top
  const lifted = heroTask !== null && upIds.includes(heroTask.id);
  // and so is the evening's report while it is the main deed (handed in, it stays there and says so)
  const liftedReport = lift !== undefined && hero?.kind === "report";
  const nothing = !heroTask && !deadlineTask && hero?.kind !== "report" && groups.mine.length + groups.work.length + groups.review.length === 0;
  // a day nothing was asked of has no numbers to show: a row of noughts says nothing (DESIGN §5)
  const numbers = !compact && !(nothing && progress.total === 0);

  // ---- an order that has just left for good says goodbye ----------------------------------------
  const [known, setKnown] = useState<BoardTask[] | undefined>(rows);
  const [farewells, setFarewells] = useState<Farewell[]>([]);
  // work the person has just handed in (their own tap in the sheet «Что сделано?»): answered once
  const [handed, setHanded] = useState<{ id: string; n: number; led: boolean } | null>(null);
  if (known !== rows) {
    if (known && rows) {
      const before = new Map(known.map((task) => [task.id, task]));
      const left: Farewell[] = [];
      for (const task of rows) {
        const was = before.get(task.id);
        if (!was || was.status === task.status) continue;
        if (task.status === "pending_review") {
          // the main deed handed in stays where it was and says so in the keys' place — the family of
          // «Принял»; any other card leaves for «На проверке», and a stamp stands where it stood
          const led = shown.hero?.kind === "task" && shown.hero.id === task.id;
          if (led) setHeld(freeze(task.id));
          setHanded({ id: task.id, n: (handed?.n ?? 0) + 1, led });
        }
        if (task.status === "done") left.push({ key: `${task.id}:done`, title: task.title, label: STATUS_LABEL.done, tone: "gold", icon: "medal" });
        if (task.status === "revoked") left.push({ key: `${task.id}:revoked`, title: task.title, label: bossText(STATUS_LABEL.revoked, task), tone: "muted", icon: "x" });
      }
      if (left.length > 0) setFarewells((current) => [...current.filter((item) => !left.some((next) => next.key === item.key)), ...left]);
    }
    setKnown(rows);
  }
  // the stamp over the card that left: drawn over data already written, it holds nothing back
  // (principle 1a) and gives the hand and the ear nothing of its own — the tap was answered (`kit/feel`)
  useEffect(() => {
    if (!handed) return;
    const from = completing.current;
    completing.current = null;
    // only a hand-in pressed here is answered; one that came from another phone is plain news
    if (handed.led || from?.id !== handed.id) return;
    // the deadline card's own box is gone by now — the order is a card of its group, still where it stood
    const node = from.card?.isConnected ? from.card : (root.current?.querySelector<HTMLElement>(`[data-task="${handed.id}"]`) ?? null);
    if (node) stamp({ icon: "checks", tone: "ok" }, node);
  }, [handed, stamp]);
  const farewellKeys = farewells.map((item) => item.key).join("|");
  useEffect(() => {
    if (!farewellKeys) return;
    const timer = setTimeout(() => setFarewells([]), FAREWELL_MS);
    return () => clearTimeout(timer);
  }, [farewellKeys]);

  const delegableOf = (task: BoardTask) => isHead && canDelegate(task, headWho, branch.size > 0, delegates.has(task.id));
  const hrefOfDay = (day: WeekDay) => (day.dots.length === 1 ? `/tasks/${day.dots[0].id}` : "/tasks");

  // ---- a tile brings up its part of this page ---------------------------------------------------
  // the head of that part; with none — its first card in the list, then the deadline card, then the
  // main deed. The part scrolls under the app's bar and blinks once, so the tap is answered even
  // when the part is on the screen already.
  const goTo = useStableCallback((slice: Slice) => {
    const page = root.current;
    if (!page) return;
    const cards = [...page.querySelectorAll<HTMLElement>("[data-task][data-stage]")].filter((card) => SLICE_OF[card.dataset.stage as HomeStage] === slice);
    const inList = (id: string) => cards.find((card) => card.dataset.testid === id);
    const target = page.querySelector<HTMLElement>(`[data-slice-head="${slice}"]`) ?? inList("home-order") ?? inList("home-deadline-order") ?? cards[0];
    if (!target) return;
    window.scrollTo({ top: Math.max(0, target.getBoundingClientRect().top + window.scrollY - UNDER_HEADER), behavior: "smooth" });
    target.animate([{ opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }], { duration: 520, delay: 160, easing: "ease-out" });
  });
  const toMine = useStableCallback(() => goTo("mine"));
  const toWork = useStableCallback(() => goTo("work"));
  const toReview = useStableCallback(() => goTo("review"));
  // the ring counts what today asks for: its tap brings up what is still to do
  const toDay = useStableCallback(() => goTo(summary.mine > 0 ? "mine" : summary.work > 0 ? "work" : "review"));

  // ---- the accent is one key's -------------------------------------------------------------------
  // the main deed's; with no main deed — the first card that calls. The rest are drawn in their card's colour.
  const accentFree = !heroTask && hero?.kind !== "report";
  const accentId = accentFree ? (deadlineTask && stageCalls(stageOf(deadlineTask, now) ?? "working") ? deadlineTask.id : (groups.mine[0]?.id ?? null)) : null;
  const keyLookOf = (task: BoardTask): KeyStrength | null => (task.id === heroTask?.id ? heroKey : task.id === accentId ? null : "tonal");

  if (orders.loading) return <WorkBones />;
  if (orders.failed) {
    return (
      <section data-testid="home-my-work" data-state="failed">
        <ToneCard tone="muted" weight="quiet" className="flex flex-col items-center gap-3 px-5 py-7 text-center">
          <Badge icon="signalOff" tone="muted" look="still" size={48} />
          <p className="text-[16px] font-semibold leading-[22px]">Не получилось загрузить дела</p>
          <ActionButton size="md" variant="secondary" block={false} onClick={orders.retry}>
            Повторить
          </ActionButton>
        </ToneCard>
      </section>
    );
  }

  const card = (task: BoardTask, isHero = false) => (
    <OrderCard
      task={task}
      now={now}
      onAction={onAction}
      hero={isHero}
      settled={held?.id === task.id && task.status !== "sent"}
      delegable={delegableOf(task)}
      delegate={delegates.get(task.id) ?? null}
      keyLook={isHero ? null : keyLookOf(task)}
    />
  );
  // the evening's report as the main deed; among a head's moves it stands without the «Главное сейчас» line
  const reportCard = (main: boolean) => (
    <ToneCard tone={report.submitted ? "ok" : "warn"} weight="loud" sweep={!report.submitted} className="p-4" testId={main ? "home-focus" : "home-report-call"} stage="report">
      {main ? (
        <Kicker live tone={report.submitted ? "ok" : "warn"} className="mb-2">
          <span className="text-muted">Главное сейчас</span>
        </Kicker>
      ) : null}
      <ReportDueRow now={now} big />
    </ToneCard>
  );
  // the places of the first screen's blocks in the entrance cascade
  let step = i;

  return (
    <section ref={root} className="flex flex-col gap-3" data-testid="home-my-work" data-user={me.userId} data-hero={hero?.kind === "task" ? hero.id : (hero?.kind ?? "")}>
      <GlideList>
        {/* gone for good a moment ago: said once, over everything, and it leaves by itself */}
        {farewells.map((item) => (
          <Glide key={item.key} testId="home-farewell">
            <ToneCard tone={item.tone} weight="loud" className="flex items-center gap-3 p-4">
              <span className="relative">
                <Badge icon={item.icon} tone={item.tone} size={44} />
                {item.tone === "gold" ? <Burst playKey={1} tone="gold" /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[15px] font-bold leading-5" style={{ color: "var(--tone)" }}>
                  {item.label}
                </span>
                <span className="block truncate font-display text-[17px] font-bold leading-[22px] text-text">{item.title}</span>
              </span>
            </ToneCard>
          </Glide>
        ))}

        {/* «Главное сейчас»: one deed, one large button */}
        {lifted || liftedReport ? null : heroTask ? (
          <Glide key={heroTask.id} i={step++}>
            {card(heroTask, true)}
          </Glide>
        ) : hero?.kind === "report" ? (
          <Glide key="report" i={step++}>
            {reportCard(true)}
          </Glide>
        ) : nothing ? (
          // nothing in hand: the calm word stands where the main deed would — calm is a good sign, in green
          <Glide key="empty" i={step++}>
            <ToneCard tone="ok" weight="quiet" className="flex items-center gap-3.5 p-4" testId="home-empty">
              <Badge icon="calm" tone="ok" look="hollow" size={48} />
              <p className="min-w-0 flex-1 font-display text-[19px] font-bold leading-[25px] tracking-[-0.01em] text-text">
                {/* the one empty phrase of the product (DESIGN §5), on two lines: neither ends with a period */}
                Дел нет
                {/* «я позову» is a push: with none reaching this phone the card says what makes it true */}
                <span className="block text-[15px] font-medium leading-[21px] tracking-normal text-muted" data-testid="home-empty-promise">
                  {notifications === "off" ? "Уведомления не включены — новое увидите здесь" : "Придёт задача — я позову"}
                </span>
              </p>
            </ToneCard>
          </Glide>
        ) : null}

        {/* the numbers of the day: the ring and the three counts */}
        {numbers ? (
          <Glide key="numbers" i={step++}>
            <div className="grid grid-cols-[minmax(0,124fr)_minmax(0,225fr)] gap-3" data-testid="home-numbers">
              <div className="relative grid">
                {/* the ring is pressed like the tiles beside it: it brings up what today still asks for */}
                <button type="button" onClick={toDay} className="relative grid text-left transition-transform duration-[120ms] ease-out active:scale-[0.97]" data-testid="home-ring-go">
                  <ToneCard tone={progress.done > 0 ? "ok" : "muted"} weight="quiet" className="flex items-center justify-center px-2 py-2.5">
                    <DayRing progress={progress} size={84} i={step} />
                  </ToneCard>
                  <HapticSwitch />
                </button>
                <Burst playKey={ringParty} tone="ok" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 grid">
                  <StatTile
                    icon="inbox"
                    value={summary.mine}
                    label={waitingLabel(summary.mine)}
                    tone={summary.overdue > 0 ? "danger" : "warn"}
                    calls
                    wide
                    // a deadline inside a day is not «ничего не ждёт ✓»: the tile then only says nothing new has come
                    zero={summary.soon > 0 ? "plain" : "good"}
                    hint={waitingHint(summary)}
                    onPress={summary.mine > 0 ? toMine : undefined}
                    testId="home-tile-mine"
                  />
                </div>
                <div ref={workTile} className="relative grid">
                  <StatTile icon="work" value={summary.work} label="В работе" tone="ok" onPress={summary.work > 0 ? toWork : undefined} testId="home-tile-work" />
                  <Burst playKey={landed} tone="ok" />
                </div>
                <div className="grid">
                  {/* handed in waits for the other side: grey on the holder's screen (DESIGN §7, `employeeScreen`) */}
                  <StatTile icon="review" value={summary.review} label="На проверке" tone="muted" onPress={summary.review > 0 ? toReview : undefined} testId="home-tile-review" />
                </div>
              </div>
            </div>
          </Glide>
        ) : null}

        {/* the nearest deadline, when it is not the main deed's own: that order's whole card */}
        {deadlineTask ? (
          <Glide key={deadlineTask.id} i={step++}>
            <NearestDeadline
              task={deadlineTask}
              now={now}
              onAction={onAction}
              settled={held?.id === deadlineTask.id && deadlineTask.status !== "sent"}
              delegable={delegableOf(deadlineTask)}
            />
          </Glide>
        ) : null}

        {/* the other orders that wait for a tap stand over everything quiet; every order is keyed by
            itself, so a card that changes its group — or becomes the main deed — glides there */}
        {groups.mine.length > 0 ? (
          <Glide key="head-mine" i={step}>
            <div data-slice-head="mine">
              <SectionHead title={groups.mine.length < summary.mine ? "Ещё ждут вас" : "Ждут вас"} count={groups.mine.length} tone={groups.mine.some((task) => stageOf(task, now) === "overdue") ? "danger" : "warn"} />
            </div>
          </Glide>
        ) : null}
        {groups.mine.map((task) => (
          <Glide key={task.id} i={step}>
            {card(task)}
          </Glide>
        ))}
        {/* what else waits for an answer — the caller's block; it has no box of its own */}
        {calls ? (
          <div key="calls" className="contents">
            {calls}
          </div>
        ) : null}

        {/* the week from Monday: the deadlines on their days */}
        {compact ? null : (
          <Glide key="week" i={step++}>
            <ToneCard tone="muted" weight="quiet" className="px-1.5 py-1">
              <WeekStrip days={week} hrefOf={hrefOfDay} />
            </ToneCard>
          </Glide>
        )}

        {/* the evening's report under the week, when the main deed is an order (D-167) */}
        {report.evening && hero?.kind !== "report" && reportLift === undefined ? (
          <Glide key="report-evening" i={step++}>
            {/* its main key is not the screen's one: drawn in the row's own colour */}
            <KeyLook look="tonal" tone="accent" className="empty:hidden">
              <div className="empty:hidden" data-testid="home-report-evening">
                <ReportDueRow now={now} />
              </div>
            </KeyLook>
          </Glide>
        ) : null}

        {groups.work.length > 0 ? (
          <Glide key="head-work" i={step}>
            <div data-slice-head="work">
              <SectionHead title={groups.work.length < summary.work ? "Ещё в работе" : "В работе"} count={groups.work.length} />
            </div>
          </Glide>
        ) : null}
        {groups.work.map((task) => (
          <Glide key={task.id} i={step}>
            {card(task)}
          </Glide>
        ))}
        {/* the work going in time, then what is handed in — a department's work is checked by its head (D-222),
            and the section names nobody when its cards are checked by both (`reviewTitleOf`, the words of «Дела») */}
        {groups.review.length > 0 ? (
          <Glide key="head-review" i={step}>
            <div data-slice-head="review">
              <SectionHead title={reviewTitleOf(groups.review)} count={groups.review.length} />
            </div>
          </Glide>
        ) : null}
        {groups.review.map((task) => (
          <Glide key={task.id} i={step}>
            {card(task)}
          </Glide>
        ))}

        {/* the whole list, the closed ones too, lives on its own tab */}
        {nothing ? null : (
          <Glide key="all" i={step}>
            <Link href="/tasks" className="relative flex min-h-[44px] items-center self-start px-1 text-[15px] leading-5 text-muted" data-testid="home-all-tasks">
              Все дела ›
              <HapticSwitch />
            </Link>
          </Glide>
        )}
      </GlideList>

      {/* the same card with the same keys, drawn among the head's moves on top (`lift`) */}
      {lift
        ? createPortal(
            <GlideList>
              {upTasks.length > 0 ? (
                upTasks.map((task) => (
                  <Glide key={task.id} testId="home-lifted">
                    {card(task)}
                  </Glide>
                ))
              ) : liftedReport ? (
                <Glide key="report" testId="home-lifted">
                  {reportCard(false)}
                </Glide>
              ) : null}
            </GlideList>,
            lift,
          )
        : null}

      {/* the evening's report as a row in the caller's own place (`reportLift`) */}
      {reportLift && report.evening
        ? createPortal(
            <KeyLook look="tonal" tone="accent" className="empty:hidden">
              <div className="empty:hidden" data-testid="home-report-row">
                <ReportDueRow now={now} />
              </div>
            </KeyLook>,
            reportLift,
          )
        : null}

      {controls.sheets}
      {layer}
    </section>
  );
}

const DEADLINE_LOOK: Record<HomeStage, { label: string; icon: HomeIconName }> = {
  overdue: { label: "Просрочено", icon: "alarm" },
  soon: { label: "Срок близко", icon: "flame" },
  working: { label: "Ближайший срок", icon: "clock" },
  waiting: { label: "Ближайший срок", icon: "clock" },
  rework: { label: "Ближайший срок", icon: "clock" },
  review: { label: "Ближайший срок", icon: "clock" },
};

/**
 * The deadline that comes first among what is still in the person's hands, counted down (D-264) —
 * the whole card of that order: the clock and the bar of the time left, the order's own keys under
 * them and «Нужно больше времени» — the same sheet the deadline's capsule opens on the order's own
 * screen (`CantSheet timeOnly`, D-187), through the block's one `press`. The order is not repeated
 * in its group below. Late or close, its main key is filled with the card's colour — the one strong
 * key of the screen besides the main deed's.
 */
const NearestDeadline = memo(function NearestDeadline({
  task,
  now,
  onAction,
  settled,
  delegable,
}: {
  task: BoardTask;
  now: Date;
  onAction: (action: EmployeeAction, task: BoardTask, card: HTMLElement | null) => void;
  settled: boolean;
  delegable: boolean;
}) {
  const card = useRef<HTMLDivElement>(null);
  const stage = stageOf(task, now) ?? "working";
  const due = new Date(task.deadline!);
  const left = due.getTime() - now.getTime();
  const late = left < 0;
  const close = !late && left < 24 * 3_600_000;
  const look = late ? DEADLINE_LOOK.overdue : close ? DEADLINE_LOOK.soon : DEADLINE_LOOK[stage];
  const tone: Tone = late ? "danger" : close || stage === "waiting" || stage === "rework" ? "warn" : "ok";
  const request = task.time_request && isWorking(task.status) ? task.time_request : null;
  // late or close, the card's own key is filled with its colour; a new order further out gets a tinted one
  const keyLook: KeyStrength | null = late || close ? "strong" : stage === "waiting" ? "tonal" : null;
  // a deadline moved from the other side: the card flashes once
  const [seen, setSeen] = useState(task.deadline);
  const [flash, setFlash] = useState(0);
  if (seen !== task.deadline) {
    setSeen(task.deadline);
    setFlash((key) => key + 1);
  }
  return (
    <div ref={card} data-testid="home-deadline-order" data-task={task.id} data-stage={stage}>
      <DeadlineCard
        tone={tone}
        icon={look.icon}
        label={look.label}
        title={task.title}
        href={`/tasks/${task.id}`}
        deadlineIso={task.deadline!}
        startIso={startIsoOf(task)}
        dueCaption={humanAqtobe(due, now)}
        startCaption={`выдана ${humanAqtobe(new Date(startIsoOf(task)), now)}`}
        loud={late || close}
        late={late}
        flashKey={flash}
        action={
          <>
            {request ? <TimeRequestNote proposed={request.proposed} now={now} boss={task} /> : null}
            <OrderKeys
              task={task}
              size={stage === "waiting" ? "lg" : "md"}
              settled={settled}
              delegable={delegable}
              timeDoor={isWorking(task.status) && task.status !== "sent" && !request}
              timeDoorTestId="home-more-time"
              look={keyLook}
              tone={tone}
              onPress={(action) => onAction(action, task, card.current)}
            />
          </>
        }
      />
    </div>
  );
});
