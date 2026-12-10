import { headReasons } from "@/lib/desk/head";
import { stageOf, waitingTone, type HomeStage } from "@/lib/home/stage";
import { shortName } from "@/lib/people/names";
import type { BoardTask } from "@/lib/pulse/board";
import { awayOf, deciderOf, delegatesByParent, doerStatus, type Away, type HeadTree, type Reach } from "@/lib/tasks/department";
import { awayNotice, decisionsOf, departmentLane, headScreen, headWaitingCount, oneCardPerWork } from "@/lib/tasks/head-view";
import { AWAY_WORD } from "@/lib/tasks/issued";
import { awaitsMyMove } from "@/lib/tasks/my-move";
import { directorScreen, yoursSections, type StatusScreen } from "@/lib/tasks/overview";
import type { Me } from "@/lib/tasks/queries";
import type { DeskItem, DeskReason } from "@/lib/tasks/reasons";
import { pluralRu } from "@/lib/tasks/status-text";
import type { Tone } from "@/lib/tasks/tone";

import { checkedBy, doerOf, handedWords, ownChain, passedWords, type ChainOrder, type CheckedBy, type OwnChain, type Passing } from "./relay";

/**
 * A head's home (D-264): the department's work as his dashboard reads it. Nothing is decided here —
 * the rows go through the very rules of his «Отдел» (`departmentLane`, the reasons of «Ждут меня»,
 * `oneCardPerWork`, `directorScreen` in the head's words), so a number on the home, on the «Дела»
 * tab and in «Отдел» is one number. Pure: the screen reads the queries, this folds them.
 */

type Who = Pick<Me, "userId" | "role">;

/** The head's own order as the home needs it: does it wait for his move, is it out of his hands. */
type OwnTask = ChainOrder;

/** The stages of his own order that call him, in the order they stand on top of the home. */
const OWN_CALLS: readonly HomeStage[] = ["waiting", "rework", "overdue", "soon"];

const dueAt = (task: { deadline: string | null }) => (task.deadline ? new Date(task.deadline).getTime() : Number.POSITIVE_INFINITY);

/**
 * The head's own orders that call him (D-264): a new one waits for «Принял», one came back for
 * rework, one is late, one has its deadline hours away (`SOON_MS` of `lib/home/stage`) — the cards that stand on top of his home,
 * in their order. An order he passed down is somebody else's deed while it goes in time
 * (`delegated`, D-223): it calls him again only when it comes back or runs late. Late and passed
 * down, with its subtask's own card among his decisions (`answeredBelow` — late too, handed in,
 * refused): that card, with its keys, is his move — one work, one loud card (D-269, H2); the order
 * stays in «Делегировано», red.
 */
export function ownCalling<T extends OwnTask>(own: readonly T[], now: Date, delegated: (id: string) => boolean = () => false, answeredBelow: (id: string) => boolean = () => false): { task: T; stage: HomeStage }[] {
  const calling: { task: T; stage: HomeStage; index: number }[] = [];
  own.forEach((task, index) => {
    const stage = stageOf(task, now);
    if (!stage || !OWN_CALLS.includes(stage)) return;
    if (stage === "soon" && delegated(task.id)) return;
    if (stage === "overdue" && delegated(task.id) && answeredBelow(task.id)) return;
    calling.push({ task, stage, index });
  });
  return calling
    .sort((a, b) => OWN_CALLS.indexOf(a.stage) - OWN_CALLS.indexOf(b.stage) || dueAt(a.task) - dueAt(b.task) || a.index - b.index)
    .map(({ task, stage }) => ({ task, stage }));
}

