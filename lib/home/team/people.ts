import { busyFirst, crewLanes, type CrewLane } from "@/lib/desk/crew-lanes";
import { branchDepartments, headWork } from "@/lib/desk/head-today";
import { personNow } from "@/lib/desk/tasks";
import { isLate, lookOf, type Look } from "@/lib/idle/look";
import { crewRowOf, groupByAssignee, tasksOf, withRelay } from "@/lib/idle/people";
import { alarmLoad, foldLoads, inHand, loadColor, ownRule, type WorkRow } from "@/lib/people/loads";
import { shortName } from "@/lib/people/names";
import { departmentBranch, type Department, type OrgPerson } from "@/lib/people/org";
import { absenceOf, isTeamMember, type Absence, type PresencePerson } from "@/lib/people/team";
import type { BoardTask } from "@/lib/pulse/board";
import { RELAY_SHORT, type RelayStep } from "@/lib/tasks/chain";
import type { HeadTree } from "@/lib/tasks/department";
import { IN_HAND } from "@/lib/tasks/lifecycle";
import type { Me } from "@/lib/tasks/queries";
import type { DeskReason } from "@/lib/tasks/reasons";
import type { Tone } from "@/lib/tasks/tone";

/**
 * The people of a head's branch on his home (D-264) — the circles of «Люди» of the computer's
 * «Сегодня» (D-253), on the phone. Nothing about «busy» or «free» is decided here: a person's circle
 * is `lookOf` over the rows of «Отдел» (the phone's own `CrewCircle`), their line and its colour are
 * `personNow` over the load as the head's alarm reads it (`alarmLoad`, D-234), the lanes are
 * `crewLanes` over his own tree (`branchDepartments`) — the very calls the computer makes. Pure: the
 * screen reads the queries, this folds them.
 */

type Who = Pick<Me, "userId" | "role">;

/** A card of the people's list as this module reads it. */
export type Staff = OrgPerson & PresencePerson;

/** Somebody with this many open tasks carries a lot: said by the name, never a colour of a state. */
export const HEAVY_LOAD = 5;

export type TeamPerson = {
  id: string;
  name: string;
  /** the colour of the line: red — his own late tasks, amber — his move or a deadline within a day (`personNow`) */
  ring: Tone | null;
  /** what to read about the person in one line, in the words of «Команда сейчас» */
  line: string;
  /** the line's first fact — «2 просрочки», «на проверке», «3 в работе»: what fits under a circle */
  word: string;
  /** trouble first (`personNow`) */
  rank: number;
  /** all the open work on them, whoever gave it */
  active: number;
  /** of it in hand — not handed in */
  taken: number;
  /** late tasks the head runs, as the line counts them */
  late: number;
  /** the phone's circle of this person (D-118): the colour of the stage, the ring, the badge */
  look: Look;
  /** the circle's «something to settle» is a deadline asked for, not a question: the badge is a clock, the «?» stays the question's */
  asksTime: boolean;
  /** on vacation, on sick leave, or out for a while */
  absence: Absence | null;
  /** pushes do not reach them: they see a task only by opening the app */
  noPush: boolean;
  /** carries a lot (`HEAVY_LOAD`) */
  heavy: boolean;
  /**
   * The circle is about an order of theirs passed down further (D-269): lime, and its word is
   * «делегирована · в работе» — the step of the work below, not the person's own load.
   */
  relay: boolean;
};

/** The step of the work below in a word under a circle — the doer's name does not fit there. */
const RELAY_STEP: Record<RelayStep, string> = { untaken: "ждёт принятия", working: "в работе", rework: "на доработке", handed: "сдано", refused: "отказ" };

type Lane<T extends BoardTask> = {
  all: readonly T[];
  quiet: ReadonlySet<string>;
  far: ReadonlySet<string>;
  reasons: ReadonlyMap<string, DeskReason>;
  /** the live subtask of each task passed down (`delegatesByParent`): its holder's circle wears the stage */
  delegates?: ReadonlyMap<string, BoardTask>;
};

const asWork = (task: BoardTask): WorkRow => ({
  id: task.id,
  title: task.title,
  assignee_id: task.assignee_id,
  author_id: task.author_id,
  department_id: task.department_id,
  delegated_from: task.delegated_from,
  deadline: task.deadline,
  status: task.status,
  created_at: task.created_at,
});

