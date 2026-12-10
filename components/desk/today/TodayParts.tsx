"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlarmClock, ArrowRight, Building2, Eye, Inbox, ListChecks, Send } from "lucide-react";
import { motion, useIsPresent } from "motion/react";
import { Fragment, type MouseEvent, type ReactNode, type Ref } from "react";

import type { MenuItem } from "@/components/desk/ui/Menu";
import { StageGlyph } from "@/components/desk/ui/StageGlyph";
import { TONE_VAR, type Tone } from "@/components/desk/ui/tone";
import { CallButton, DraftMark, MiniButton, MoreButton, MoveButton, MoveRow } from "@/components/desk/tasks/RowMoves";
import { Icon } from "@/components/tasks/icons";
import { humanAqtobe } from "@/lib/ai/time";
import type { TeamDayRow } from "@/lib/daily-report/types";
import { dueFigure } from "@/lib/desk/cards";
import { attentionLine, decisionLine, decisionParts, DESK_STATUS_LABEL, relaySmall, type Move, type RelayStage } from "@/lib/desk/tasks";
import { shortName, useNamesKey } from "@/lib/people/names";
import type { BoardTask } from "@/lib/pulse/board";
import type { AttentionReason } from "@/lib/tasks/attention";
import type { DeskItem } from "@/lib/tasks/desk";
import type { TaskWithPeople } from "@/lib/tasks/queries";
import { deadlineLabel, isOverdue, TEXT } from "@/lib/tasks/status-text";

import { DayArrows, DayCarousel, useDayCarousel } from "./day/DayCarousel";
import { Card, Folded, Head, Person } from "./day/kit";
import { MOVE, ROW_FROM, ROW_IN, ROW_OUT } from "./day/motion";

/* -------------------------------------------------------------------------- */
/* The director's work (D-250, D-251): five lists, each a carousel of task cards */
/* -------------------------------------------------------------------------- */

/**
 * What waits for the director besides tasks (D-133): a disputed minus, an order to hand out. Its
 * moves are the place of decision's own calls, one click each; the card itself goes there — for
 * the words to the person, for «Отменить заказ».
 */
export type ExtraDecision = {
  key: string;
  /** `own` — a head's own order waiting for his move as its holder (D-245) */
  kind: "dispute" | "order" | "own";
  name: string | null | undefined;
  title: string;
  line: string;
  href: string;
  moves: { key: string; label: string; main: boolean; busy: boolean; onPress: () => void }[];
  /** the card's sign in place of the kind's own (a task's stage) */
  glyph?: ReactNode;
  /** the line's colour: an order passed down speaks in the stage's own (D-269) */
  lineTone?: Tone | null;
};

/**
 * Where the blocks lead (D-245): the director's «Ждут вас», «Задачи» and the points; a head's day leads
 * to his «Задачи» — he has no «Ждут вас» screen (`inbox` null hides «Разобрать по одной»).
 */
export type WorkLinks = { inbox: string | null; all: string; overdue: string; extras: string; extrasWords: string };

export const DIRECTOR_LINKS: WorkLinks = {
  inbox: "/desk/inbox",
  all: "/desk/tasks?tab=yours",
  overdue: "/desk/tasks?tab=yours&due=overdue",
  extras: "/desk/rating",
  extrasWords: "в «Рейтинге» и «Магазине»",
};

/** How many of them stand in the row before «…ещё N». */
const EXTRAS_SHOWN = 4;

/** A way from a list's head, a ghost word beside its arrows. */
function HeadLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} prefetch className="day-ghost desk-focus">
      {children}
    </Link>
  );
}

/**
 * A task as a card of a carousel: the whole card opens the task (a click not on a button or a link,
 * Enter, Space), a right click is its menu, its buttons are its own. `chosen` — open in the panel
 * (the chosen plate); `cursor` — under the keyboard's cursor J/K (a ring in the pen). `keys` — the
 * list's keys: a card moves only when the set of cards changes, a minute's tick measures nothing.
 */
