import type { MatchingConfig } from "./config";
import type { AssigneeMatch, MatchNameInput, RosterUser } from "../matchName";
import { normalize } from "../text/normalize";

/**
 * Orders to a department (D-225): «отделу продаж — отчёт к пятнице», «бухгалтерии сдать акты до
 * среды». The model names a department the way it names a person — the name copied from the
 * list it was shown, or nothing (D-56); which department that is, and who gets the task, is the
 * server's: the head of that department, who takes it or passes it on (D-222). A department
 * without a head gets nobody, and two departments the words fit equally are asked about —
 * a wrong addressee is the one mistake the parse must not make (D-16).
 */

/** A department as the parse needs it: its name, its head and its place in the tree, never more. */
export type DepartmentRef = { id: string; name: string; head_id: string | null; parent_id: string | null };

/**
 * A department the words fit, as the confirm card shows it; `head_id` only when the head may be given
 * the task. `away` — its own head is not at work (D-236: vacation, sick leave): `head_id` is then the
 * nearest head above at work who stands in, or null when nobody does, and the card says whom for.
 */
export type AddressedDepartment = { id: string; name: string; head_id: string | null; away?: { id: string; full_name: string; availability: "vacation" | "sick" } };

/** A person of the roster as the routing reads them: whether they are at work (`availability`, D-236). */
type RosterPerson = RosterUser & { availability?: string | null };

const awayOf = (person: RosterPerson | undefined): "vacation" | "sick" | null =>
  person?.availability === "vacation" || person?.availability === "sick" ? person.availability : null;

/**
 * Whom an order to a department goes to (D-225, D-236): its head while at work; while the head is
 * away — the nearest head up the tree who is active and at work (a vacant or away post above is passed
 * over, as `task_owner()` does), never the director himself; null — nobody stands in. A department with
 * no head, or whose head has left, is nobody's: the card asks for a person, as before.
 */
function addressOf(department: DepartmentRef, byId: ReadonlyMap<string, DepartmentRef>, active: ReadonlyMap<string, RosterPerson>): AddressedDepartment {
  const head = department.head_id ? active.get(department.head_id) : undefined;
  const base = { id: department.id, name: department.name };
  if (!head) return { ...base, head_id: null };
  const away = awayOf(head);
  if (!away) return { ...base, head_id: head.id };
  const seen = new Set([department.id]);
  for (let up = department.parent_id ? byId.get(department.parent_id) : undefined; up && !seen.has(up.id); up = up.parent_id ? byId.get(up.parent_id) : undefined) {
    seen.add(up.id);
    const above = up.head_id ? active.get(up.head_id) : undefined;
    if (above && !awayOf(above)) return { ...base, head_id: above.id, away: { id: head.id, full_name: head.full_name, availability: away } };
  }
  return { ...base, head_id: null, away: { id: head.id, full_name: head.full_name, availability: away } };
}

/**
 * Whom an order to this department goes to right now (D-225, D-236) — for a picker that names the
 * department itself, not the words said: the hand-out of a board gives a line to «Продажи» and shows
 * the head who will get it before anything is sent (D-254). The same rule as the parse's route.
 */
export function departmentAddress(department: DepartmentRef, departments: readonly DepartmentRef[], roster: readonly RosterPerson[]): AddressedDepartment {
  return addressOf(
    department,
    new Map(departments.map((d) => [d.id, d])),
    new Map(roster.filter((u) => u.is_active).map((u) => [u.id, u])),
  );
}

/**
 * How an order reached a department: what was said, and the departments it fits — one is the address,
 * several the card asks about. `chosen` — the department the card stands on (its id): the one the words
 * named, or the one the director picked among several. Two departments may be given to one person (a
 * head standing in for an away head below him, D-236), so the department, not the person, says which.
 */
export type DepartmentRoute = { said: string; options: AddressedDepartment[]; chosen?: string | null };

export type DepartmentMatch = {
  status: "matched" | "ambiguous" | "unmatched";
  options: DepartmentRef[];
  /** Every word of the department's own name was said: «продажам» for «Продажи», not «снабжению» for «Снабжение офиса». */
  complete: boolean;
  /** Only part of the words fit any department: a guess to offer, never an address. */
  partial: boolean;
};

const NONE: DepartmentMatch = { status: "unmatched", options: [], complete: false, partial: false };

/** Words that say «a department», not which one: «отделу продаж» is «Продажи». */
const GENERIC_STEMS = ["отделени", "отдел", "служб", "департамент", "сектор", "групп", "подразделени"];

/** Words around the address that name no department: «в бухгалтерию», «всему складу», «нашему отделу». */
const FILLER = new Set([
  "в", "во", "на", "к", "ко", "у", "по", "от", "до", "из", "за", "с", "со", "о", "об", "и", "а", "для",
  "весь", "всему", "всем", "всех", "вся", "всей", "все",
  "наш", "наша", "наши", "нашему", "нашей", "нашим", "свой", "своему", "своей",
]);

