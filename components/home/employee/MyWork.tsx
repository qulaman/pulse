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
  FoldRow,
  Glide,
  GlideList,
  KeyLook,
  Kicker,
  RestMark,
  SectionHead,
  StatTile,
  ToneCard,
  turnAttrs,
  useOpen,
  useStamps,
  useTurn,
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
import { dayLeft, dayProgress, weekOf, type DayProgress, type WeekDay } from "@/lib/home/day";
import { focusCalls, focusOf, standingOf, steadyFocus, type Standing } from "@/lib/home/focus";
import { foldHint, openByDefault } from "@/lib/home/fold";
import { groupsOf, nearestDeadline, STAGE_LABEL, stageCalls, stageOf, stageTone, summaryOf, waitingHint, waitingTone, type HomeStage } from "@/lib/home/stage";
import { standsInView } from "@/lib/home/view";
import type { BoardTask } from "@/lib/pulse/board";
import { staysWithDoer } from "@/lib/tasks/chain";
import { canDelegate } from "@/lib/tasks/department";
import { bossText, fromName } from "@/lib/tasks/issued";
import { isWorking } from "@/lib/tasks/lifecycle";
import { useTaskActions } from "@/lib/tasks/mutations";
import { reviewTitleOf } from "@/lib/tasks/overview";
import type { Me } from "@/lib/tasks/queries";
import { STATUS_LABEL } from "@/lib/tasks/status-text";
import { TONE_VAR, type Tone } from "@/lib/tasks/tone";

import { WorkBones } from "./HomeBones";
import { OrderCard, OrderKeys, STAGE_ICON, TimeDoor } from "./OrderCard";
import { OrderRow } from "./OrderRow";
import { OrdersSheet, type OrderSlice } from "./OrdersSheet";
import { cheerDay, setRingSlot } from "./dayPoints";
import { useHomeNow } from "./useHomeNow";
import { useMyOrders } from "./useMyOrders";
import { useNotifications } from "./useNotifications";
import { useVisits } from "./useVisits";

/** How long the card a key was tapped on keeps its place and says what the tap did («Принято · в работе», «Сдано · ждёт директора») before the screen moves on. */
const SETTLE_MS = 1_500;
/** How long after that the page takes to stand — the card folded, what was under it moved up — before the closed day is celebrated. */
const DAY_CLOSE_AFTER_MS = 340;
/** The band of the screen a ring must stand in to be «on view»: under the page's head, over the tab bar. */
const RING_VIEW = { top: 72, bottom: 96 };
/** How long an order that has left for good says goodbye before its card leaves. */
const FAREWELL_MS = 5_000;
/** What stands on top as «Главное сейчас»: an order, or the day's report. */
type Hero = { kind: "task"; id: string } | { kind: "report" } | null;

const sameHero = (a: Hero, b: Hero) => a?.kind === b?.kind && (a?.kind === "task" ? a.id : "") === (b?.kind === "task" ? b.id : "");

const sameStanding = (a: Standing | null, b: Standing | null) =>
  a?.kind === b?.kind && (a?.kind === "task" ? `${a.id}:${a.status}` : "") === (b?.kind === "task" ? `${b.id}:${b.status}` : "");

const NO_IDS: readonly string[] = [];

/** The bar at the foot of the screen: what lies under it is not on the screen. */
const TAB_BAR = "nav[aria-label='Основная навигация']";

/**
 * Whether the «В работе» tile is there to receive the copy of a card taken in hand: on the screen,
 * not scrolled above it and not under the bar at its foot (`standsInView`). Elsewhere the flight is
 * not played — the card's own receipt is the answer.
 */
function tileInView(tile: HTMLElement | null): HTMLElement | null {
  if (!tile) return null;
  const box = tile.getBoundingClientRect();
  const bar = document.querySelector(TAB_BAR)?.getBoundingClientRect();
  return standsInView(box, { top: 0, bottom: bar ? bar.top : window.innerHeight }) ? tile : null;
}

/** The order of the cards drawn among a head's moves (`liftAll`): new, returned, late, the deadline close. */
const UP_RANK: Record<HomeStage, number> = { waiting: 0, rework: 1, overdue: 2, soon: 3, working: 4, review: 4 };

type Farewell = { key: string; title: string; label: string; tone: Tone; icon: HomeIconName };

