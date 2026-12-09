"use client";

import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";

import { Badge, Burst, CardHead, Glide, GlideList, HomeIcon, KeyLook, Quote, SectionHead, ToneCard, usePick, type HomeIconName, type StampLook } from "@/components/home/kit";
import kit from "@/components/home/kit/kit.module.css";
import { QuickAnswers } from "@/components/tasks/director/QuickAnswers";
import { allActionsFor, DirectorKeys, listKeysFor } from "@/components/tasks/list/DirectorTaskCard";
import { HapticSwitch } from "@/components/ui/HapticSwitch";
import { humanAqtobe } from "@/lib/ai/time";
import { moveGroups, openByItself, type MoveGroup } from "@/lib/home/team/figures";
import { shownWith } from "@/lib/home/team/folds";
import { briefName } from "@/lib/home/team/people";
import { shortName } from "@/lib/people/names";
import type { BoardTask } from "@/lib/pulse/board";
import { isWorking, untilWords } from "@/lib/tasks/lifecycle";
import { REASON_TONE } from "@/lib/tasks/overview";
import { firstMoveOf, type DeskAction, type DeskItem, type DeskReason } from "@/lib/tasks/reasons";
import { pluralRu, wordText } from "@/lib/tasks/status-text";
import { useDeadlineCeiling } from "@/lib/tasks/task-cache";
import { usePressGuard } from "@/lib/ui/pressGuard";

import styles from "./head.module.css";

/** How many cards of a group stand on the home; the rest are one tap away. */
const SHOWN: Record<MoveGroup["key"], number> = { late: 3, decisions: 4 };

/** A group's own words — the tile's and the verdict's. */
const GROUP_TITLE: Record<MoveGroup["key"], string> = { late: "Просрочено", decisions: "Ждут решения" };

/** The reason as the card's own word — its state, in the words of the head's push. */
const STATE: Record<DeskReason, string> = {
  review: "На приёмку",
  time: "Просит срок",
  question: "Вопрос",
  declined: "Не может",
  overdue: "Просрочена",
};

const SIGN: Record<DeskReason, HomeIconName> = {
  review: "review",
  time: "clockPlus",
  question: "question",
  declined: "x",
  overdue: "alarm",
};

/** The moves that are done by the press itself — no sheet asks first: the answer plays at once. */
const INSTANT: ReadonlySet<DeskAction> = new Set(["approve", "insist", "grant", "keep", "nudge", "sendNow"]);

/** What the answer over a move looks like: the sign of what was done, in its colour. */
export type Answer = StampLook;
const ANSWER: Partial<Record<DeskAction, Answer>> = {
  approve: { icon: "checks", tone: "gold" },
  insist: { icon: "send", tone: "warn" },
  grant: { icon: "clockPlus", tone: "ok" },
  keep: { icon: "clock", tone: "warn" },
  nudge: { icon: "send", tone: "warn" },
  sendNow: { icon: "send", tone: "ok" },
};

/** How long a decided card stands in its place with the answer on it before it leaves. */
const HOLD_MS = 320;
/** The leaving itself (the kit's `Glide`): the next card opens once the decided one is gone. */
const LEAVE_MS = 180;
/** A card that opened by itself in a decided one's place takes no tap on its keys this long. */
const SETTLE_MS = 600;
/** A card that stays after its move (a reminder sent on a late task) wears the answer this long. */
const STAY_MS = 700;
const FADE_MS = 240;

/**
 * What stands between a decision and the next one:
 * - `stamp` — the answer plays on the decided card, which still stands where it was pressed;
 * - `fading` — the card stays (its task still waits): the answer steps off it;
 * - `leaving` — the decided card goes, nothing opens by itself yet;
 * - `settled` — the next card has opened by itself: its keys wake `SETTLE_MS` later, by the card's
 *   own clock (the list is not drawn again for it). `n` — which decision of the visit it follows.
 */
type Phase = "rest" | "stamp" | "fading" | "leaving" | "settled";
type Decided = { item: DeskItem; index: number; answer: Answer };
type After = { decided: Decided | null; phase: Phase; n: number };
const AT_REST: After = { decided: null, phase: "rest", n: 0 };

const sameAs = (item: DeskItem) => (other: DeskItem) => other.task.id === item.task.id && other.reason === item.reason;

/**
 * A decision made by one press, played where it was made: the data is written at once (1a) and its
 * card leaves the queue with it, but the card itself stands `HOLD_MS` more with the sign of the answer
 * on it — the thumb never finds the next decision's key under itself, and the answer never lands on
 * another card. Then the card leaves, the next one opens, and its keys wake `SETTLE_MS` later.
 */