function TaskCard({
  ref,
  onOpen,
  onMenu,
  children,
  chosen = false,
  cursor = false,
  testId,
  rowKey,
  keys,
}: {
  ref?: Ref<HTMLDivElement>;
  onOpen: () => void;
  onMenu?: (event: MouseEvent) => void;
  children: ReactNode;
  chosen?: boolean;
  cursor?: boolean;
  testId?: string;
  rowKey?: string;
  keys: string;
}) {
  // a card on its way out is no longer the list's: its key, test id and place in the walk go while it fades
  const present = useIsPresent();
  return (
    <motion.div
      ref={ref}
      layout="position"
      layoutDependency={keys}
      transition={MOVE}
      initial={ROW_FROM}
      animate={ROW_IN}
      exit={ROW_OUT}
      role="button"
      tabIndex={0}
      data-carousel-item={present ? "" : undefined}
      data-testid={present ? testId : undefined}
      data-row-key={present ? rowKey : undefined}
      // the card's hours on «Линия дня» light under the hand (day/hot.ts)
      data-task={present ? rowKey : undefined}
      data-cursor={cursor ? "" : undefined}
      aria-current={chosen ? "true" : undefined}
      onClick={(event) => {
        if ((event.target as Element).closest("button, a")) return;
        onOpen();
      }}
      onContextMenu={onMenu}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className="day-tc"
    >
      {children}
    </motion.div>
  );
}

const MotionLink = motion.create(Link);

/**
 * A quiet card that leads on: «…ещё 3 — разобрать по одной», the departments' line. A link, so the
 * walk of ← / → and the drag treat it as a card.
 */
function LinkCard({ ref, href, keys, testId, className = "", children }: { ref?: Ref<HTMLAnchorElement>; href: string; keys: string; testId?: string; className?: string; children: ReactNode }) {
  const present = useIsPresent();
  return (
    <MotionLink
      ref={ref}
      href={href}
      prefetch
      draggable={false}
      layout="position"
      layoutDependency={keys}
      transition={MOVE}
      initial={ROW_FROM}
      animate={ROW_IN}
      exit={ROW_OUT}
      data-carousel-item={present ? "" : undefined}
      data-testid={present ? testId : undefined}
      className={`day-tc day-tc-link ${className}`}
    >
      {children}
    </MotionLink>
  );
}

/** «…ещё N» at the end of a row: the figure, and where the rest is. */
function MoreCard({ ref, href, count, words, keys }: { ref?: Ref<HTMLAnchorElement>; href: string; count: number; words: string; keys: string }) {
  return (
    <LinkCard ref={ref} href={href} keys={keys} className="day-tc-more">
      <span className="day-tc-more-count nums">…ещё {count}</span>
      <span className="day-tc-more-words">{words}</span>
      <ArrowRight size={14} strokeWidth={2.25} aria-hidden className="day-tc-more-arrow" />
    </LinkCard>
  );
}

/** The person a card is about: the circle of «Люди» and the short name. */
function Who({ id, name, act }: { id: string | null | undefined; name: string | null | undefined; act?: { for: string; act: string } }) {
  // re-reads the company's names, so «Ерлан» becomes «Ерлан Б.» once the roster has come
  useNamesKey();
  const full = name ?? "";
  return (
    <span className="day-tc-who" data-act-for={act?.for} data-act={act?.act}>
      <Person id={id} name={full} size={24} />
      <span className="day-tc-name" title={full || undefined}>
        {full ? shortName(full) : "Без исполнителя"}
      </span>
    </span>
  );
}

/** The first line of a card: who, and at its right the sign of the task's stage. */
function CardTop({ who, sign }: { who: ReactNode; sign: ReactNode }) {
  return (
    <span className="day-tc-top">
      {who}
      <span className="day-tc-sign">{sign}</span>
    </span>
  );
}

function Title({ text }: { text: string }) {
  return (
    <span className="day-tc-title" title={text}>
      {text}
    </span>
  );
}