const isGeneric = (word: string) => GENERIC_STEMS.some((stem) => word.startsWith(stem) && word.length - stem.length <= 3);

function words(text: string): string[] {
  return normalize(text).split(/[\s-]+/).filter(Boolean);
}

/** The words that tell one department from another; a name made of generic words only keeps them all. */
function significant(text: string): string[] {
  const all = words(text);
  const kept = all.filter((word) => !FILLER.has(word) && !isGeneric(word));
  return kept.length > 0 ? kept : all.filter((word) => !FILLER.has(word));
}

/**
 * Two forms of one word: a shared beginning of three letters or more and endings no longer
 * than a Russian case ending — «продаж» / «продажам» / «продажи», «складу» / «склад»,
 * «снабжению» / «снабжения». A three-letter beginning allows two-letter endings only, so
 * «Марату» never reads as «Маркетинг» and «Опт» is not «оптика». 0 — not the same word.
 */
export function wordFit(a: string, b: string): number {
  if (a === b) return 1;
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common++;
  const tail = Math.max(a.length - common, b.length - common);
  if (common < 3 || tail > 3 || (common === 3 && tail > 2)) return 0;
  return common / Math.max(a.length, b.length);
}

function bestFit(word: string, against: readonly string[]): { fit: number; at: number } {
  let best = { fit: 0, at: -1 };
  against.forEach((other, at) => {
    const fit = wordFit(word, other);
    if (fit > best.fit) best = { fit, at };
  });
  return best;
}

/** The names above a department (its parents), the nearest first; a loop in the rows cannot spin it. */
function ancestorWords(department: DepartmentRef, byId: ReadonlyMap<string, DepartmentRef>): string[] {
  const out: string[] = [];
  const seen = new Set<string>([department.id]);
  for (let up = department.parent_id ? byId.get(department.parent_id) : undefined; up && !seen.has(up.id); up = up.parent_id ? byId.get(up.parent_id) : undefined) {
    seen.add(up.id);
    out.push(...significant(up.name));
  }
  return out;
}

type Scored = { department: DepartmentRef; covered: number; full: boolean; ownCoverage: number; fit: number };

/**
 * How the words fit one department. A word may fit the department's own name or a parent's
 * («продажам опт» — «Опт» inside «Продажи»); only the own name decides that it is this
 * department at all, the parent's words merely do not count against it.
 */
function score(query: readonly string[], department: DepartmentRef, byId: ReadonlyMap<string, DepartmentRef>): Scored {
  const own = significant(department.name);
  const above = ancestorWords(department, byId);
  const hit = new Set<number>();
  const fits: number[] = [];
  let covered = 0;
  for (const word of query) {
    const mine = bestFit(word, own);
    if (mine.fit > 0) {
      hit.add(mine.at);
      fits.push(mine.fit);
      covered++;
      continue;
    }
    const parent = bestFit(word, above);
    if (parent.fit > 0) {
      fits.push(parent.fit);
      covered++;
    }
  }
  return {
    department,
    covered: hit.size > 0 ? covered : 0,
    full: hit.size > 0 && covered === query.length,
    ownCoverage: own.length ? hit.size / own.length : 0,
    fit: fits.length ? fits.reduce((a, b) => a + b, 0) / fits.length : 0,
  };
}

const byStrength = (a: Scored, b: Scored) => b.ownCoverage - a.ownCoverage || b.fit - a.fit || a.department.name.localeCompare(b.department.name, "ru");

/** A clear winner among complete fits must lead by this much («Склад» against «Склады» on «складу» does not). */
const MIN_FIT_GAP = 0.1;
/** At most this many departments are offered when the words fit several. */
const MAX_OPTIONS = 4;

/**
 * Which department the words mean (D-225) — «отдел продаж», «отделу продаж», «продажам», «в
 * продажи», «бухгалтерии», «складу», «снабжению» for «Снабжение строительных объектов». One
 * department the words fit — matched; several equally — ambiguous, the card asks; none —
 * unmatched, and the words stay a name nobody was found for.
 */
export function matchDepartment(said: string, departments: readonly DepartmentRef[]): DepartmentMatch {
  const query = significant(said);
  if (query.length === 0 || departments.length === 0) return NONE;
  const byId = new Map(departments.map((d) => [d.id, d]));
  const scored = departments.map((d) => score(query, d, byId)).filter((s) => s.covered > 0);

  const full = scored.filter((s) => s.full).sort(byStrength);
  const one = (s: Scored, complete: boolean): DepartmentMatch => ({ status: "matched", options: [s.department], complete, partial: false });
  if (full.length === 1) return one(full[0], full[0].ownCoverage === 1);
  if (full.length > 1) {
    const complete = full.filter((s) => s.ownCoverage === 1);
    if (complete.length === 1) return one(complete[0], true);
    if (complete.length > 1 && complete[0].fit - complete[1].fit >= MIN_FIT_GAP) return one(complete[0], true);
    const asked = complete.length > 1 ? complete : full;
    return { status: "ambiguous", options: asked.slice(0, MAX_OPTIONS).map((s) => s.department), complete: false, partial: false };
  }

  // part of the words fit: a guess worth offering, never an address
  const partial = scored.filter((s) => s.covered / query.length >= 0.5).sort(byStrength);
  return partial.length
    ? { status: "ambiguous", options: partial.slice(0, MAX_OPTIONS).map((s) => s.department), complete: false, partial: true }
    : NONE;
}