/** The numbers of the tiles — each the same as a segment of «Отдел»'s status bar, or a pile of its tabs. */
export type TeamFigures = {
  /** «Ждут меня» of «Отдел»: decisions and late tasks — the status screen's big number */
  yours: number;
  /** handed in, refused, a question, a request for time — the number of the «Отдел» chip (`decisionsOf`) */
  decisions: number;
  /** by reason, for the words under the number */
  review: number;
  time: number;
  question: number;
  declined: number;
  /** late tasks he runs — «просрочена» of the bar */
  late: number;
  /** taken and in hand — «в работе» of the bar */
  working: number;
  /** given and not taken — «не приняты» of the bar */
  untaken: number;
  /** of the untaken: waiting past the grace, or their holder's pushes do not reach — they need him */
  untakenStale: number;
  /** of those: their holder's pushes do not reach — fresh or not, they are not «давно» */
  untakenBlind: number;
  /** of the work in hand: a deadline within the hour — it needs him before it is late */
  soon: number;
  /** held for the morning */
  scheduled: number;
  /** handed in or refused where somebody else decides (a group's own head) */
  aside: number;
  /** everything open on the screen */
  open: number;
  /** accepted today and in the last seven days */
  closedToday: number;
  closedWeek: number;
  /** his own orders waiting for his move — the «Мои дела» chip */
  own: number;
  /** his own orders that are open at any stage — the cards on top and the ones under «Ваши дела» together */
  ownOpen: number;
  /** his own orders that call him on the home (`ownCalling`): the cards on top, the verdict's piece about himself */
  ownCalls: number;
  /** of them: late */
  ownLate: number;
  /** of them: new, waiting for his «Принял» */
  ownFresh: number;
  /** of them: returned for rework */
  ownRework: number;
  /** his own orders passed down that do not call him — the cards of «Делегировано» (`ownChain`) */
  ownPassed: number;
  /** his own orders handed in, waiting for the check above — the cards of «Сдано директору» */
  ownHanded: number;
  /** who checks those: the director, a head above, both kinds; null — nothing is handed in */
  ownHandedBy: CheckedBy | null;
  /** the «Дела» tab's and the app icon's number: his own moves and the department's decisions */
  badge: number;
};

export type TeamDesk<T extends BoardTask, O extends OwnTask = OwnTask> = {
  /** every row of «Отдел»: the department's tasks and whatever else his people hold */
  all: T[];
  /** the same, one card per work — the list of «Отдел» */
  listed: T[];
  quiet: ReadonlySet<string>;
  far: ReadonlySet<string>;
  /** why a task waits for him, by id («Ждут меня») */
  reasons: ReadonlyMap<string, DeskReason>;
  /** the live subtask of each task passed down */
  delegates: ReadonlyMap<string, T>;
  /** his own order is passed down — its live subtask, or «Делегировать» on its way to the server */
  passedDown: (id: string) => boolean;
  /** his own orders out of his hands: passed down, handed in — a block of their own on the home */
  chain: OwnChain<O>;
  /** «Ждут меня» in the queue's order: what only he can move first, the late ones last */
  queue: DeskItem[];
  /** the orders he runs that nobody has taken for long, or whose holder pushes do not reach — «Напомнить» is for these */
  stale: ReadonlySet<string>;
  /** the tasks behind each tile, counted the way the tile is: a tile's number is the length of its list */
  slices: TeamSlices<T>;
  /** the status screen of «Отдел», in the head's words */
  screen: StatusScreen;
  figures: TeamFigures;
  /** he is away himself (D-236): who decides meanwhile, in words; null — at work */
  away: string | null;
  /** the heads he decides for while they are away (D-236); empty — nobody */
  standsFor: StoodFor[];
};

/** A head who is away and whose department's work waits for the reader meanwhile (D-236). */
export type StoodFor = { id: string; name: string; away: Away };

/**
 * Whom the head stands in for now (D-236): every head of a department under him who is on vacation
 * or on sick leave while he is the nearest head at work above (`deciderOf` — the rule the tasks'
 * owner is found by). Read off the tree alone, so the home says it whether or not that department
 * has anything open. Away himself, he stands in for nobody.
 */
export function standingInFor(me: Who, tree: HeadTree | null | undefined): StoodFor[] {
  if (!tree || me.role !== "manager") return [];
  const people = tree.people ?? [];
  const byId = new Map(people.map((person) => [person.id, person]));
  const stood = new Map<string, StoodFor>();
  for (const department of tree.departments) {
    const head = department.head_id ? byId.get(department.head_id) : undefined;
    const away = awayOf(head);
    if (!head || !away || head.id === me.userId || head.is_active === false || stood.has(head.id)) continue;
    if (deciderOf(department.id, tree.departments, people) === me.userId) stood.set(head.id, { id: head.id, name: head.full_name ?? "", away });
  }
  return [...stood.values()];
}