/**
 * The stage «Делегирована» of an order its holder passed down (D-269, `relayStage`), the reader's own
 * reading of it — the director's, a head's over his group's task, the holder's on his own order. Null
 * — the task's own stage.
 */
export type RelayOf = (task: TaskWithPeople) => RelayStage | null;

const NO_RELAY: RelayOf = () => null;

/** A card's sign: the stage's ring, «Делегирована» in its own colour with the doer's shape. */
function Sign({ task, relay, overdue }: { task: TaskWithPeople; relay: RelayStage | null; overdue: boolean }) {
  return <StageGlyph status={relay?.ring ?? task.status} overdue={overdue} tone={relay?.tone ?? null} size={16} />;
}

/** «Делегирована · Ерлан · в работе» under a card's title, in its colour: who has the work now. */
function RelayLine({ stage }: { stage: RelayStage }) {
  return (
    <span className="day-tc-line" style={{ color: TONE_VAR[stage.tone] }} title={stage.text} data-relay={stage.reader} data-testid="today-relay">
      {stage.text}
    </span>
  );
}

/**
 * «Ждут вас» (D-154, D-250): hand-ins, requests for time, questions, refusals — the queue's own
 * order, each card with who, what, what exactly waits and the reason's moves at hand; a click opens
 * the task in the panel. The late ones have a list of their own. After the tasks — disputes and
 * orders, which have no stack of their own. The block says what will come into it only when all of
 * it has really come: `failed` — the queue did not load (the screen says so in the hero's place, so
 * the block stays only for what it does have), `extrasUnknown` — disputes or orders did not.
 */