function useDecided(queue: readonly DeskItem[]) {
  const [after, setAfter] = useState<After>(AT_REST);
  const live = useRef(queue);
  useEffect(() => {
    live.current = queue;
  });
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);
  const [moves] = useState(() => {
    const clear = () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current = [];
    };
    const later = (ms: number, run: () => void) => timers.current.push(window.setTimeout(run, ms));
    let n = 0;
    return {
      /** an instant move was pressed on `item`'s card */
      answered: (item: DeskItem, answer: Answer) => {
        clear();
        n += 1;
        const turn = n;
        const decided: Decided = { item, index: Math.max(live.current.findIndex(sameAs(item)), 0), answer };
        setAfter({ decided, phase: "stamp", n: turn });
        later(HOLD_MS, () => {
          if (live.current.some(sameAs(item))) {
            later(STAY_MS - HOLD_MS, () => setAfter({ decided, phase: "fading", n: turn }));
            later(STAY_MS - HOLD_MS + FADE_MS, () => setAfter(AT_REST));
            return;
          }
          setAfter({ decided: null, phase: "leaving", n: turn });
          later(LEAVE_MS, () => setAfter({ decided: null, phase: "settled", n: turn }));
        });
      },
      /** a card opened by hand waits for nothing */
      release: () => {
        clear();
        setAfter((now) => (now.phase === "settled" || now.phase === "leaving" ? AT_REST : now));
      },
    };
  });
  return { after, ...moves };
}

export type DecisionControls = {
  press: (action: DeskAction, task: BoardTask) => void;
  answer: (task: BoardTask, text: string | null, deadlineIso?: string) => void;
  more: (task: BoardTask, shown?: readonly DeskAction[]) => void;
};

/**
 * What waits for the head, on the home itself (D-264): the late tasks he runs and the decisions only
 * he can make — work handed in, a refusal, a question, a request for time — each a card with its keys,
 * so he decides without opening «Отдел». Two groups, each under its own word and number — the tile's
 * and the verdict's — in the order the verdict names them (`moveGroups`): the late first, never behind
 * «ещё» without a word. The keys are the very keys of a card of «Отдел» (`listKeysFor`,
 * `DirectorKeys`) and do what `useDirectorControls` does — one meaning per button on every screen,
 * «Отменить» included. One card stands open and calls — the first decision, settled in one tap; the
 * rest are rows that open by a tap, one at a time; the card opened by hand is remembered (the homes'
 * one memory, `usePick`): back from the task's screen it stands open in the first frame. The cards are rows of one gliding list (the kit's
 * motion): a card that has just come arrives with a flash; a decided one wears the sign of the answer
 * where it stands, then leaves and the rest close up, and only then the next one opens — its keys
 * wake a moment later (`useDecided`) — over data already written (1a). The accent is the leading
 * card's key alone; a decision that does not lead has the neutral key (`KeyLook`).
 */