/**
 * «Ерлан в отпуске — решения по отделу сейчас принимаете вы» — the quiet line under the state of
 * whoever stands in (D-236): the words of `awayNotice`, which the away head reads on his own
 * screen, said from the other side. Null — he stands in for nobody.
 */
export function standInNotice(stood: readonly StoodFor[]): string | null {
  if (stood.length === 0) return null;
  const who = stood.map((one) => `${shortName(one.name) || "Руководитель"} ${AWAY_WORD[one.away]}`).join(", ");
  return `${who} — решения по ${stood.length === 1 ? "отделу" : "отделам"} сейчас принимаете вы`;
}

/** The tasks a tile of the home counts — what a tap on the tile lists. */
export type TeamSlices<T> = {
  /** «Просрочено»: late tasks he runs */
  late: T[];
  /** «Не приняты»: given and not taken, by the one who does the work */
  untaken: T[];
  /** «В работе»: taken and in hand */
  working: T[];
  /** «На проверке»: handed in, waiting for his «Принять» */
  review: T[];
};

const segment = (screen: StatusScreen, key: string) => screen.segments.find((one) => one.key === key)?.count ?? 0;

const byDeadline = (a: { deadline: string | null }, b: { deadline: string | null }) => dueAt(a) - dueAt(b);

/**
 * The department's work folded for the home. `rows` — `useHeadTasks`; `own` — the head's own orders
 * (his board); `noPush` — whose pushes do not reach them (`useBranchPushReach`): an order to them
 * needs him at once, as on «Отдел» of the director; `passing` — «Делегировать» tapped and on its way
 * (`useDelegatingStore`): the order is passed down from the tap on.
 */