export function Decisions({
  items,
  limit,
  openId,
  cursorId,
  movesOf,
  onMove,
  onOpen,
  menuOf,
  onMenu,
  now,
  drafts,
  extras,
  failed,
  extrasNote,
  extrasUnknown,
  watching = false,
  links = DIRECTOR_LINKS,
  emptyWords = "Сданная работа, вопросы, просьбы о сроке и отказы встанут сюда",
  relayOf = NO_RELAY,
}: {
  items: readonly DeskItem[];
  limit: number;
  openId: string | null;
  /** the card under the keyboard's cursor: its buttons name their letters */
  cursorId: string | null;
  movesOf: (item: DeskItem) => Move[];
  onMove: (move: Move, item: DeskItem, target: HTMLElement) => void;
  onOpen: (id: string) => void;
  /** the card's «⋯» and right click: everything the task allows */
  menuOf: (item: DeskItem) => MenuItem[];
  onMenu: (item: DeskItem, event: MouseEvent) => void;
  /**
   * The panel takes the room. A card always has room for its moves, so the carousel looks the same
   * either way; kept for the screens that pass it.
   */
  compact?: boolean;
  now: Date;
  /** the tasks with an answer written and not sent */
  drafts: ReadonlySet<string>;
  extras: readonly ExtraDecision[];
  failed: boolean;
  /** disputes or orders did not load, or are an old copy */
  extrasNote: ReactNode;
  extrasUnknown: boolean;
  /** «Требует внимания» stands below (lib/tasks/attention.ts): an empty queue says nothing then */
  watching?: boolean;
  links?: WorkLinks;
  /** what an empty block says will come into it */
  emptyWords?: string;
  /** an order passed down: its ring in the colour of «Делегирована» (the decision is the card's line) */
  relayOf?: RelayOf;
}) {
  const carousel = useDayCarousel();
  const shown = items.slice(0, limit);
  const moreTasks = items.length - shown.length;
  const extrasShown = extras.slice(0, EXTRAS_SHOWN);
  const moreExtras = extras.length - extrasShown.length;
  const nothing = items.length + extras.length === 0;
  if (failed && nothing) return null;
  // nothing to decide, yet something needs the director: no «ничего не ждёт» over it (D-194)
  if (watching && nothing && !extrasUnknown) return null;
  if (nothing && !extrasUnknown) {
    // the moment above has said that nothing waits: the block keeps its place as one line (D-194, D-250)
    return (
      <>
        <Folded icon={Inbox} sign="inbox" title="Ждут вас" words={emptyWords} testId="today-decisions" />
        {extrasNote}
      </>
    );
  }
  const keys = [...shown.map((item) => item.task.id), moreTasks, ...extrasShown.map((extra) => extra.key), moreExtras].join(" ");
  return (
    <Card ink="warn" testId="today-decisions" className="day-work">
      {/* the same words as the «Ждут вас» tab of «Задачи»; «Разобрать» goes through them one by one (D-160) */}
      <Head icon={Inbox} sign="inbox" title="Ждут вас" count={items.length + extras.length}>
        {items.length > 0 ? (
          <>
            {links.inbox ? <HeadLink href={links.inbox}>Разобрать по одной</HeadLink> : null}
            <HeadLink href={links.all}>Все в задачах</HeadLink>
          </>
        ) : null}
        <DayArrows of={carousel} />
      </Head>
      {nothing ? null : (
        <DayCarousel of={carousel} label="Ждут вас" testId="today-decisions-list">
          {shown.map((item) => {
            const id = item.task.id;
            return (
              <TaskCard
                key={id}
                keys={keys}
                rowKey={id}
                testId="today-decision"
                chosen={openId === id}
                cursor={cursorId === id}
                onOpen={() => onOpen(id)}
                onMenu={(event) => onMenu(item, event)}
              >
                <CardTop
                  who={<Who id={item.task.assignee_id} name={item.task.assignee?.full_name} act={{ for: id, act: "reassign handoff" }} />}
                  sign={<Sign task={item.task} relay={relayOf(item.task)} overdue={isOverdue(item.task, now)} />}
                />
                <Title text={item.task.title} />
                <DecisionLine item={item} now={now} draft={drafts.has(id)} />
                <span className="day-tc-moves">
                  <MoveRow className="min-w-0 flex-wrap" moves={movesOf(item)} onPress={(move, target) => onMove(move, item, target)} showKeys={cursorId === id} />
                  <span className="day-tc-more-btn">
                    <MoreButton items={() => menuOf(item)} taskId={id} />
                  </span>
                </span>
              </TaskCard>
            );
          })}
          {moreTasks > 0 ? <MoreCard key="more-tasks" keys={keys} href={links.inbox ?? links.all} count={moreTasks} words={links.inbox ? "разобрать по одной" : "в «Задачах»"} /> : null}
          {extrasShown.map((extra) => (
            <ExtraCard key={extra.key} extra={extra} keys={keys} />
          ))}
          {moreExtras > 0 ? <MoreCard key="more-extras" keys={keys} href={links.extras} count={moreExtras} words={links.extrasWords} /> : null}
        </DayCarousel>
      )}
      {extrasNote}
    </Card>
  );
}

/** The grey line of a decision; only a hand-in after the deadline takes the red pencil (D-158: a missed deadline is its one colour). */
function DecisionLine({ item, now, draft }: { item: DeskItem; now: Date; draft: boolean }) {
  const text = decisionLine(item.reason, item.task, now);
  return (
    <span className="day-tc-line" title={text}>
      {draft ? (
        <>
          <DraftMark />
          {" · "}
        </>
      ) : null}
      {decisionParts(item.reason, item.task, now).map((part, index) => (
        <Fragment key={index}>
          {index > 0 ? " · " : null}
          {part.tone ? (
            <span className="font-medium text-danger" data-testid="today-handin-late">
              {part.text}
            </span>
          ) : (
            part.text
          )}
        </Fragment>
      ))}
    </span>
  );
}