export const Decisions = memo(function Decisions({
  queue,
  now,
  controls,
  delegates,
  standIns,
  noPush,
  onlyIds,
  arrived,
  moreHref,
  onMoreLate,
  leads = true,
  i = 0,
}: {
  queue: readonly DeskItem[];
  now: Date;
  controls: DecisionControls;
  /** the live subtask of a task passed down: who really does it */
  delegates: ReadonlyMap<string, BoardTask>;
  /** «за Ерлана: в отпуске» by task id (D-236) */
  standIns: ReadonlyMap<string, string>;
  noPush?: ReadonlySet<string>;
  onlyIds: ReadonlySet<string>;
  /** the ids that have just come: their cards flash once */
  arrived: ReadonlySet<string>;
  /** «Отдел»: the decisions the home has no room for */
  moreHref: string;
  /** the late tasks the home has no room for: the list behind the «Просрочено» tile */
  onMoreLate: () => void;
  /** the open decision leads the screen (nothing of his own stands over it): in the calm look it alone keeps its colour and light */
  leads?: boolean;
  /** the place of its head in the screen's entrance cascade */
  i?: number;
}) {
  // the card opened by hand, kept for the day: until one is chosen the group's own choice stands open;
  // null — the open one was folded by hand: none stands open until another is tapped
  const [picked, setPicked, byHand] = usePick("head:decision", null);
  const { after, answered, release } = useDecided(queue);
  // the card just decided has left the queue with the write; it stands in its place until its answer has played
  const held = after.decided && !queue.some(sameAs(after.decided.item)) ? after.decided : null;
  const standing = held ? withHeld(queue, held) : queue;
  // the card he opened keeps its place while it waits: work that comes in never moves it behind «Ещё N»
  const groups = moveGroups(standing).map((group) => ({ ...group, shown: shownWith(group.items, SHOWN[group.key], (item) => (byHand && item.task.id === picked) || item === held?.item) }));
  const onScreen = groups.flatMap((group) => group.shown);
  const lead = openByItself(groups.map((group) => ({ key: group.key, items: group.shown })));
  // with nothing to show the block is not there — but for the moment the last card takes to leave
  if (standing.length === 0 && after.phase !== "leaving") return null;
  // nothing opens by itself while the decided card is leaving
  const byItself = after.phase === "leaving" ? null : lead;
  // a card that was opened and has left (decided) hands the open place back to the lead
  const openId = held ? held.item.task.id : !byHand ? byItself : picked === null ? null : onScreen.some((item) => item.task.id === picked) ? picked : byItself;
  let step = i;

  return (
    <section className={`flex flex-col gap-2 ${standing.length === 0 ? "pointer-events-none" : ""}`} data-testid="head-decisions" data-count={queue.length} id="head-decisions">
      <GlideList>
        {groups.flatMap((group) => {
          const rest = group.items.length - group.shown.length;
          const late = group.key === "late";
          return [
            <Glide key={`head:${group.key}`} i={step++}>
              <div id={`head-moves-${group.key}`} className="scroll-mt-3" data-testid={`head-moves-${group.key}`} data-count={group.items.length}>
                <SectionHead title={GROUP_TITLE[group.key]} count={group.items.length} tone={late ? "danger" : "warn"} />
              </div>
            </Glide>,
            ...group.shown.map((item) => (
              <Glide key={item.task.id} i={step++} front={openId === item.task.id}>
                <DecisionCard
                  item={item}
                  now={now}
                  open={openId === item.task.id}
                  lead={lead === item.task.id}
                  leads={leads}
                  fresh={arrived.has(item.task.id)}
                  onToggle={() => {
                    release();
                    setPicked(openId === item.task.id ? null : item.task.id);
                  }}
                  controls={controls}
                  answer={after.decided && sameAs(after.decided.item)(item) ? after.decided.answer : null}
                  answerOff={after.phase === "fading"}
                  gone={item === held?.item}
                  settling={after.phase === "settled" && openId === item.task.id && byItself === item.task.id ? after.n : 0}
                  doer={delegates.get(item.task.id)?.assignee?.full_name ?? null}
                  standIn={standIns.get(item.task.id) ?? null}
                  noPush={noPush}
                  onlyIds={onlyIds}
                  onAnswered={answered}
                />
              </Glide>
            )),
            rest > 0 ? (
              <Glide key={`more:${group.key}`} i={step}>
                {late ? (
                  // the late are never left behind a nameless «ещё»: the link says what it holds and opens their list here
                  <button type="button" onClick={onMoreLate} className={`${kit.press} nums relative flex min-h-[44px] w-full items-center justify-center gap-1.5 text-[14px] font-semibold leading-5 text-danger`} data-testid="head-late-more">
                    Ещё {rest} {pluralRu(rest, ["просрочка", "просрочки", "просрочек"])}
                    <HomeIcon name="arrow" size={16} />
                    <HapticSwitch />
                  </button>
                ) : (
                  <Link href={moreHref} prefetch={false} className={`${kit.press} nums relative flex min-h-[44px] items-center justify-center gap-1.5 text-[14px] font-semibold leading-5 text-muted`} data-testid="head-decisions-more">
                    Ещё {rest} — в «Отделе»
                    <HomeIcon name="arrow" size={16} />
                    <HapticSwitch />
                  </Link>
                )}
              </Glide>
            ) : null,
          ];
        })}
      </GlideList>
    </section>
  );
});

/** The queue with the card just decided still in the place it was pressed in. */
function withHeld(queue: readonly DeskItem[], held: Decided): DeskItem[] {
  const rest = queue.filter((item) => item.task.id !== held.item.task.id);
  return [...rest.slice(0, held.index), held.item, ...rest.slice(held.index)];
}