/** The count a red line starts with — the number the lane's head line sums (`lateOf` of the computer's block). */
const lateOf = (person: Pick<TeamPerson, "ring" | "line">) => (person.ring === "danger" ? Number.parseInt(person.line, 10) || 0 : 0);

/**
 * The people of the branch with what each is at. `staff` — the people's cards (`usePeople`); `lane` —
 * the head's «Отдел» as `teamDesk` folds it; `departments` — the company's (`useDepartments`):
 * they say what is the head's own to chase (`ownRule`), until they come nothing is red.
 */
export function teamPeople<T extends BoardTask>(
  staff: readonly Staff[],
  lane: Lane<T>,
  me: Who,
  branch: ReadonlySet<string>,
  departments: readonly Department[] | undefined,
  tree: HeadTree | null | undefined,
  now: Date,
  { unreached }: { unreached?: ReadonlySet<string> | null } = {},
): TeamPerson[] {
  const at = now.getTime();
  const loads = foldLoads(lane.all.filter((task) => IN_HAND.includes(task.status)).map(asWork), ownRule(me, departments, tree ?? undefined), at);
  // what he sees and does not run — the director's orders, a group's own work — keeps the person
  // busy, never his alarm (D-224, D-234)
  // an order passed down further wears its stage on its holder's circle, as on the computer's «Люди» (`withRelay`)
  const crew = tasksOf(
    lane.all.map((task) => withRelay(crewRowOf(task, me.userId, { department: lane.quiet.has(task.id) || lane.far.has(task.id), from: task.author?.full_name ?? null }), task, lane.delegates?.get(task.id))),
    at,
  );
  const runs = groupByAssignee(headWork(lane.all, lane.quiet, lane.reasons, [], now).runs.filter((task) => !lane.far.has(task.id)));
  return staff
    .filter((person) => branch.has(person.id) && isTeamMember(person))
    .map((person): TeamPerson => {
      const load = alarmLoad(loads[person.id]);
      const mine = runs.get(person.id) ?? [];
      const state = personNow(person, load, loadColor(load, person.availability === "active", at), mine, lane.reasons, now);
      const active = Math.max(load?.active ?? 0, mine.length);
      // all the person holds is handed in to somebody else (a group's head, the director): the line of
      // «Команда сейчас» counts neither as «в работе» nor as his «на проверке» and comes without a word.
      // What waits for the head is «ждут решения» on this screen, as in its line and on its tile
      const line = state.line.replace(/^ · /, "").replace(/^(\d+) (ждёт|ждут) вас/, "$1 $2 решения") || HANDED_IN;
      const cut = line.indexOf(" · ");
      const said = { ring: state.ring, line };
      const open = (crew[person.id] ?? []).filter((task) => task.status !== "done");
      const look = lookOf(open);
      const settled = open.filter((task) => !task.department);
      // the loudest of their work is an order passed down and in time: the circle and its word say the stage
      const relay = look.lead?.relay && !isLate(look.lead) ? look.lead.relay : null;
      return {
        id: person.id,
        name: person.full_name,
        ...said,
        word: relay ? `${RELAY_SHORT} · ${RELAY_STEP[relay.step]}` : cut < 0 ? line : line.slice(0, cut),
        rank: state.rank,
        active,
        taken: inHand(load),
        late: lateOf(said),
        look,
        asksTime: look.badge === "question" && !settled.some((task) => task.question) && settled.some((task) => task.request),
        absence: absenceOf(person, at),
        noPush: Boolean(unreached?.has(person.id)),
        heavy: active >= HEAVY_LOAD,
        relay: relay !== null,
      };
    });
}

/**
 * A name where there is room for one short word — under a circle, on a folded card: a namesake keeps
 * the first letter of the surname (D-146), and where even that letter is shared the surname is still
 * cut to it — a surname broken off mid-word tells nobody apart; the person's sheet and the open card
 * say the whole name.
 */
export function briefName(fullName: string | null | undefined): string {
  const short = shortName(fullName);
  const [first, surname] = short.split(" ");
  return surname && surname.length > 2 ? `${first} ${surname[0]}.` : short;
}

/** A person whose every open task is handed in and waits for somebody else's «Принять». */
export const HANDED_IN = "работа сдана";

/** Lit by work, or holding any — the computer's rule of who stands first in the block (D-168). */
export const isBusy = (person: Pick<TeamPerson, "look" | "active">) => person.look.busy || person.active > 0;