/** A dispute or an order among the decisions: the same card, its own moves, the card leads to where it is decided. */
function ExtraCard({ ref, extra, keys }: { ref?: Ref<HTMLDivElement>; extra: ExtraDecision; keys: string }) {
  const router = useRouter();
  // the main move first, as on every card of the row
  const moves = [...extra.moves].sort((a, b) => Number(b.main) - Number(a.main));
  return (
    <TaskCard ref={ref} keys={keys} testId={`today-${extra.kind}`} onOpen={() => router.push(extra.href)}>
      <CardTop
        who={<Who id={null} name={extra.name} />}
        sign={
          extra.glyph ?? (
            <span className="flex h-4 w-4 items-center justify-center text-warn">
              <Icon name={extra.kind === "dispute" ? "hand" : "check"} size={14} />
            </span>
          )
        }
      />
      <Title text={extra.title} />
      <span className="day-tc-line" title={extra.line} style={extra.lineTone ? { color: TONE_VAR[extra.lineTone] } : undefined} data-relay={extra.lineTone ? "holder" : undefined}>
        {extra.line}
      </span>
      <span className="day-tc-moves">
        <span className="flex min-w-0 flex-wrap items-center gap-1">
          {moves.map((move) => (
            <MiniButton key={move.key} label={move.label} main={move.main} disabled={move.busy} onPress={move.onPress} testId={`today-${extra.kind}-${move.key}`} />
          ))}
        </span>
      </span>
    </TaskCard>
  );
}

/** A task that needs the director without waiting for his decision (lib/tasks/attention.ts). */
export type WatchItem = { task: BoardTask; reason: AttentionReason };

/**
 * «Требует внимания» (D-194, D-250): what the verdict holds besides the decisions and the late ones —
 * an order lying untaken for half an hour, a holder whose pushes do not reach, a deadline within the
 * hour. Each card says why in words and offers its one move: «Напомнить» (or when the last reminder
 * went), «Срок»; a push that will not reach has no «Напомнить» — the card asks for a call. The
 * departments' line, when there is one, is the row's first card.
 */
export function Attention({
  items,
  departments = null,
  openId,
  moveOf,
  telOf,
  onMove,
  onOpen,
  menuOf,
  onMenu,
  now,
  relayOf = NO_RELAY,
}: {
  items: readonly WatchItem[];
  /**
   * The one line about the departments that reaches the director unasked (CONTRACT §0.5, D-224):
   * «В отделах: 2 просрочены больше 2 дней», leading to «Задачи → Отделы».
   */
  departments?: { text: string; href: string } | null;
  openId: string | null;
  moveOf: (item: WatchItem) => Move | null;
  /** the holder's number when the push will not reach: «Позвонить» takes the move's place */
  telOf?: (item: WatchItem) => string | null;
  onMove: (move: Move, task: BoardTask, target: HTMLElement) => void;
  onOpen: (id: string) => void;
  menuOf: (task: BoardTask) => MenuItem[];
  onMenu: (task: BoardTask, event: MouseEvent) => void;
  now: Date;
  /** an order passed down: its ring in the colour of «Делегирована» */
  relayOf?: RelayOf;
}) {
  const carousel = useDayCarousel();
  if (items.length === 0 && !departments) return null;
  const keys = [departments ? "departments" : "", ...items.map((item) => item.task.id)].join(" ");
  return (
    <Card ink="sky" testId="today-attention" className="day-work">
      <Head icon={Eye} title="Требует внимания" count={items.length + (departments ? 1 : 0)}>
        {items.length > 0 ? <HeadLink href="/desk/tasks?tab=working">В задачах</HeadLink> : null}
        <DayArrows of={carousel} />
      </Head>
      <DayCarousel of={carousel} label="Требует внимания">
        {departments ? (
          <LinkCard key="departments" keys={keys} href={departments.href} testId="today-departments-stale" className="day-tc-dept">
            <span className="day-tc-top">
              <span aria-hidden className="day-tc-dept-sign">
                <Building2 size={16} strokeWidth={2.25} />
              </span>
              <span className="day-tc-name">Отделы</span>
            </span>
            <Title text={departments.text} />
            <span className="day-tc-foot">
              в «Задачах»
              <ArrowRight size={14} strokeWidth={2.25} aria-hidden className="day-tc-more-arrow" />
            </span>
          </LinkCard>
        ) : null}
        {items.map((item) => {
          const id = item.task.id;
          const move = moveOf(item);
          const tel = telOf?.(item) ?? null;
          const line = attentionLine(item.reason, item.task, now) ?? "";
          const relay = relayOf(item.task);
          return (
            <TaskCard
              key={id}
              keys={keys}
              rowKey={id}
              testId="today-attention-row"
              chosen={openId === id}
              onOpen={() => onOpen(id)}
              onMenu={(event) => onMenu(item.task, event)}
            >
              <CardTop who={<Who id={item.task.assignee_id} name={item.task.assignee?.full_name} />} sign={<Sign task={item.task} relay={relay} overdue={isOverdue(item.task, now)} />} />
              <Title text={item.task.title} />
              {/* an order already passed down is no «не принята с …» by its own status: it is where its doer is */}
              {relay && item.reason === "unaccepted" ? (
                <RelayLine stage={relay} />
              ) : (
                <span className="day-tc-line" data-tone="warn" title={line} data-testid="today-attention-line">
                  {line}
                </span>
              )}
              <span className="day-tc-moves">
                {tel ? <CallButton tel={tel} /> : move ? <MoveButton move={move} onPress={(pressed, target) => onMove(pressed, item.task, target)} showKey={false} /> : null}
                <span className="day-tc-more-btn">
                  <MoreButton items={() => menuOf(item.task)} taskId={id} />
                </span>
              </span>
            </TaskCard>
          );
        })}
      </DayCarousel>
    </Card>
  );
}