export function teamDesk<T extends BoardTask, O extends OwnTask = OwnTask>(
  rows: readonly T[],
  own: readonly O[],
  me: Who,
  reach: Reach,
  tree: HeadTree | null | undefined,
  now: Date,
  { noPush, passing = {} }: { noPush?: ReadonlySet<string>; passing?: Passing } = {},
): TeamDesk<T, O> {
  const lane = departmentLane(rows, me, reach, tree);
  // the reasons of «Ждут меня»: only what he runs and is the nearest head of (D-224)
  const reasons = headReasons(lane.all, me, reach, now, tree);
  const listed = oneCardPerWork(lane.all, (id) => reasons.has(id));
  const delegates = delegatesByParent(rows);
  const away = awayNotice(me, tree);
  // what he is called by is counted loudly, what he only sees — calmly (the screen of «Отдел»)
  const isHeard = (task: T) => !lane.quiet.has(task.id) && (Boolean(away) || !lane.far.has(task.id));
  const split = lane.quiet.size > 0 || lane.far.size > 0;
  const heard = split ? listed.filter(isHeard) : listed;
  const seen = split ? listed.filter((task) => !isHeard(task)) : [];
  const screen = headScreen(directorScreen(heard, reasons, now, { noPush, doers: delegates, seen }));

  const items: DeskItem[] = [];
  for (const task of listed) {
    const reason = reasons.get(task.id);
    if (reason) items.push({ task, reason });
  }
  const queue = yoursSections(items).flatMap((section) => section.tasks.map((task) => ({ task, reason: reasons.get(task.id) as DeskReason })));

  // the tiles' own lists, by the very split the status screen counts with (`directorScreen`): a task
  // with a reason is late or a decision; the rest stand at the stage of whoever does the work
  const slices: TeamSlices<T> = { late: [], untaken: [], working: [], review: [] };
  for (const task of [...heard, ...seen]) {
    const reason = isHeard(task) ? (reasons.get(task.id) ?? null) : null;
    if (reason === "overdue") slices.late.push(task);
    else if (reason === "review") slices.review.push(task);
    else if (!reason) {
      const status = doerStatus(task, delegates.get(task.id));
      if (status === "sent") slices.untaken.push(task);
      else if (status === "accepted" || status === "in_progress" || status === "rework") slices.working.push(task);
    }
  }
  slices.late.sort(byDeadline);
  slices.working.sort(byDeadline);
  slices.review.sort(byDeadline);
  slices.untaken.sort((a, b) => a.created_at.localeCompare(b.created_at));

  const by = (reason: DeskReason) => queue.filter((item) => item.reason === reason).length;
  const late = segment(screen, "overdue");
  const waiting = segment(screen, "waiting");
  const ownMoves = own.filter((task) => awaitsMyMove(task, now)).length;
  const passedDown = (id: string) => delegates.has(id) || id in passing;
  // away himself, nothing calls him — his own orders included (D-236)
  // the subtask of his order is among his decisions: its card is the move (`ownCalling`)
  const queued = new Set(queue.map((item) => item.task.id));
  const answeredBelow = (id: string) => {
    const sub = delegates.get(id);
    return sub !== undefined && queued.has(sub.id);
  };
  const calling = away ? [] : ownCalling(own, now, passedDown, answeredBelow);
  // what of his own is out of his hands: passed down, handed in — what calls him stands on top instead
  const chain = ownChain(own, now, new Set(calling.map((one) => one.task.id)), doerOf(delegates, passing));
  const attention = screen.attention?.counts;
  const figures: TeamFigures = {
    yours: late + waiting,
    decisions: decisionsOf(lane.all, me, reach, tree).length,
    review: by("review"),
    time: by("time"),
    question: by("question"),
    declined: by("declined"),
    late,
    working: segment(screen, "working"),
    untaken: segment(screen, "unseen"),
    untakenStale: (attention?.unaccepted ?? 0) + (attention?.no_push ?? 0),
    untakenBlind: attention?.no_push ?? 0,
    soon: attention?.soon ?? 0,
    scheduled: segment(screen, "scheduled"),
    aside: segment(screen, "aside"),
    open: screen.open,
    closedToday: screen.closedToday,
    closedWeek: screen.closedWeek,
    own: ownMoves,
    ownOpen: own.filter((task) => stageOf(task, now) !== null).length,
    ownCalls: calling.length,
    ownLate: calling.filter((one) => one.stage === "overdue").length,
    ownFresh: calling.filter((one) => one.stage === "waiting").length,
    ownRework: calling.filter((one) => one.stage === "rework").length,
    ownPassed: chain.passed.length,
    ownHanded: chain.handed.length,
    ownHandedBy: checkedBy(chain.handed),
    badge: headWaitingCount(own, lane.all, me, reach, now, tree),
  };
  const stale = new Set((screen.attention?.items ?? []).filter((item) => item.reason === "unaccepted" || item.reason === "no_push").map((item) => item.id));
  return { all: lane.all, listed, quiet: lane.quiet, far: lane.far, reasons, delegates, passedDown, chain, queue, stale, slices, screen, figures, away, standsFor: away ? [] : standingInFor(me, tree) };
}

/** A group of «Ждут меня» on the home: the late, or what waits for his decision. */
export type MoveGroup = { key: "late" | "decisions"; items: DeskItem[] };

/**
 * «Ждут меня» as the home lays it out (D-264): the late in a group of their own, then what waits for
 * his decision — the order the verdict names them in, so the first red words of the line are the
 * first red cards under it. Each group's length is its tile's number and the verdict's. Inside a
 * group — the queue's own order. An empty group is not there.
 */
export function moveGroups(queue: readonly DeskItem[]): MoveGroup[] {
  const late = queue.filter((item) => item.reason === "overdue");
  const decisions = queue.filter((item) => item.reason !== "overdue");
  const groups: MoveGroup[] = [
    { key: "late", items: late },
    { key: "decisions", items: decisions },
  ];
  return groups.filter((group) => group.items.length > 0);
}

/**
 * The card that stands open by itself: the first decision — it is settled in one tap («Принять») —
 * and, with no decision waiting, the first late task. Null — nothing waits.
 */
export function openByItself(groups: readonly MoveGroup[]): string | null {
  const first = groups.find((group) => group.key === "decisions") ?? groups[0];
  return first?.items[0]?.task.id ?? null;
}

/** A piece of the home's one line: its words, the colour of what it says, and what it counts. */
export type VerdictPart = { text: string; tone: Tone; key?: "own" | "late" | "decisions" | "untaken" | "soon" | "passed" | "handed" };