/** The department whose name the model copied from its list (the names are unique in a company). */
export function departmentNamed(name: string, departments: readonly DepartmentRef[]): DepartmentRef | null {
  const key = normalize(name);
  if (!key) return null;
  const exact = departments.find((d) => normalize(d.name) === key);
  if (exact) return exact;
  const said = significant(name).join(" ");
  return departments.find((d) => significant(d.name).join(" ") === said) ?? null;
}

/** The names the model is shown, in a stable order — the prompt is cached per company (docs/AI.md §9). */
export function departmentNames(departments: readonly DepartmentRef[]): string[] {
  return departments.map((d) => d.name).sort((a, b) => a.localeCompare(b, "ru"));
}

/**
 * The address of an order when the words named a department (D-225), or null — the person
 * the matcher found stands. Who wins:
 *  - a full name the model copied from the roster is a person, never a department;
 *  - a department name the model copied from its list is that department — unless the words
 *    heard are a person's name for sure and fit no word of it, name another department whole,
 *    or fit several departments alike (then the card asks which);
 *  - otherwise a person matched for sure («Марату») stands; the words are tried against the
 *    departments, and a department they fit beats a doubtful person or nobody, while several
 *    departments are offered only where no person was found at all.
 * The task goes to the department's head; a department without one (or whose head is no longer
 * among the people the speaker may give work to) gets nobody, and the card says why. A head away
 * (vacation, sick leave — `availability` in the roster, D-236) is stood in for by the nearest head
 * above at work; with nobody above, the card says the head is away and asks for a person.
 */
export function routeToDepartment(
  input: Pick<MatchNameInput, "assignee_name" | "assignee_queries" | "assignee_confidence">,
  person: AssigneeMatch,
  departments: readonly DepartmentRef[],
  roster: readonly RosterPerson[],
  cfg: MatchingConfig,
): AssigneeMatch | null {
  if (departments.length === 0) return null;
  const active = new Map(roster.filter((u) => u.is_active).map((u) => [u.id, u]));
  const byId = new Map(departments.map((d) => [d.id, d]));
  const named = input.assignee_name?.trim() ?? "";
  if (named && [...active.values()].some((u) => normalize(u.full_name) === normalize(named))) return null;

  const copied = named ? departmentNamed(named, departments) : null;
  const said = (input.assignee_queries[0] ?? "").trim() || named;
  let match: DepartmentMatch;
  if (copied) {
    const heard = said ? matchDepartment(said, departments) : NONE;
    // the two channels disagree — a department copied, a person heard by name: the words said win
    if (person.status === "matched" && person.flag === "ok" && said && matchDepartment(said, [copied]).status === "unmatched") return null;
    // the words said settle what they can: one department named whole beats the copy, and several
    // that the whole words fit alike are asked about, whichever of them the model guessed (D-16)
    if (heard.status === "matched" && heard.complete) match = heard;
    else if (heard.status === "ambiguous" && !heard.partial && heard.options.some((d) => d.id === copied.id)) match = heard;
    else match = { status: "matched", options: [copied], complete: true, partial: false };
  } else {
    if (person.status === "matched" && person.flag === "ok") return null;
    match = matchDepartment(said, departments);
    if (match.status === "unmatched" && named && named !== said) match = matchDepartment(named, departments);
    if (match.status === "unmatched") return null;
    if (match.status === "ambiguous" && person.status !== "unmatched") return null;
  }

  const options: AddressedDepartment[] = match.options.map((d) => addressOf(d, byId, active));
  const department: DepartmentRoute = { said: said || copied?.name || "", options };

  if (match.status === "matched") {
    const head = options[0].head_id ? active.get(options[0].head_id) : undefined;
    if (!head) return { status: "unmatched", user_id: null, candidates: [], flag: "check", department };
    const sure = match.complete && input.assignee_confidence >= cfg.modelConfidenceYellow;
    return {
      status: "matched",
      user_id: head.id,
      candidates: [{ user_id: head.id, full_name: head.full_name, score: 1 }],
      flag: sure ? "ok" : "check",
      department: { ...department, chosen: options[0].id },
    };
  }

  // several departments: their heads are whom the director picks from, in the order of the options,
  // each person once — a head standing in for an away head below him heads two of them (D-236); the
  // card offers the departments themselves (`departmentChoices`)
  const seen = new Set<string>();
  const candidates = options.flatMap((o) => {
    const head = o.head_id ? active.get(o.head_id) : undefined;
    if (!head || seen.has(head.id)) return [];
    seen.add(head.id);
    return [{ user_id: head.id, full_name: head.full_name, score: 1 }];
  });
  return { status: "ambiguous", user_id: null, candidates, flag: "check", department };
}
