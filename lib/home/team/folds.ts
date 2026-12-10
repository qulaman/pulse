import { stageOf } from "@/lib/home/stage";
import { shortName } from "@/lib/people/names";
import { pluralRu, type TaskStatus } from "@/lib/tasks/status-text";
import { counted, POINTS_FORMS } from "@/lib/text/plural";

import { ownCalling } from "./figures";
import type { TeamLoad } from "./people";
import type { RatingFigure } from "./signals";

/**
 * What of a head's home stands folded (D-268) — one rule: everything that does not wait for his own
 * tap is a row with a number, opened in place. What waits — his own orders that call, the late, the
 * decisions, an order nobody takes («Напомнить»), a deadline that falls today — is never folded. On a
 * day when nothing waits the people of the department stand open: a calm home is its people, not a
 * column of closed rows. Pure — the screen reads, this decides and words the rows.
 */

/** Whether anything on the home waits for the head's own tap: the people fold while it does. */
export function homeWaits(figures: { yours: number; ownCalls: number }, nudges: number): boolean {
  return figures.yours > 0 || figures.ownCalls > 0 || nudges > 0;
}

/**
 * The cards of a queue the home has room for: the first `room` of them — and the one the hand
 * opened, if work that came in since has pushed it further down: it takes the last place instead of
 * leaving for «Ещё N» while he reads it. The number of cards stays `room`, so the count behind
 * «Ещё N» is the same.
 */
export function shownWith<T>(items: readonly T[], room: number, held: (item: T) => boolean): T[] {
  const shown = items.slice(0, room);
  if (room < 1 || shown.some(held)) return shown;
  const kept = items.slice(room).find(held);
  return kept === undefined ? shown : [...shown.slice(0, room - 1), kept];
}

type OwnTask = { id: string; status: TaskStatus; deadline: string | null };

/** His own orders that do not call him — what «Ваши дела» holds under its row. */
export type OwnQuiet = {
  /** the cards under the row */
  count: number;
  /** of them going in time — in his hands or passed down */
  working: number;
  /** of them handed in */
  review: number;
};

/**
 * The orders of his own that stand under «Ваши дела»: every open one that is not a card on top of the
 * home (`ownCalling`) and not drawn apart (`apart` — passed down, handed in: the block «Делегировано»,
 * `lib/home/team/relay`) — what goes in time in his own hands. The row's number is the number of
 * these cards.
 */
export function ownQuiet(own: readonly OwnTask[], now: Date, delegated: (id: string) => boolean = () => false, apart: ReadonlySet<string> = new Set()): OwnQuiet {
  const up = new Set(ownCalling(own, now, delegated).map((one) => one.task.id));
  const quiet: OwnQuiet = { count: 0, working: 0, review: 0 };
  for (const task of own) {
    const stage = stageOf(task, now);
    if (!stage || up.has(task.id) || apart.has(task.id)) continue;
    quiet.count += 1;
    if (stage === "review") quiet.review += 1;
    else quiet.working += 1;
  }
  return quiet;
}

/**
 * «2 в работе · 1 на проверке» — the row's one hint; with nothing under it, where his work is: what
 * calls him — on top; what he passed down or handed in — in its block above (`chain`: how many of
 * each). «поручений нет» only when he has none at all.
 */
export function ownHint(quiet: OwnQuiet, calls: number, chain: { passed: number; handed: number } = { passed: 0, handed: 0 }): string {
  const parts = [quiet.working > 0 ? `${quiet.working} в работе` : "", quiet.review > 0 ? `${quiet.review} на проверке` : ""].filter(Boolean);
  if (parts.length > 0) return parts.join(" · ");
  if (calls > 0) return "что ждёт вас — наверху";
  if (chain.passed > 0 && chain.handed > 0) return "делегированные и сданные — выше";
  if (chain.passed > 0) return "делегированные — выше";
  if (chain.handed > 0) return "сданные — выше";
  return "поручений нет";
}

/**
 * The department's people in numbers that close (D-268). One base for the whole home: the people of
 * the branch without the head himself — the number after the department's name, the number of the
 * row «Люди отдела» and the «из N» of «заняты». Whoever is not at work is said in words beside a
 * number that leaves them out («не на месте: 1»), never silently taken off the base.
 */

/** «8 человек · 1 не на месте» — the people after the department's name on the home's top line. */
export function headcountWords(load: Pick<TeamLoad, "total" | "away">): string {
  if (load.total === 0) return "";
  const people = `${load.total} ${pluralRu(load.total, ["человек", "человека", "человек"])}`;
  return load.away > 0 ? `${people} · ${load.away} не на месте` : people;
}

/** How many characters the home's top line holds on the narrowest phone (393 px) before it is cut. */
const HELLO_ROOM = 44;