/** How the home's top reads at a glance: the tone of its light, one number, a phrase, a quiet line. */
export type TeamVerdict = {
  kind: "away" | "move" | "attention" | "calm" | "waiting" | "empty";
  tone: Tone;
  /** the big number; null — a calm check instead */
  value: number | null;
  /**
   * The home in one line — its main word: «Отдел в порядке», «2 просрочки, 1 ждёт решения», «1 ждёт
   * вас лично». Its numbers are the numbers of the cards and the tiles under it.
   */
  headline: string;
  /** the same line by its pieces, each in the colour of what it says: the late red, his move amber, calm green */
  parts: VerdictPart[];
  /** what did not fit the line, said quietly under it: the line holds two things */
  rest: VerdictPart[];
  /** the upper line, in the tone */
  eyebrow: string;
  label: string;
  detail: string;
  /**
   * The quiet line under the state: what the calm consists of, who decides while he is away, how the
   * department is while only his own work calls him. Empty — the pieces have said everything.
   */
  under: string;
};

const one = (text: string, tone: Tone): { headline: string; parts: VerdictPart[]; rest: VerdictPart[] } => ({ headline: text, parts: [{ text, tone }], rest: [] });

/** How many things the one line says: a third makes it a paragraph. */
const LOUD = 2;

/**
 * The verdict over the head's home: the status screen of his «Отдел» as it is (one number on both),
 * named by what it asks of him — and his own orders with it: a head is somebody's employee too, and
 * while the director waits for his «Принял» the line is not green, whatever the department does.
 * Away himself (D-236) — nothing calls him: the screen is calm and says who decides meanwhile.
 */
export function teamVerdict(desk: Pick<TeamDesk<BoardTask>, "screen" | "figures" | "away">): TeamVerdict {
  const { screen, figures, away } = desk;
  if (away) {
    return { kind: "away", tone: "muted", value: figures.open > 0 ? figures.open : null, ...one("Вас замещают", "muted"), eyebrow: "Вас замещают", label: screen.label, detail: away, under: away };
  }
  const said = { tone: screen.tone, value: screen.value, eyebrow: screen.eyebrow, label: screen.label, detail: screen.detail };
  // his own orders out of his hands are work of the department all the same: passed down, handed in
  const chain = chainParts(figures);
  // the department by itself, as the line would read with nothing of his own calling
  const calm: Pick<TeamVerdict, "kind" | "tone" | "headline" | "parts" | "rest" | "eyebrow" | "label" | "detail" | "under"> =
    figures.open === 0
      ? chain.length > 0
        ? // nothing of the department's own is open, but his orders are with somebody: passed down — the
          // subtask is not there yet, or not read; handed in — the director checks it. The line names
          // them, never «задач нет» over their cards
          { kind: "waiting", ...said, tone: chain[0].tone, headline: chain.map((part) => part.text).join(", "), parts: chain, rest: [], eyebrow: "", label: "У отдела нет открытых задач", detail: "", under: "" }
        : // nothing to be glad or worried about: the light is grey with its words. With orders of his own
          // open the line speaks of the department alone — «задач нет» over «Ваши дела · 1» would not be true
          { kind: "empty", ...said, tone: "muted", ...one(figures.ownOpen > 0 ? "У отдела задач нет" : "Открытых задач нет", "muted"), eyebrow: "", label: "У отдела нет открытых задач", detail: "", under: "" }
      : figures.working > 0
        ? { kind: "calm", ...said, ...one("Отдел в порядке", "ok"), under: `${said.value} ${said.label} · ${said.detail}` }
        : // the word of «Отдел»'s own status screen for the same state
          { kind: "waiting", ...said, tone: "muted", ...one("Ждём ответа", "muted"), under: `${said.value} ${said.label} · ${said.detail}` };
  const troubled = figures.yours > 0 || Boolean(screen.attention && !screen.attention.ok);
  const own = ownPart(figures);
  if (!troubled && !own) return { ...said, ...calm };

  const department = troubled ? troubleParts(figures) : [];
  const all = [...(own ? [own] : []), ...(troubled && department.length === 0 ? [{ text: `${said.value} ${said.label}`, tone: said.tone }] : department)];
  const parts = all.slice(0, LOUD);
  return {
    kind: figures.yours > 0 || own ? "move" : "attention",
    ...said,
    tone: figures.late > 0 || figures.ownLate > 0 ? "danger" : troubled ? said.tone : (own?.tone ?? "warn"),
    headline: parts.map((part) => part.text).join(", "),
    parts,
    rest: all.slice(LOUD),
    // only his own work calls: how the department is, said quietly under it
    under: troubled
      ? ""
      : calm.kind === "calm"
        ? `${calm.headline} · ${said.value} ${said.label}`
        : calm.kind === "waiting"
          ? figures.open > 0
            ? `${said.value} ${said.label} · ответа пока нет`
            : calm.headline
          : "",
  };
}