function DecisionCard({
  item,
  now,
  open,
  lead,
  leads,
  fresh,
  onToggle,
  controls,
  answer,
  answerOff,
  gone,
  settling,
  doer,
  standIn,
  noPush,
  onlyIds,
  onAnswered,
}: {
  item: DeskItem;
  now: Date;
  open: boolean;
  lead: boolean;
  leads: boolean;
  fresh: boolean;
  onToggle: () => void;
  controls: DecisionControls;
  /** the answer to the move just made on this card: its sign plays over the card */
  answer: Answer | null;
  /** the card stays after its move: the answer steps off it */
  answerOff: boolean;
  /** decided and already out of the queue: the card only stands for its answer, nothing on it is pressed */
  gone: boolean;
  /** opened by itself in a decided card's place — after which decision of the visit (0 — not so): its keys do not take a tap at first */
  settling: number;
  doer: string | null;
  standIn: string | null;
  noPush?: ReadonlySet<string>;
  onlyIds: ReadonlySet<string>;
  onAnswered: (item: DeskItem, answer: Answer) => void;
}) {
  const { task, reason } = item;
  const tone = REASON_TONE[reason];
  const question = task.question ?? null;
  const request = task.time_request && isWorking(task.status) ? task.time_request : null;
  const suggestion = task.status === "declined" ? (task.suggestion ?? null) : null;
  const flags = { question: Boolean(question), request: Boolean(request), suggestion: Boolean(suggestion) };
  const offered = listKeysFor(task, flags, now);
  // whoever asked is waiting for the answer himself: there is nothing to remind him of
  const keys = reason === "question" ? offered.filter((key) => key !== "nudge") : offered;
  const hidden: readonly DeskAction[] = reason === "question" ? [...keys, "nudge"] : keys;
  const reach = firstMoveOf(task, keys, { noPush });
  const more = allActionsFor(task, flags).filter((action) => !hidden.includes(action) && action !== "remove");
  // a subtask's request past its order's date is no one-press «Согласовать» (D-242)
  const ceiling = useDeadlineCeiling(task);
  // folded, the names are as short as under a circle — the line beside the state is never cut; open, whole
  const nameOf = open ? shortName : briefName;
  const holder = nameOf(task.assignee?.full_name) || "без исполнителя";
  const who = doer ? `${holder} · делает ${nameOf(doer)}` : holder;
  // folded, a late card stands under «Просрочено» already: its own word is the fact he reads it for —
  // when the deadline was — and the name beside it has the line to itself, so a narrow phone cuts neither
  const lateSince = !open && reason === "overdue" && task.deadline ? humanAqtobe(new Date(task.deadline), now) : null;
  const last = task.last_message ? wordText(task.last_message) : "";
  // the card that opened in a decided one's place: its chips, keys and links wait out the double tap (D-266)
  const guard = usePressGuard(open);

  const press = (action: DeskAction) => {
    if (gone) return;
    const played = INSTANT.has(action) ? ANSWER[action] : undefined;
    // the answer plays over a move already made (1a): the press writes first
    if (played) onAnswered(item, played);
    controls.press(action, task);
  };
  // the keys of a card that has just risen under the thumb are there, muted, and wake in a moment —
  // by the card's own clock: the list round it is not drawn again
  const [woken, setWoken] = useState(0);
  useEffect(() => {
    if (settling === 0) return;
    const timer = window.setTimeout(() => setWoken(settling), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [settling]);
  const waits = settling > 0 && woken !== settling ? styles.waits : "";
  const note = "mt-1 block text-[13px] leading-[18px]";

  return (
    <ToneCard tone={tone} weight={lead && open ? "loud" : "normal"} sweep={lead && open} flashKey={fresh ? 1 : 0} className="overflow-hidden" testId="head-decision" stage={reason} lead={leads && lead && open}>
      <div className={gone ? "pointer-events-none" : undefined} data-task={task.id} data-open={open ? "" : undefined} data-gone={gone ? "" : undefined} {...guard}>
        {/* the head is the card's own of both homes: the sign, the state in its colour, who, the title */}
        <button type="button" onClick={onToggle} aria-expanded={open} className={`relative block w-full text-left ${open ? "px-4 pb-3 pt-3.5" : "px-4 py-2.5"}`}>
          <CardHead
            icon={SIGN[reason]}
            tone={tone}
            label={lateSince ?? STATE[reason]}
            meta={who}
            size={open ? "lg" : "md"}
            look={open ? "solid" : "hollow"}
            ping={lead && open}
            title={<span className={`block font-display font-bold tracking-[-0.01em] text-text ${open ? "mt-0.5 text-[17px] leading-[22px]" : "line-clamp-2 text-[15px] leading-5"}`}>{task.title}</span>}
            aside={
              // open, the chevron stands in the corner beside the state: the title under it has the card's whole
              // width — one line more often, and the keys so much higher on the first screen
              <span aria-hidden className={`${kit.chevDown} text-muted ${open ? "absolute right-4 top-4" : "mt-2.5 shrink-0"}`} data-open={open ? "" : undefined}>
                <HomeIcon name="arrow" size={18} />
              </span>
            }
          />
          <HapticSwitch />
        </button>

        {open ? (
          <div className="px-4 pb-3">
            {standIn ? <p className="mb-2 text-[13px] leading-[18px] text-muted">{standIn}</p> : null}

            {reason === "question" && question ? (
              <>
                <Quote tone={tone}>«{question}»</Quote>
                <QuickAnswers
                  question={question}
                  deadline={task.deadline}
                  now={now}
                  onAnswer={(answer) => controls.answer(task, answer.text, answer.deadlineIso)}
                  onWords={() => controls.answer(task, null)}
                  // an answer chip sends at once: on the dashboard each is a full tap target, a thumb apart
                  className={`mt-3 gap-2.5 [&>button]:min-h-[44px] [&>button]:min-w-[60px] [&>button]:justify-center [&>button]:px-4 [&>button]:text-[14px] ${waits}`}
                />
              </>
            ) : null}

            {reason === "declined" ? (
              <Quote tone={tone}>
                {task.decline_reason ? `«${task.decline_reason}»` : "Причина не названа"}
                {suggestion ? <span className={`${note} text-muted`}>Предлагает передать: {shortName(suggestion.name)}</span> : null}
              </Quote>
            ) : null}

            {reason === "time" && request ? (
              <Quote tone={tone}>
                <span className="nums font-semibold">Сдаст {untilWords(request.proposed, now)}</span>
                {request.words ? ` · «${request.words}»` : ""}
                {task.deadline ? <span className={`nums ${note} text-muted`}>сейчас срок {humanAqtobe(new Date(task.deadline), now)}</span> : null}
              </Quote>
            ) : null}

            {reason === "review" ? (
              <Quote tone={tone}>
                {last ? `«${last}»` : "Сдано — посмотрите и примите"}
                {task.partial ? <span className={`${note} text-warn`}>Сдано не всё — что осталось, в отчёте</span> : null}
              </Quote>
            ) : null}

            {reason === "overdue" && task.deadline ? (
              <Quote tone={tone} className="nums">
                Срок был {humanAqtobe(new Date(task.deadline), now)}
                {task.nudged_at ? <span className={`${note} text-muted`}>напомнили {humanAqtobe(new Date(task.nudged_at), now)}</span> : null}
              </Quote>
            ) : null}

            {/* the accent is the screen's one main key: the leading card's; every other decision has the neutral one */}
            <KeyLook look={leads && lead ? null : "plain"} className={waits}>
              <DirectorKeys keys={keys} reason={reason} request={request} suggestion={suggestion} now={now} onPress={press} reach={reach} onlyIds={onlyIds} ceiling={ceiling} size="lg" />
            </KeyLook>

            <div className="-mb-1 mt-1 flex items-center justify-between">
              <Link href={`/tasks/${task.id}`} prefetch={false} className="relative -ml-2 flex min-h-[44px] items-center gap-1 rounded-[10px] px-2 text-[14px] font-semibold leading-5 text-muted" data-testid="head-decision-open">
                Открыть задачу
                <HomeIcon name="arrow" size={16} />
                <HapticSwitch />
              </Link>
              {more.length > 0 ? (
                <button type="button" onClick={() => controls.more(task, hidden)} className="relative -mr-2 flex min-h-[44px] items-center rounded-[10px] px-2 text-[14px] font-semibold leading-5 text-muted" data-testid="head-decision-more">
                  Ещё
                  <HapticSwitch />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
      {answer ? <DecisionStamp answer={answer} off={answerOff} /> : null}
    </ToneCard>
  );
}

/**
 * The answer on the card it was given on: the sign of what was done pops in the middle of the card,
 * a ring and sparks leave it — the kit's stamp, inside the card, so it stands and leaves with it.
 */
function DecisionStamp({ answer, off }: { answer: Answer; off: boolean }) {
  return (
    <span className={styles.decided} data-off={off ? "" : undefined} aria-hidden data-testid="head-stamp">
      <span className={styles.decidedSign}>
        <Badge icon={answer.icon} tone={answer.tone} size={64} />
        <Burst playKey={1} tone={answer.tone} />
      </span>
    </span>
  );
}