/**
 * «Продажи · 8 человек · 1 не на месте» — the quiet line over the state. With a long name the line
 * would be cut at its end, so it steps back to the people alone: who is away is said by the row of
 * the people too.
 */
export function teamHello(name: string | null | undefined, load: Pick<TeamLoad, "total" | "away">): string {
  const department = name || "Отдел";
  const people = headcountWords(load);
  if (!people) return department;
  const whole = `${department} · ${people}`;
  return whole.length <= HELLO_ROOM ? whole : `${department} · ${headcountWords({ total: load.total, away: 0 })}`;
}

/** How many names a fact of the load holds before «и ещё N». */
const LOAD_NAMES = 3;

function namesOf(people: readonly { name: string }[]): string {
  const shown = people.slice(0, LOAD_NAMES).map((person) => shortName(person.name));
  const rest = people.length - shown.length;
  return rest > 0 ? `${shown.join(", ")} и ещё ${rest}` : shown.join(", ");
}

/** A fact about how loaded the people are: its words, what it says briefly (a row's hint) and in full (the line over the circles). */
export type LoadFact = { key: "busy" | "free" | "heavy" | "away"; label: string; short: string; full: string };

/**
 * How loaded the people are, fact by fact, the most useful first: how many of them are busy — of
 * everybody, the row's own number — who is free to take the next task, who carries a lot, how many
 * are not at work. The home says the first two (`HINT_PIECES`) and no more: the circles under the
 * line show the rest — who is lit, who is grey, who is away. One name is said, a crowd is counted.
 */
export function loadFacts(load: TeamLoad): LoadFact[] {
  const here = load.total - load.away;
  const facts: LoadFact[] = [];
  if (here > 0) {
    const said = `${load.busy} из ${load.total}`;
    facts.push({ key: "busy", label: "заняты", short: said, full: said });
  }
  if (load.free.length > 0) facts.push({ key: "free", label: "без дел", short: load.free.length === 1 ? shortName(load.free[0].name) : String(load.free.length), full: namesOf(load.free) });
  if (load.heavy.length > 0) {
    const full = load.heavy
      .slice(0, LOAD_NAMES)
      .map((person) => `${shortName(person.name)} · ${person.active}`)
      .join(", ");
    facts.push({ key: "heavy", label: "много дел", short: load.heavy.length === 1 ? shortName(load.heavy[0].name) : String(load.heavy.length), full });
  }
  if (load.away > 0) facts.push({ key: "away", label: "не на месте", short: String(load.away), full: String(load.away) });
  return facts;
}

/**
 * The hint of the folded «Люди отдела», by its pieces (`loadFacts`): «заняты 6 из 8», «без дел:
 * Тимур». The row shows as many as `HINT_PIECES`; its number is the people themselves.
 */
export function peopleHint(load: TeamLoad): string[] {
  return loadFacts(load).map((fact) => (fact.key === "busy" ? `${fact.label} ${fact.short}` : `${fact.label}: ${fact.short}`));
}

/** How many facts about the people the home says at once — in the folded row and over the circles alike. */
export const HINT_PIECES = 2;

/**
 * «505 очков · впереди Стас» — the row of the week of points: the number never parts from its word
 * (the row carries no number of its own), then who leads.
 */
export function weekHint(figure: RatingFigure): string {
  const leader = figure.top[0];
  if (!leader) return "очков за неделю пока нет";
  return `${counted(figure.total, POINTS_FORMS)} · впереди ${leader.me ? "вы" : shortName(leader.name)}`;
}

/** How many characters the hint of a folded row holds on the narrowest phone (393 px): the line runs under the row's number. */
const HINT_ROOM = 36;

/**
 * «ждём: Стас и ещё 3» — the hint of the folded «Отчёты за день»: the first of those awaited and how
 * many more; with a long name it steps back to the count alone: «ждём: 11». `away` — people of the
 * branch on vacation or on sick leave, who owe no report today: said after it («не ждём: 1»), so
 * «3 из 7» beside «Люди отдела · 8» closes. Other words than the people's «не на месте» on purpose:
 * that one counts whoever has stepped out for an hour too, and such a person still owes the report.
 * The hint keeps to one line: the name steps back before the line is cut.
 */
export function awaitedHint(waiting: readonly { full_name: string }[], away = 0): string {
  const gone = away > 0 ? `не ждём: ${away}` : "";
  if (waiting.length === 0) return gone;
  const join = (first: string) => (gone ? `${first} · ${gone}` : first);
  const named = join(`ждём: ${shortName(waiting[0].full_name)}${waiting.length > 1 ? ` и ещё ${waiting.length - 1}` : ""}`);
  return waiting.length === 1 || named.length <= HINT_ROOM ? named : join(`ждём: ${waiting.length}`);
}