/**
 * «Просрочено» (D-154, D-250): every late task with how late as the card's strong fact, in the red
 * pencil, and its one move — «Напомнить», or when the last reminder went.
 */
export function Overdue({
  items,
  openId,
  cursorId,
  movesOf,
  onMove,
  onOpen,
  menuOf,
  onMenu,
  now,
  drafts,
  href = DIRECTOR_LINKS.overdue,
  relayOf = NO_RELAY,
}: {
  items: readonly DeskItem[];
  openId: string | null;
  cursorId: string | null;
  movesOf: (item: DeskItem) => Move[];
  onMove: (move: Move, item: DeskItem, target: HTMLElement) => void;
  onOpen: (id: string) => void;
  menuOf: (item: DeskItem) => MenuItem[];
  onMenu: (item: DeskItem, event: MouseEvent) => void;
  now: Date;
  drafts: ReadonlySet<string>;
  /** where «В задачах» leads (`WorkLinks.overdue`) */
  href?: string;
  /** an order passed down: «Делегирована · Ерлан · в работе» under its title */
  relayOf?: RelayOf;
}) {
  const carousel = useDayCarousel();
  if (items.length === 0) return null;
  const keys = items.map((item) => item.task.id).join(" ");
  return (
    <Card ink="pencil" testId="today-overdue" className="day-work">
      <Head icon={AlarmClock} title="Просрочено" count={items.length}>
        <HeadLink href={href}>В задачах</HeadLink>
        <DayArrows of={carousel} />
      </Head>
      <DayCarousel of={carousel} label="Просрочено">
        {items.map((item) => {
          const id = item.task.id;
          const [nudge] = movesOf(item);
          // the list's head says «Просрочено»: a card says by how much — «на 1 день 3 ч»
          const late = decisionLine("overdue", { ...item.task, nudged_at: null }, now).replace(/^просрочено /, "");
          const relay = relayOf(item.task);
          return (
            <TaskCard
              key={id}
              keys={keys}
              rowKey={id}
              testId="today-overdue-row"
              chosen={openId === id}
              cursor={cursorId === id}
              onOpen={() => onOpen(id)}
              onMenu={(event) => onMenu(item, event)}
            >
              <CardTop who={<Who id={item.task.assignee_id} name={item.task.assignee?.full_name} />} sign={<Sign task={item.task} relay={relay} overdue />} />
              <Title text={item.task.title} />
              {relay ? <RelayLine stage={relay} /> : null}
              <span className="day-tc-late">
                <span className="day-tc-late-words nums" data-act-for={id} data-act="extend retime">
                  {late}
                </span>
                {drafts.has(id) ? <DraftMark /> : null}
              </span>
              <span className="day-tc-moves">
                {nudge ? <MoveButton move={nudge} onPress={(move, target) => onMove(move, item, target)} showKey={cursorId === id} /> : null}
                <span className="day-tc-more-btn">
                  <MoreButton items={() => menuOf(item)} taskId={id} />
                </span>
              </span>
            </TaskCard>
          );
        })}
      </DayCarousel>
    </Card>
  );
}