const LATE: [string, string, string] = ["просрочка", "просрочки", "просрочек"];
// the words of the «ждут решения» segment of «Отдел»: what waits for him as the head
const DECIDE: [string, string, string] = ["ждёт решения", "ждут решения", "ждут решения"];
// …and what waits for him as somebody's employee
const OWN: [string, string, string] = ["ждёт вас лично", "ждут вас лично", "ждут вас лично"];
// «давно», as the overview of «Отдел» says it: the tile «Не приняты» counts the fresh ones too
const UNTAKEN: [string, string, string] = ["не принята давно", "не приняты давно", "не приняты давно"];
// …and the same orders when pushes do not reach whoever holds them: fresh or not, they are not «давно»
const UNTAKEN_BLIND: [string, string, string] = ["не принята — без уведомлений", "не приняты — без уведомлений", "не приняты — без уведомлений"];
const UNTAKEN_SOME: [string, string, string] = ["не принята", "не приняты", "не приняты"];
const SOON: [string, string, string] = ["срок близко", "срока близко", "сроков близко"];

const part = (key: NonNullable<VerdictPart["key"]>, count: number, forms: [string, string, string], tone: Tone): VerdictPart[] => (count > 0 ? [{ text: `${count} ${pluralRu(count, forms)}`, tone, key }] : []);

/**
 * His own orders that call him — the cards on top of the home, in the colour of the loudest of them
 * (`waitingTone`, the «Ждут вас» tile of an employee's home): red while one is late, else a new
 * order's, else a return's; only a deadline hours away — amber.
 */
function ownPart(figures: TeamFigures): VerdictPart | null {
  const tone = waitingTone({ overdue: figures.ownLate, fresh: figures.ownFresh, mine: figures.ownRework });
  return part("own", figures.ownCalls, OWN, tone)[0] ?? null;
}

/**
 * What of the department asks for the head, in the order its cards stand under the line: the late,
 * what waits for his decision, the orders nobody has taken for long (or whose holder pushes do not
 * reach), a deadline within the hour. Each number is a tile's.
 */
function troubleParts(figures: TeamFigures): VerdictPart[] {
  const waiting = figures.yours - figures.late;
  // «давно» only of what has waited past the grace: an order to somebody pushes do not reach needs him from the first minute
  const untaken = figures.untakenBlind === 0 ? UNTAKEN : figures.untakenBlind === figures.untakenStale ? UNTAKEN_BLIND : UNTAKEN_SOME;
  return [...part("late", figures.late, LATE, "danger"), ...part("decisions", waiting, DECIDE, "warn"), ...part("untaken", figures.untakenStale, untaken, "warn"), ...part("soon", figures.soon, SOON, "warn")];
}

/**
 * His own orders out of his hands, as pieces of the line: «1 делегирована» in the stage's colour,
 * «1 на проверке у директора» grey — the cards of the block under the decisions, by their number.
 */
function chainParts(figures: TeamFigures): VerdictPart[] {
  return [
    ...(figures.ownPassed > 0 ? [{ text: passedWords(figures.ownPassed), tone: "relay" as Tone, key: "passed" as const }] : []),
    ...(figures.ownHanded > 0 ? [{ text: handedWords(figures.ownHanded, figures.ownHandedBy), tone: "muted" as Tone, key: "handed" as const }] : []),
  ];
}