/** How loaded the branch is, for the line over its circles. */
export type TeamLoad = {
  total: number;
  /** on vacation, on sick leave or out */
  away: number;
  /** here and with no open work — whom to give the next task to */
  free: TeamPerson[];
  /** carry a lot */
  heavy: TeamPerson[];
  /** with work in hand or waiting on them */
  busy: number;
};

export function teamLoad(people: readonly TeamPerson[]): TeamLoad {
  const here = people.filter((person) => person.absence === null);
  return {
    total: people.length,
    away: people.length - here.length,
    free: here.filter((person) => !isBusy(person)),
    heavy: here.filter((person) => person.heavy).sort((a, b) => b.active - a.active),
    busy: here.filter(isBusy).length,
  };
}

/** A lane of the people's block: the head's own department, or a group under it. */
export type PeopleLane = CrewLane<Staff, TeamPerson>;

/**
 * The branch as lanes — the head's own department first, its groups depth first (`crewLanes` over his
 * own tree, as the computer's «Люди» of a head). Null — the departments are not read, or he heads
 * none: the block is one flat row. The head himself is no row: the screen is his.
 */
export function peopleLanes(people: readonly TeamPerson[], staff: readonly Staff[], departments: readonly Department[] | undefined, rootId: string | null | undefined): PeopleLane[] | null {
  if (!departments || !rootId) return null;
  const tree = branchDepartments(departments, rootId, departmentBranch(rootId, departments));
  const lanes = crewLanes<Staff, TeamPerson>(people, staff, tree, { order: busyFirst<TeamPerson>(isBusy), lateOf });
  // «Без отдела» has nobody of a branch in it; a lane with nobody at all is the tree's business, not the home's
  return lanes ? lanes.filter((lane) => lane.department !== null && lane.rows.length > 0) : null;
}

/** The block's order with no lanes: who needs the head first, then the busy, the free and the away last; by name inside. */
export function byNeed(people: readonly TeamPerson[]): TeamPerson[] {
  return [...people].sort((a, b) => a.rank - b.rank || Number(isBusy(b)) - Number(isBusy(a)) || a.name.localeCompare(b.name, "ru"));
}

/** Why a person is not here, in the words of «Команда сейчас» (`personNow`) — under the circle and beside the name in a list. */
export const ABSENCE_WORD: Record<Absence, string> = { vacation: "в отпуске", sick: "на больничном", out: "не на месте" };

/** On vacation or on sick leave: the home gives such a person no new task. */
export const isOff = (person: Pick<TeamPerson, "absence">) => person.absence === "vacation" || person.absence === "sick";

/** What the home knows about the people «Новая задача» is given to. */
export type GiveHints = {
  /** the set one tap checks; null — nobody to check at once */
  group: { label: string; ids: string[] } | null;
  /** the fact under each name — the word under the person's circle */
  notes: Map<string, string>;
  /** the order of the list: whom to give the next task to first */
  firstIds: string[];
};

/**
 * «Новая задача» from the home knows what the home shows: the word under each circle stands under
 * the name («2 в работе», «дел нет», «в отпуске»), the free stand first, then the busy by how much
 * they hold, those away last — and one row checks everybody who is at work: «Весь отдел» when that
 * is everybody, «Все, кто на работе» when somebody is on vacation or on sick leave — the row never
 * promises a person it leaves out. When the branch is larger than one task may hold (`limit`), the
 * row is the head's own department alone, under its name; a set of one is no row.
 */
export function giveHints(people: readonly TeamPerson[], lanes: readonly PeopleLane[] | null, limit: number): GiveHints {
  const notes = new Map(people.map((person) => [person.id, person.absence ? ABSENCE_WORD[person.absence] : person.word]));
  const place = (person: TeamPerson) => (isOff(person) ? 3 : person.absence ? 2 : isBusy(person) ? 1 : 0);
  const firstIds = [...people].sort((a, b) => place(a) - place(b) || a.active - b.active || a.name.localeCompare(b.name, "ru")).map((person) => person.id);
  const atWork = people.filter((person) => !isOff(person));
  const own = lanes?.[0];
  const ownAtWork = own ? own.rows.filter((person) => !isOff(person)) : [];
  const group =
    atWork.length >= 2 && atWork.length <= limit
      ? { label: atWork.length === people.length ? "Весь отдел" : "Все, кто на работе", ids: atWork.map((person) => person.id) }
      : atWork.length > limit && own && ownAtWork.length >= 2 && ownAtWork.length <= limit
        ? { label: own.name, ids: ownAtWork.map((person) => person.id) }
        : null;
  return { group, notes, firstIds };
}