/**
 * «Только что отправлено» (D-164, D-250): what the director gave in the last half hour, newest
 * first — the order line's work is found again on the home, with where it stands now.
 */
export function JustSent({
  tasks,
  now,
  onOpen,
  openId,
  relayOf = NO_RELAY,
}: {
  tasks: readonly TaskWithPeople[];
  now: Date;
  onOpen: (id: string) => void;
  openId: string | null;
  /** an order passed down: «делегирована · Ерлан · в работе» for where it stands */
  relayOf?: RelayOf;
}) {
  const carousel = useDayCarousel();
  if (tasks.length === 0) return null;
  const keys = tasks.map((task) => task.id).join(" ");
  return (
    <Card ink="pen" testId="today-just-sent" className="day-work">
      <Head icon={Send} title="Только что отправлено" count={tasks.length}>
        <DayArrows of={carousel} />
      </Head>
      <DayCarousel of={carousel} label="Только что отправлено">
        {tasks.map((task) => {
          const relay = relayOf(task);
          return (
            <TaskCard key={task.id} keys={keys} rowKey={task.id} testId="today-sent-row" chosen={openId === task.id} onOpen={() => onOpen(task.id)}>
              <CardTop who={<Who id={task.assignee_id} name={task.assignee?.full_name} />} sign={<Sign task={task} relay={relay} overdue={isOverdue(task, now)} />} />
              <Title text={task.title} />
              <span className="day-tc-line" style={relay ? { color: TONE_VAR[relay.tone] } : undefined} data-relay={relay?.reader}>
                {sentLine(task, now, relay)}
              </span>
            </TaskCard>
          );
        })}
      </DayCarousel>
    </Card>
  );
}

/**
 * «отправлена в 14:05 · ещё не принята»: when it went and where it stands now; an order passed down
 * stands at «делегирована · Ерлан · в работе».
 */
function sentLine(task: TaskWithPeople, now: Date, relay: RelayStage | null = null): string {
  const when = humanAqtobe(new Date(task.created_at), now);
  const sent = when.startsWith("сегодня ") ? `в ${when.slice("сегодня ".length)}` : when;
  const stage = relay ? relaySmall(relay) : task.status === "sent" ? "ещё не принята" : DESK_STATUS_LABEL[task.status].toLowerCase();
  return `отправлена ${sent} · ${stage}`;
}

/**
 * «В работе» (D-251): the team's work on the director's orders that goes on without him — taken, not
 * waiting for his move, not held — the nearest deadline first, none last (the screen chooses and
 * orders them). A quiet list: the deadline is each card's fact, the only move is «⋯»; a late task
 * stands in «Просрочено», so nothing here is red. On a day when nothing waits for him it is what the
 * work column has to show.
 */