/**
 * The person's own work as a dashboard block (D-264). From the top: «Главное сейчас» — one deed
 * with one large button (`focusOf`); the numbers of the day — the ring «N из M · сдано на сегодня» and the
 * tiles; the nearest deadline counted down, when it is not the main deed's own — that order's whole
 * card, with its keys and «Нужно больше времени»; the week with its deadlines; then every other
 * order as a card of its stage. An order stands on the screen once: as the main deed, as the
 * deadline card, or in its group — and is counted in one tile: a tile's number is how many orders
 * its part holds, and a tap on it shows exactly those in a sheet, each with its keys
 * (`OrdersSheet`) — the tile is the filter. What waits for the person's tap is on top and large (D-173).
 *
 * The brand's accent is on one key of the screen — the main deed's. Every other main key is one
 * neutral plate whatever the stage (`KeyLook`, `plain`): the sign, the word and the figure of the
 * deadline say the stage, never a key.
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
 * that calls or has its deadline hours away (`SOON_MS`) goes into that node, the main deed first; none of them
 * is repeated below or as the deadline card. `heroKey` — how the main deed's key is drawn there
 * (null — in the accent). `reportLift` — the evening's report is not a main deed of this block: it is
 * a row drawn into that node (`home-report-row`), and nowhere else.
 *
 * `fold` — the home folds what does not wait for the person's tap: the work going in time and the
 * work handed in stand as one large row each («В работе · 3», «На проверке · 1» — `FoldRow`), with a
 * hint of what is inside, and open in place by a tap. The rule is one: what waits for the tap is
 * open, the rest are rows; when nothing waits («Ждут вас» is at nought), the first quiet part is
 * open by itself, so a calm day is not a column of shut rows. The person's own tap on a row stands
 * over the rule for the day and is there in the first frame after «Назад» (`useOpen`); the value of
 * `fold` is the screen's name in that memory («employee»). Without it every group stands open under
 * its head, as on a head's home — he folds the whole block himself.
 *
 * `rest={false}` — nothing is drawn in place: only what goes into `lift` / `reportLift`, and the
 * sheets. A head's home keeps the block alive under its own folded row «Ваши дела» this way; with
 * `rest` back the block's rows mount anew and come in as rows of a list.
 *
 * `plain` — in place the block is the quiet orders alone, as cards of their groups: no «Главное
 * сейчас», no deadline card (the order that would be either is a card of its group), no «Все дела».
 * A head's «Ваши дела» is drawn so; what is lifted on top, the sheets and the receipts are as always.
 *
 * `apart` — orders the screen's owner draws as a block of its own (a head's «Делегировано», D-269):
 * here they are no card of a group, not the main deed, not the deadline card, not lifted on top and
 * not counted by the tiles; and while one of them is open the block never says «Дел нет».
 *
 * On a home that folds (`fold`) the screen has one large card that calls — the main deed's. Every
 * other order that waits for the tap is a compact card under «Ещё ждут вас» with the one key of its
 * stage (`OrderRow`), late work first; a tap on it unfolds it in place. The deadline card is for
 * work in hand whose deadline comes first — an order that calls carries its deadline on its own card.
 *
 * The main deed does not change under the thumb (`steadyFocus`): an order that comes while the screen
 * is looked at stands first under the deed that is there, with «Принял» of its own, and takes its
 * place when that deed is gone — taken, handed in, recalled — or when the person comes back to the screen.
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
  fold,
  rest = true,
  plain = false,
  apart,
}: {
  me: Me;
  i?: number;
  compact?: boolean;
  calls?: ReactNode;
  lift?: HTMLElement | null;
  liftAll?: boolean;
  heroKey?: KeyStrength | null;
  reportLift?: HTMLElement | null;
  fold?: string;
  rest?: boolean;
  plain?: boolean;
  apart?: ReadonlySet<string>;
}) {
  // «Принял» sends a copy of the card into the «В работе» tile (D-167's flight, a new target) —
  // when the tile is on the screen to receive it (`tileInView`)
  const workTile = useRef<HTMLDivElement>(null);
  // the landing is the tile's own news: it redraws the tile's sparks (`Landing`) and nothing of the block
  const landRef = useRef<(() => void) | null>(null);
  return (
    <FlightTargetProvider getTarget={() => tileInView(workTile.current)} onLand={() => landRef.current?.()}>
      <Work me={me} i={i} compact={compact} calls={calls} lift={lift} liftAll={liftAll} heroKey={heroKey} reportLift={reportLift} fold={fold} rest={rest} plain={plain} apart={apart} workTile={workTile} landRef={landRef} />
    </FlightTargetProvider>
  );
});

/**
 * The sparks on «В работе» when the card taken in hand lands in it. It counts the landings itself:
 * one more is drawn by these sparks alone — the block, with every card in it, is not rendered again
 * in the middle of the flight's answer (principle 1a).
 */