export function Working({
  tasks,
  total,
  openId,
  onOpen,
  menuOf,
  onMenu,
  now,
  href = "/desk/tasks?tab=working",
  relayOf = NO_RELAY,
}: {
  /** the cards of the row, nearest deadline first */
  tasks: readonly TaskWithPeople[];
  /** how many there are in all: the head's count; past `tasks` the row ends with «…ещё N» */
  total: number;
  openId: string | null;
  onOpen: (id: string) => void;
  /** the card's «⋯» and right click: everything the task allows */
  menuOf: (task: TaskWithPeople) => MenuItem[];
  onMenu: (task: TaskWithPeople, event: MouseEvent) => void;
  now: Date;
  /** «Все в задачах» and «…ещё N» */
  href?: string;
  /** an order passed down: «Делегирована · Ерлан · в работе» under its title */
  relayOf?: RelayOf;
}) {
  const carousel = useDayCarousel();
  if (tasks.length === 0) return null;
  const more = Math.max(0, total - tasks.length);
  const keys = [...tasks.map((task) => task.id), more].join(" ");
  return (
    <Card ink="ok" testId="today-working" className="day-work">
      <Head icon={ListChecks} sign="tasks" title="В работе" count={Math.max(total, tasks.length)}>
        <HeadLink href={href}>Все в задачах</HeadLink>
        <DayArrows of={carousel} />
      </Head>
      <DayCarousel of={carousel} label="В работе" testId="today-working-list">
        {tasks.map((task) => {
          const relay = relayOf(task);
          return (
            <TaskCard key={task.id} keys={keys} rowKey={task.id} testId="today-working-row" chosen={openId === task.id} onOpen={() => onOpen(task.id)} onMenu={(event) => onMenu(task, event)}>
              {/* the stage by its ring only: the list never says «late» in red */}
              <CardTop who={<Who id={task.assignee_id} name={task.assignee?.full_name} act={{ for: task.id, act: "reassign handoff" }} />} sign={<Sign task={task} relay={relay} overdue={false} />} />
              <Title text={task.title} />
              {relay ? <RelayLine stage={relay} /> : null}
              <span className="day-tc-due-foot">
                <DueFact task={task} now={now} />
                <span className="day-tc-more-btn">
                  <MoreButton items={() => menuOf(task)} taskId={task.id} />
                </span>
              </span>
            </TaskCard>
          );
        })}
        {more > 0 ? <MoreCard key="more" keys={keys} href={href} count={more} words="в «Задачах»" /> : null}
      </DayCarousel>
    </Card>
  );
}

/** An hour as `humanAqtobe` says it: «18:00». */
const HOUR = /^\d{1,2}:\d{2}$/;

/**
 * A deadline as a card's fact, the figure of «Задачи» (D-240) on one line: the hour large and the day
 * before it — «сегодня до 18:00» (the day in the pen), «завтра до 12:00», «пн до 10:00»; a date past
 * the week large and the hour after it — «15.12 до 18:00»; «без срока», «срочно» in a word.
 */
function DueFact({ task, now }: { task: TaskWithPeople; now: Date }) {
  const due = deadlineLabel(task, now);
  const urgent = due.none && task.priority === "high";
  const when = due.none ? null : dueFigure(due.text);
  return (
    <span className="day-tc-due" data-act-for={task.id} data-act="extend retime" title={urgent ? TEXT.urgent : due.none ? due.text : `срок ${due.text}`} data-testid="today-working-due">
      {!when ? (
        <span className="day-tc-due-none" data-urgent={urgent ? "" : undefined}>
          {urgent ? TEXT.urgent : due.text}
        </span>
      ) : HOUR.test(when.figure) ? (
        <>
          <span className="day-tc-due-word">
            <span className="day-tc-due-day" data-today={when.word === "сегодня" ? "" : undefined}>
              {when.word}
            </span>{" "}
            до
          </span>
          <span className="day-tc-due-figure nums">{when.figure}</span>
        </>
      ) : (
        <>
          <span className="day-tc-due-figure nums">{when.figure}</span>
          <span className="day-tc-due-word nums">до {when.word}</span>
        </>
      )}
    </span>
  );
}

/**
 * The day's report of a person in a word: when it came, or that the day closed without it. A
 * report not due yet says nothing here: «Отчёты сегодня» beside it names those still to hand in.
 */
export function reportWord(row: TeamDayRow | undefined, now: Date): string | null {
  if (!row) return null;
  if (row.state === "submitted" && row.report?.submitted_at) return `отчёт ${humanAqtobe(new Date(row.report.submitted_at), now).replace(/^сегодня /, "")}`;
  if (row.state === "missed") return "нет отчёта";
  return null;
}