function Landing({ landRef }: { landRef: RefObject<(() => void) | null> }) {
  const [landed, setLanded] = useState(0);
  useEffect(() => {
    landRef.current = () => setLanded((key) => key + 1);
    return () => {
      landRef.current = null;
    };
  }, [landRef]);
  return <Burst playKey={landed} tone="ok" />;
}

function Work({
  me,
  i,
  compact,
  calls,
  lift,
  liftAll,
  heroKey,
  reportLift,
  fold,
  rest,
  plain,
  apart,
  workTile,
  landRef,
}: {
  me: Me;
  i: number;
  compact: boolean;
  calls: ReactNode;
  lift: HTMLElement | null | undefined;
  liftAll: boolean;
  heroKey: KeyStrength | null;
  reportLift: HTMLElement | null | undefined;
  fold: string | undefined;
  rest: boolean;
  plain: boolean;
  apart: ReadonlySet<string> | undefined;
  workTile: RefObject<HTMLDivElement | null>;
  landRef: RefObject<(() => void) | null>;
}) {
  const orders = useMyOrders(me);
  const { open, rows, isHead, branch, headWho, delegates } = orders;
  // what this block draws in place: the screen's owner draws `apart` as a block of its own
  const own = useMemo(() => (apart && apart.size > 0 ? open.filter((task) => !apart.has(task.id)) : open), [open, apart]);
  const apartOpen = own.length < open.length;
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
      own.filter((task) => {
        if (!delegates.has(task.id)) return true;
        const stage = stageOf(task, now);
        return stage !== null && stageCalls(stage);
      }),
    [own, delegates, now],
  );
  // with a place of its own for the report (`reportLift`) the report is never this block's main deed
  const asking = reportLift === undefined && report.asking;
  const picked = useMemo(() => focusOf(inOwnHands, now, { asking }), [inOwnHands, now, asking]);
  // the main deed does not change under the thumb (`steadyFocus`): what comes by itself while the
  // screen is looked at — a new order, a return, a deadline that started to burn — waits right under
  // the deed that stands, with a key of its own, and becomes the main deed when that one is gone or
  // the person comes back to the screen. A visit — the screen opened, the tab shown again — reads the
  // screen anew: until the board has been read on it (`reading`), nothing stands yet.
  const visits = useVisits();
  const [settledVisit, setSettledVisit] = useState(-1);
  const [stood, setStood] = useState<Standing | null>(null);
  const reads = settledVisit !== visits;
  if (reads && !orders.reading) setSettledVisit(visits);
  const natural = useMemo(() => steadyFocus(picked, reads ? null : stood, inOwnHands, { asking }), [picked, reads, stood, inOwnHands, asking]);
  const standing = standingOf(natural);
  if (!sameStanding(stood, standing)) setStood(standing);
  // the deed that would be the main one, were nothing standing: it is the first of the cards under it
  const nextUp = picked && picked.kind !== "report" && natural?.task?.id !== picked.task.id ? picked.task.id : null;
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
  const [held, setHeld] = useState<{ id: string; hero: Hero; deadlineId: string | null; up: boolean; mine: readonly string[] } | null>(null);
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
  const [shown, setShown] = useState<{ hero: Hero; deadlineId: string | null; up: readonly string[]; mine: readonly string[] }>({ hero: null, deadlineId: null, up: [], mine: [] });
  // `mine` — the cards that wait under the main deed, as they stood: the one just answered keeps its place among them
  const freeze = (id: string) => ({ id, hero: shown.hero, deadlineId: shown.deadlineId, up: shown.up.includes(id), mine: shown.mine });

  // «Выполнено» opens its sheet; where its card stood is remembered for the answer to the hand-in
  const completing = useRef<{ id: string; card: HTMLElement | null } | null>(null);
  const onAction = useStableCallback((action: EmployeeAction, task: BoardTask, card: HTMLElement | null) => {
    if (action === "accept") setHeld(freeze(task.id));
    if (action === "complete") completing.current = { id: task.id, card };
    controls.press(action, task, card);
  });

  // ---- the numbers ------------------------------------------------------------------------------
  const summary = useMemo(() => summaryOf(own, now), [own, now]);
  // the day and the week count closed orders too: «Мои дела» has them, the board has the freshest taps
  const dayTasks = useMemo(() => [...open, ...(orders.all ?? [])], [open, orders.all]);
  const progress = useMemo(() => dayProgress(dayTasks, now), [dayTasks, now]);
  const week = useMemo(() => weekOf(dayTasks, now), [dayTasks, now]);
  // one more handed in: the ring's tile celebrates it — with a small burst; the one that closes the
  // day (the last of what today asked for) — with the ring's own celebration (`DayRing party`), once
  // for that moment. A day found closed, and the count that comes with the first read of «Мои дела»,
  // are the baseline, not an event.
  // The closing has its order: first the handed-in card says its receipt and folds, the page stands —
  // and then the ring closes, if it is on view: until then it keeps the share it had (`ringWaits`).
  // A ring that is off the screen closes with no show, and nobody is scrolled to it: the line of the
  // state on top celebrates instead — it does so either way (`cheerDay`).
  const dayFull = progress.total > 0 && progress.share >= 1;
  const dayRead = orders.all !== undefined;
  const [daySeen, setDaySeen] = useState({ done: progress.done, full: dayFull, read: dayRead, progress });
  const [ringParty, setRingParty] = useState(0);
  const [dayClosing, setDayClosing] = useState(0);
  const [ringWaits, setRingWaits] = useState<DayProgress | null>(null);
  if (daySeen.done !== progress.done || daySeen.full !== dayFull || daySeen.read !== dayRead) {
    if (daySeen.read && dayRead && progress.done > daySeen.done) {
      if (dayFull && !daySeen.full) setRingWaits(daySeen.progress);
      else setRingParty((key) => key + 1);
    }
    setDaySeen({ done: progress.done, full: dayFull, read: dayRead, progress });
  }
  const ringBox = useRef<HTMLDivElement>(null);
  const settling = held !== null;
  useEffect(() => {
    if (!ringWaits || settling) return;
    // the day opened again while the card was folding: the ring only takes its share
    const timer = setTimeout(
      () => {
        setRingWaits(null);
        if (!dayFull) return;
        // where the ring stands in the layout — what is still gliding up to its place is on its way there
        const ring = ringBox.current;
        let top = -window.scrollY;
        for (let node: HTMLElement | null = ring; node; node = node.offsetParent as HTMLElement | null) top += node.offsetTop;
        if (ring && ring.offsetHeight > 0 && top >= RING_VIEW.top && top + ring.offsetHeight <= window.innerHeight - RING_VIEW.bottom) setDayClosing((key) => key + 1);
        cheerDay();
      },
      dayFull ? DAY_CLOSE_AFTER_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [ringWaits, settling, dayFull]);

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
  const nearest = useMemo(() => nearestDeadline(own, now), [own, now]);
  // while a tap is being answered the card stays the one it was: the next deadline does not come up
  // under a thumb only to become the main deed a moment later
  const heldDeadline = heldStands && held?.deadlineId ? (open.find((task) => task.id === held.deadlineId && task.deadline !== null) ?? null) : null;
  const dueNext = heldStands ? heldDeadline : nearest;
  // the deadline card is for work in hand whose deadline comes first. An order that calls — late, new,
  // sent back — is a card of «Ещё ждут вас» with its deadline on it: the screen has one large card
  // that calls, the main deed's. (While a tap on it is being answered the card stays, whatever its stage.)
  const dueCalls = dueNext !== null && !heldDeadline && stageCalls(stageOf(dueNext, now) ?? "working");
  const deadlineTask = dueNext && !plain && !dueCalls && dueNext.id !== heroTask?.id && !delegates.has(dueNext.id) && !upIds.includes(dueNext.id) ? dueNext : null;

  // ---- the cards: an order stands once — the hero, the deadline card, or its group ---------------
  // (`plain` draws neither of the two in place: the orders are cards of their groups, all but those lifted on top)
  const listed = useMemo(
    () => own.filter((task) => (plain || (task.id !== heroTask?.id && task.id !== deadlineTask?.id)) && !upIds.includes(task.id)),
    [own, plain, heroTask, deadlineTask, upIds],
  );
  const heldMine = heldStands && held ? held.mine : NO_IDS;
  const heldId = heldStands && held ? held.id : null;
  const groups = useMemo(() => {
    const next = groupsOf(listed, now);
    // the deed that waits to be the main one stands first under it
    if (nextUp && next.mine[0]?.id !== nextUp && next.mine.some((task) => task.id === nextUp)) {
      next.mine = [...next.mine.filter((task) => task.id === nextUp), ...next.mine.filter((task) => task.id !== nextUp)];
    }
    // the card just answered stays where it was tapped while its receipt stands — «Принял» moves the
    // order to «В работе» at once, and its card must not leave from under the thumb with no answer
    const row = heldId && heldMine.includes(heldId) ? listed.find((task) => task.id === heldId) : undefined;
    if (!row || next.mine.includes(row)) return next;
    const stays = heldMine.flatMap((id) => (id === row.id ? [row] : next.mine.filter((task) => task.id === id)));
    return {
      mine: [...stays, ...next.mine.filter((task) => !heldMine.includes(task.id))],
      work: next.work.filter((task) => task !== row),
      review: next.review.filter((task) => task !== row),
    };
  }, [listed, now, nextUp, heldId, heldMine]);
  const mineIds = useMemo(() => groups.mine.map((task) => task.id), [groups.mine]);
  if (!sameHero(shown.hero, hero) || shown.deadlineId !== (deadlineTask?.id ?? null) || shown.up.join("|") !== upIds.join("|") || shown.mine.join("|") !== mineIds.join("|")) {
    setShown({ hero, deadlineId: deadlineTask?.id ?? null, up: upIds, mine: mineIds });
  }
  // on a head's home the deed that calls — or the one just answered there, while its receipt stands —
  // is drawn among his moves on top
  const lifted = heroTask !== null && upIds.includes(heroTask.id);
  // and so is the evening's report while it is the main deed (handed in, it stays there and says so)
  const liftedReport = lift !== undefined && hero?.kind === "report";
  // (an order drawn apart by the screen's owner is work all the same: the block does not say «Дел нет» beside it)
  const nothing = !heroTask && !deadlineTask && hero?.kind !== "report" && !apartOpen && groups.mine.length + groups.work.length + groups.review.length === 0;

  // ---- the quiet is folded: what waits for the tap is open, the rest are rows with a number --------
  // nothing waits («Ждут вас» is at nought): the first quiet part is open by itself. The person's own
  // tap on a row stands over this rule for the day (`useOpen`), and is read in the first frame.
  const opens = openByDefault(summary.mine, [
    ["work", groups.work.length],
    ["review", groups.review.length],
  ]);
  const [workOpen, setWorkOpen] = useOpen(`${fold ?? "home"}:work`, opens === "work");
  const [reviewOpen, setReviewOpen] = useOpen(`${fold ?? "home"}:review`, opens === "review");
  const folds = fold !== undefined;
  const workShown = !folds || workOpen;
  const reviewShown = !folds || reviewOpen;
  const workHint = useMemo(() => (folds ? foldHint(groups.work, now) : null), [folds, groups.work, now]);
  const reviewHint = useMemo(() => (folds ? foldHint(groups.review, now, { clock: false }) : null), [folds, groups.review, now]);

  // ---- a tile is a filter: its tap shows the orders it counts, in a sheet --------------------------
  const [slice, setSlice] = useState<OrderSlice | null>(null);
  // every open order in its part — what the tiles count (the main deed and the deadline card too) —
  // and what the ring of the day still asks for (`dayLeft`): the ring's tap shows exactly those
  const parts = useMemo(() => ({ ...groupsOf(own, now), day: dayLeft(own, now) }), [own, now]);
  // the last order of the sheet has left its part (taken, handed in) and its receipt has stood: the sheet goes
  if (slice && parts[slice].length === 0 && !held) setSlice(null);
  const closeSlice = useStableCallback(() => setSlice(null));
  // one name for one thing: the tile, the head over its cards and the sheet all say «Ждут вас»
  const partTitles = useMemo(() => ({ mine: "Ждут вас", work: "В работе", review: reviewTitleOf(parts.review) }), [parts.review]);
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
        if (!was) continue;
        if (was.status !== task.status && task.status === "pending_review") {
          // the main deed handed in stays where it was and says so in the keys' place — the family of
          // «Принял»; any other card leaves for «На проверке», and a stamp stands where it stood
          const led = shown.hero?.kind === "task" && shown.hero.id === task.id;
          if (led) setHeld(freeze(task.id));
          setHanded({ id: task.id, n: (handed?.n ?? 0) + 1, led });
        }
        // gone for good: it was the person's work and is not any more (`staysWithDoer`). Work their head
        // has just accepted while the order above is open is still theirs (D-269): its card keeps its
        // place and only its words turn — no goodbye until the chain closes above
        if (!staysWithDoer(was) || staysWithDoer(task)) continue;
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

  const hrefOfDay = (day: WeekDay) => (day.dots.length === 1 ? `/tasks/${day.dots[0].id}` : "/tasks");

  // a key pressed in the tile's sheet: the same move; nothing flies from under the sheet's dim — the
  // card answers where it stands (the receipt, the sign's burst) and leaves for its new part
  const onSheetAction = useStableCallback((action: EmployeeAction, task: BoardTask) => {
    if (action === "accept") setHeld(freeze(task.id));
    controls.press(action, task, null);
  });
  const toMine = useStableCallback(() => setSlice("mine"));
  const toWork = useStableCallback(() => setSlice("work"));
  const toReview = useStableCallback(() => setSlice("review"));
  // the ring counts what today asks for: its tap shows what of it is not handed in yet («На сегодня · осталось 2»)
  const toDay = useStableCallback(() => setSlice("day"));
  const delegableOf = useStableCallback((task: BoardTask) => isHead && canDelegate(task, headWho, branch.size > 0, delegates.has(task.id)));

  // ---- the accent is one key's -------------------------------------------------------------------
  // the main deed's; with no main deed — the first card that calls. The rest are drawn in their card's colour.
  const accentFree = (!heroTask || plain) && hero?.kind !== "report";
  const accentId = accentFree ? (groups.mine[0]?.id ?? null) : null;
  // (under `plain` the main deed in place is a card of its group like the others; lifted on top it keeps its key)
  const keyLookOf = (task: BoardTask): KeyStrength | null =>
    task.id === heroTask?.id && (!plain || upIds.includes(task.id)) ? heroKey : task.id === accentId ? null : "plain";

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

  const card = (task: BoardTask, isHero = false, isLead = isHero) => (
    <OrderCard
      lead={isLead}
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
    <ToneCard tone={report.submitted ? "ok" : "warn"} weight="loud" sweep={!report.submitted} className="p-4" testId={main ? "home-focus" : "home-report-call"} stage="report" lead>
      {main ? (
        <Kicker live tone={report.submitted ? "ok" : "warn"} className="mb-2">
          <span className="text-muted">Главное сейчас</span>
        </Kicker>
      ) : null}
      <ReportDueRow now={now} big />
    </ToneCard>
  );
  // «я позову» is a push: with none reaching this phone the calm block says what makes it true
  const emptyPromise = notifications === "off" ? "Уведомления не включены — новое увидите здесь" : "Придёт задача — я позову";
  // the places of the first screen's blocks in the entrance cascade
  let step = i;

  return (
    <section ref={root} className={rest ? "flex flex-col gap-3" : "hidden"} data-testid="home-my-work" data-user={me.userId} data-hero={hero?.kind === "task" ? hero.id : (hero?.kind ?? "")}>
      {rest ? (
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
        {lifted || liftedReport || (plain && heroTask) ? null : heroTask ? (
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
            {compact ? (
              <ToneCard tone="ok" weight="quiet" className="flex items-center gap-3.5 p-4" testId="home-empty">
                <Badge icon="calm" tone="ok" look="hollow" size={48} />
                <p className="min-w-0 flex-1 font-display text-[19px] font-bold leading-[25px] tracking-[-0.01em] text-text">
                  {/* the one empty phrase of the product (DESIGN §5), on two lines: neither ends with a period */}
                  Дел нет
                  {/* «я позову» is a push: with none reaching this phone the card says what makes it true */}
                  <span className="block text-[15px] font-medium leading-[21px] tracking-normal text-muted" data-testid="home-empty-promise">
                    {emptyPromise}
                  </span>
                </p>
              </ToneCard>
            ) : (
              // the person's own day: the mark itself, large and at rest, says it — it is the one who will call
              <div className="flex items-center gap-5 px-2 pb-7 pt-5" data-testid="home-empty">
                <RestMark tone="ok" size={112} testId="home-empty-mark" />
                <p className="min-w-0 flex-1 font-display text-[32px] font-extrabold leading-[36px] tracking-[-0.025em] text-text">
                  Дел нет
                  <span className="mt-1.5 block font-sans text-[16px] font-medium leading-[22px] tracking-normal text-muted" data-testid="home-empty-promise">
                    {emptyPromise}
                  </span>
                </p>
              </div>
            )}
          </Glide>
        ) : null}

        {/* the numbers of the day: the ring and the three counts */}
        {numbers ? (
          <Glide key="numbers" i={step++}>
            <div className="grid grid-cols-[minmax(0,124fr)_minmax(0,225fr)] gap-3" data-testid="home-numbers">
              <div ref={ringBox} className="relative grid">
                {/* the ring is pressed like the tiles beside it: it brings up what today still asks for —
                    the orders its «из M» counts and that are not handed in. With nothing left it is not a key
                    (the same element either way: the ring inside keeps its figure and its celebration) */}
                <button
                  type="button"
                  onClick={toDay}
                  disabled={parts.day.length === 0}
                  className="relative grid text-left transition-transform duration-[120ms] ease-out enabled:active:scale-[0.97]"
                  data-testid="home-ring-go"
                  data-left={parts.day.length}
                >
                  <ToneCard tone={progress.done > 0 ? "ok" : "muted"} weight="quiet" className="flex items-center justify-center px-2 py-2.5">
                    <DayRing progress={ringWaits ?? progress} size={84} i={step} party={dayClosing} />
                  </ToneCard>
                  {parts.day.length > 0 ? <HapticSwitch /> : null}
                </button>
                <Burst playKey={ringParty} tone="ok" />
                {/* a closed day: «+N» that comes in is shown at the ring and leaves for the header from here (`dayPoints`) */}
                {dayFull ? <span ref={setRingSlot} className="pointer-events-none absolute -top-3 right-0 z-[2] flex" /> : null}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 grid">
                  <StatTile
                    icon="inbox"
                    value={summary.mine}
                    // one name wherever it is said — the tile, the head over its cards, the sheet
                    label="Ждут вас"
                    tone={waitingTone(summary)}
                    calls
                    wide
                    // a deadline hours away is not «ничего не ждёт ✓»: the tile then only says nothing new has come, without a figure
                    zero={summary.soon > 0 ? "blank" : "good"}
                    hint={waitingHint(summary)}
                    onPress={summary.mine > 0 ? toMine : undefined}
                    testId="home-tile-mine"
                  />
                </div>
                <div ref={workTile} className="relative grid">
                  {/* a nought is said without its figure: the sign and the word, stepped back */}
                  <StatTile icon="work" value={summary.work} label="В работе" tone="ok" zero="blank" onPress={summary.work > 0 ? toWork : undefined} testId="home-tile-work" />
                  <Landing landRef={landRef} />
                </div>
                <div className="grid">
                  {/* handed in waits for the other side: grey on the holder's screen (DESIGN §7, `employeeScreen`) */}
                  <StatTile icon="review" value={summary.review} label="На проверке" tone="muted" zero="blank" onPress={summary.review > 0 ? toReview : undefined} testId="home-tile-review" />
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
            <SectionHead title={groups.mine.length < summary.mine ? "Ещё ждут вас" : "Ждут вас"} count={groups.mine.length} tone={waitingTone(summaryOf(groups.mine, now))} />
          </Glide>
        ) : null}
        {groups.mine.map((task) =>
          folds ? (
            // the screen has one large card that calls — the main deed's: the others are compact, each
            // with the one key of its stage, and unfold in place by a tap (`OrderRow`)
            <OrderRow
              key={task.id}
              memory={fold ?? "home"}
              i={step}
              task={task}
              now={now}
              onAction={onAction}
              settled={held?.id === task.id && task.status !== "sent"}
              delegable={delegableOf(task)}
              delegate={delegates.get(task.id) ?? null}
              keyLook={keyLookOf(task)}
            />
          ) : (
            <Glide key={task.id} i={step}>
              {card(task)}
            </Glide>
          ),
        )}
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
            {folds ? (
              <FoldRow
                icon="work"
                tone="ok"
                title={groups.work.length < summary.work ? "Ещё в работе" : "В работе"}
                count={groups.work.length}
                hint={hintOf(workHint)}
                open={workOpen}
                onToggle={() => setWorkOpen(!workOpen)}
                testId="home-fold-work"
              />
            ) : (
              <SectionHead title={groups.work.length < summary.work ? "Ещё в работе" : "В работе"} count={groups.work.length} />
            )}
          </Glide>
        ) : null}
        {workShown
          ? groups.work.map((task) => (
              <Glide key={task.id} i={step}>
                {card(task)}
              </Glide>
            ))
          : null}
        {/* the work going in time, then what is handed in — a department's work is checked by its head (D-222),
            and the section names nobody when its cards are checked by both (`reviewTitleOf`, the words of «Дела») */}
        {groups.review.length > 0 ? (
          <Glide key="head-review" i={step}>
            {folds ? (
              <FoldRow
                icon="review"
                tone="muted"
                title={reviewTitleOf(groups.review)}
                count={groups.review.length}
                hint={hintOf(reviewHint)}
                open={reviewOpen}
                onToggle={() => setReviewOpen(!reviewOpen)}
                testId="home-fold-review"
              />
            ) : (
              <SectionHead title={reviewTitleOf(groups.review)} count={groups.review.length} />
            )}
          </Glide>
        ) : null}
        {reviewShown
          ? groups.review.map((task) => (
              <Glide key={task.id} i={step}>
                {card(task)}
              </Glide>
            ))
          : null}

        {/* the whole list, the closed ones too, lives on its own tab */}
        {nothing || plain ? null : (
          <Glide key="all" i={step}>
            <Link href="/tasks" className="relative flex min-h-[44px] items-center self-start px-1 text-[15px] leading-5 text-muted" data-testid="home-all-tasks">
              Все дела ›
              <HapticSwitch />
            </Link>
          </Glide>
        )}
      </GlideList>
      ) : null}

      {/* the same card with the same keys, drawn among the head's moves on top (`lift`) */}
      {lift
        ? createPortal(
            <GlideList>
              {upTasks.length > 0 ? (
                upTasks.map((task, index) => (
                  <Glide key={task.id} testId="home-lifted">
                    {/* the first of his own orders on top leads the head's screen */}
                    {card(task, false, index === 0)}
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

      {/* the orders behind a tile; the sheets of its keys come after it and so stand over it */}
      {numbers ? (
        <OrdersSheet open={slice} onClose={closeSlice} lists={parts} titles={partTitles} now={now} onAction={onSheetAction} settledId={held?.id ?? null} delegableOf={delegableOf} delegates={delegates} />
      ) : null}
      {controls.sheets}
      {layer}
    </section>
  );
}

/** The hint of a folded row: the deadline in the colour of how close it is, then whose it is. */
function hintOf(hint: ReturnType<typeof foldHint>): ReactNode {
  if (!hint) return null;
  if (!hint.due) return hint.title;
  return (
    <>
      <span style={hint.tone === "muted" ? undefined : { color: TONE_VAR[hint.tone] }}>срок {hint.due}</span>
      {` · ${hint.title}`}
    </>
  );
}

/**
 * The deadline that comes first among what is still in the person's hands, counted down (D-264) —
 * the whole card of that order: its stage in words and colour, as on every card of the screen, the
 * clock and the bar of the time left, the order's own keys under them and «Нужно больше времени» — the same sheet the deadline's capsule opens on the order's own
 * screen (`CantSheet timeOnly`, D-187), through the block's one `press`. The order is not repeated
 * in its group below. Late or close, its main key is filled with the card's colour — the one strong
 * key of the screen besides the main deed's.
 */
const NearestDeadline = memo(function NearestDeadline({
  task,
  now: clock,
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
  // the deadline comes under the eyes: the card turns over to its other face (`useTurn`)
  const { now, turning } = useTurn(clock, task.deadline);
  const stage = stageOf(task, now) ?? "working";
  const due = new Date(task.deadline!);
  const left = due.getTime() - now.getTime();
  const late = left < 0;
  const close = !late && left < 24 * 3_600_000;
  // the card wears its order's stage like every card of the screen (`stageTone`) — a new order stays blue
  // and a return orange whatever the clock says, so «Принял» repaints it; the clock under the head wears
  // the deadline's own colour: red past it, amber inside a day. The words are the stage's too — the
  // word and the colour say one thing; a stage that does not speak of time («Ожидает принятия»,
  // «Доработка», «Принято · в работе») gets the line over it that says why this card stands apart
  const tone: Tone = stageTone(stage);
  const speaksOfTime = stage === "soon" || stage === "overdue";
  const timeTone: Tone = late ? "danger" : close ? "warn" : tone;
  const request = task.time_request && isWorking(task.status) ? task.time_request : null;
  // the accent is the main deed's key alone: this card's own key is the plain strong one, whatever its stage
  const keyLook: KeyStrength = "plain";
  // a deadline moved from the other side: the card flashes once
  const [seen, setSeen] = useState(task.deadline);
  const [flash, setFlash] = useState(0);
  if (seen !== task.deadline) {
    setSeen(task.deadline);
    setFlash((key) => key + 1);
  }
  return (
    <div ref={card} data-testid="home-deadline-order" data-task={task.id} data-stage={stage} {...turnAttrs(turning)}>
      <DeadlineCard
        tone={tone}
        timeTone={timeTone}
        icon={STAGE_ICON[stage]}
        label={STAGE_LABEL[stage]}
        meta={fromName(task.author?.full_name) || null}
        kicker={speaksOfTime ? null : <Kicker>Ближайший срок</Kicker>}
        title={task.title}
        href={`/tasks/${task.id}`}
        deadlineIso={task.deadline!}
        startIso={startIsoOf(task)}
        dueCaption={humanAqtobe(due, now)}
        startCaption={`выдана ${humanAqtobe(new Date(startIsoOf(task)), now)}`}
        loud={late || close}
        late={late}
        flashKey={flash}
        // «Нужно больше времени» stands where the deadline stands — not on a new order, not while a request waits or a tap is answered
        door={isWorking(task.status) && task.status !== "sent" && !request && !settled ? <TimeDoor testId="home-more-time" onPress={() => onAction("time", task, card.current)} /> : null}
        action={
          <>
            {request ? <TimeRequestNote proposed={request.proposed} now={now} boss={task} /> : null}
            <OrderKeys
              task={task}
              size={stage === "waiting" ? "lg" : "md"}
              settled={settled}
              delegable={delegable}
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
