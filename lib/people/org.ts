import type { Database } from "@/lib/supabase/types";
import { pluralRu } from "@/lib/tasks/status-text";

/**
 * The company's structure (D-221): departments form a tree, a person belongs to one department,
 * a department has one head. Whom a person answers to is never stored — it follows from the
 * department, so a new head or a moved department changes it for everybody at once. The SQL twin
 * of `branchOf` is `subordinates()`: the rule of who a head may give work to lives in the database.
 */
export type Department = Database["public"]["Tables"]["departments"]["Row"];

/** What the tree needs of a person; the roster's rows fit. */
export type OrgPerson = { id: string; department_id: string | null; is_active: boolean; role: string; full_name: string };

export type OrgNode<P extends OrgPerson = OrgPerson> = {
  department: Department;
  /** The head, when the department has one who still works here. */
  head: P | null;
  /** Everybody in the department but the head, by name. */
  members: P[];
  children: OrgNode<P>[];
};

export type OrgTree<P extends OrgPerson = OrgPerson> = {
  /** Departments at the top of the company, by name. */
  roots: OrgNode<P>[];
  /** Working people with no department: they answer to the director. */
  loose: P[];
};

const byName = (a: { full_name: string }, b: { full_name: string }) => a.full_name.localeCompare(b.full_name, "ru");
const byTitle = (a: Department, b: Department) => a.name.localeCompare(b.name, "ru");

/**
 * The roles that stand outside every department (D-221, D-236): the director at the top, the secretary
 * beside him — she keeps the cards of the heads too — and the wall. The database clears a department
 * from them (`profiles_department_fit`); screens neither offer them one nor put them in one.
 * The shopkeeper may sit in a department.
 */
const OUTSIDE: ReadonlySet<string> = new Set(["director", "secretary", "tv"]);

/** A person of this role belongs to a department (the card's «Отдел»). */
export function hasDepartment(role: string): boolean {
  return !OUTSIDE.has(role);
}

/** The refusal of a department given to a role that has none (D-236), in the words of the card. */
export function noDepartmentWords(role: string): string {
  if (role === "secretary") return "Секретарь не состоит в отделе";
  if (role === "director") return "Директор не состоит в отделе";
  return "Экран не состоит в отделе";
}

function index(departments: readonly Department[]): Map<string, Department> {
  return new Map(departments.map((d) => [d.id, d]));
}

/**
 * The parent that counts: a parent that is gone, or one that would close a loop, is no parent —
 * the department then stands at the top instead of vanishing from the picture. The database
 * refuses a loop (`cycle`), this only keeps a screen whole on rows it did not expect.
 */
function parentOf(department: Department, all: Map<string, Department>): Department | null {
  const parent = department.parent_id ? all.get(department.parent_id) : undefined;
  if (!parent) return null;
  const seen = new Set<string>([department.id]);
  for (let up: Department | undefined = parent; up; up = up.parent_id ? all.get(up.parent_id) : undefined) {
    if (seen.has(up.id)) return null;
    seen.add(up.id);
  }
  return parent;
}

/**
 * The picture of the company: departments under departments, people inside, the rest loose. The
 * director and the secretary are not in it (`hasDepartment`): the screens draw them at its top.
 */
export function orgTree<P extends OrgPerson>(people: readonly P[], departments: readonly Department[]): OrgTree<P> {
  const all = index(departments);
  const working = people.filter((p) => p.is_active && hasDepartment(p.role));
  const personById = new Map(working.map((p) => [p.id, p]));

  const nodes = new Map<string, OrgNode<P>>();
  for (const department of departments) {
    const head = department.head_id ? (personById.get(department.head_id) ?? null) : null;
    const members = working.filter((p) => p.department_id === department.id && p.id !== head?.id).sort(byName);
    nodes.set(department.id, { department, head, members, children: [] });
  }

  const roots: OrgNode<P>[] = [];
  for (const node of nodes.values()) {
    const parent = parentOf(node.department, all);
    const above = parent ? nodes.get(parent.id) : undefined;
    if (above) above.children.push(node);
    else roots.push(node);
  }
  const sort = (list: OrgNode<P>[]) => {
    list.sort((a, b) => byTitle(a.department, b.department));
    for (const node of list) sort(node.children);
  };
  sort(roots);

  const loose = working.filter((p) => !p.department_id || !all.has(p.department_id)).sort(byName);
  return { roots, loose };
}

/** The department a person heads, if any (one person heads one department). */
export function headedBy(personId: string, departments: readonly Department[]): Department | null {
  return departments.find((d) => d.head_id === personId) ?? null;
}

/** The department a person belongs to. */
export function departmentOf(person: Pick<OrgPerson, "department_id">, departments: readonly Department[]): Department | null {
  return person.department_id ? (departments.find((d) => d.id === person.department_id) ?? null) : null;
}

/** A department and every department under it. */
export function departmentBranch(rootId: string, departments: readonly Department[]): Set<string> {
  const all = index(departments);
  const branch = new Set<string>();
  if (!all.has(rootId)) return branch;
  branch.add(rootId);
  // a tree is shallow: sweep until nothing new joins — a loop in the rows cannot spin it
  for (let grew = true; grew; ) {
    grew = false;
    for (const department of departments) {
      if (!branch.has(department.id) && parentOf(department, all) && branch.has(department.parent_id as string)) {
        branch.add(department.id);
        grew = true;
      }
    }
  }
  return branch;
}

/**
 * Everybody under a head: the people of the department they head and of every department below,
 * never the head themselves. People who left are in — their tasks stay the head's to see.
 */
export function branchOf(headId: string, people: readonly Pick<OrgPerson, "id" | "department_id">[], departments: readonly Department[]): Set<string> {
  const own = headedBy(headId, departments);
  if (!own) return new Set();
  const branch = departmentBranch(own.id, departments);
  return new Set(people.filter((p) => p.id !== headId && p.department_id && branch.has(p.department_id)).map((p) => p.id));
}

/**
 * Whom a person answers to: the head of their department; a head — and a department without
 * one — the nearest head above. `null` is the director.
 */
export function bossOf<P extends OrgPerson>(person: Pick<OrgPerson, "id" | "department_id">, people: readonly P[], departments: readonly Department[]): P | null {
  const all = index(departments);
  const working = new Map(people.filter((p) => p.is_active).map((p) => [p.id, p]));
  let department = person.department_id ? (all.get(person.department_id) ?? null) : null;
  const seen = new Set<string>();
  while (department && !seen.has(department.id)) {
    seen.add(department.id);
    const head = department.head_id && department.head_id !== person.id ? working.get(department.head_id) : undefined;
    if (head) return head;
    department = parentOf(department, all);
  }
  return null;
}

/** «Продажи › Опт»: where a department stands, for a picker with nested departments. */
export function departmentPath(department: Department, departments: readonly Department[]): string {
  const all = index(departments);
  const names: string[] = [];
  for (let at: Department | null = department; at; at = parentOf(at, all)) names.unshift(at.name);
  return names.join(" › ");
}

/** A department in a picker: its place said by the path, the list in the order of the tree. */
export type DepartmentOption = { id: string; label: string; depth: number };

/** Every department for a picker («Отдел», «Входит в»), depth first, by name; `exclude` stays out. */
export function departmentOptions(departments: readonly Department[], exclude: ReadonlySet<string> = new Set()): DepartmentOption[] {
  const out: DepartmentOption[] = [];
  const walk = (nodes: OrgNode[], depth: number) => {
    for (const node of nodes) {
      if (!exclude.has(node.department.id)) out.push({ id: node.department.id, label: departmentPath(node.department, departments), depth });
      walk(node.children, depth + 1);
    }
  };
  walk(orgTree([], departments).roots, 0);
  return out;
}

/** Where a department may stand: under any department but itself and its own branch — the database says `cycle` to those. */
export function parentOptions(departmentId: string | null, departments: readonly Department[]): DepartmentOption[] {
  return departmentOptions(departments, departmentId ? departmentBranch(departmentId, departments) : new Set());
}

/** The roles a head may have (`save_department`'s `head_role`): an employee becomes a manager on the way in. */
const HEAD_ROLES: ReadonlySet<string> = new Set(["employee", "manager"]);

/** A person offered as a head: `heads` — the other department they head already (the database refuses them, `head_taken`). */
export type HeadOption<P extends OrgPerson = OrgPerson> = { person: P; heads: Department | null; inside: boolean };

/**
 * Who may head a department: a working employee or manager of the company. The department's own
 * people first — the usual pick — then everybody else, by name; whoever heads another one already
 * is said, so the picker can show why they are not taken.
 */
export function headOptions<P extends OrgPerson>(departmentId: string | null, people: readonly P[], departments: readonly Department[]): HeadOption<P>[] {
  return people
    .filter((p) => p.is_active && HEAD_ROLES.has(p.role))
    .map((person) => {
      const led = headedBy(person.id, departments);
      return { person, heads: led && led.id !== departmentId ? led : null, inside: departmentId !== null && person.department_id === departmentId };
    })
    .sort((a, b) => Number(b.inside) - Number(a.inside) || byName(a.person, b.person));
}

/**
 * Who may take a department over when its head leaves the team (D-160): its own people, and the
 * managers who belong to no department and head none — the ones the director would think of.
 */
export function successorOptions<P extends OrgPerson>(department: Department, leavingId: string, people: readonly P[], departments: readonly Department[]): P[] {
  return people
    .filter((p) => p.is_active && p.id !== leavingId && HEAD_ROLES.has(p.role))
    .filter((p) => p.department_id === department.id || (p.role === "manager" && !p.department_id && !headedBy(p.id, departments)))
    .sort((a, b) => Number(b.department_id === department.id) - Number(a.department_id === department.id) || byName(a, b));
}

/**
 * What deleting a department does (`delete_department`, D-221, live finding 19): the departments
 * under it go to its parent; its people go there too when it has one (a group: one step up, whoever
 * deletes it), and stay without a department when it stood at the top.
 */
export type DeleteOutcome<P extends OrgPerson = OrgPerson> = { people: P[]; children: Department[]; parent: Department | null };

export function deleteOutcome<P extends OrgPerson>(departmentId: string, people: readonly P[], departments: readonly Department[]): DeleteOutcome<P> {
  const all = index(departments);
  const own = all.get(departmentId);
  return {
    people: people.filter((p) => p.is_active && hasDepartment(p.role) && p.department_id === departmentId).sort(byName),
    children: departments.filter((d) => d.parent_id === departmentId && d.id !== departmentId).sort(byTitle),
    parent: own ? parentOf(own, all) : null,
  };
}

/** A person offered to join a department from its node: where they are now; a head stays with the department they head. */
export type JoinOption<P extends OrgPerson = OrgPerson> = { person: P; from: Department | null; locked: Department | null };

/**
 * Who may be added to a department from its node: the working people outside it, those with no
 * department first, then by the department they leave — never the director, the secretary or the
 * wall (`hasDepartment`, D-236). A head is offered but locked — a head leaves their department only
 * when it gets another head (`head_stays`).
 */
export function joinOptions<P extends OrgPerson>(departmentId: string, people: readonly P[], departments: readonly Department[]): JoinOption<P>[] {
  const all = index(departments);
  const path = (d: Department | null) => (d ? departmentPath(d, departments) : "");
  return people
    .filter((p) => p.is_active && hasDepartment(p.role) && p.department_id !== departmentId)
    .map((person) => ({ person, from: person.department_id ? (all.get(person.department_id) ?? null) : null, locked: headedBy(person.id, departments) }))
    .sort((a, b) => Number(Boolean(a.from)) - Number(Boolean(b.from)) || path(a.from).localeCompare(path(b.from), "ru") || byName(a.person, b.person));
}

/** A department as the form writes it whole (`save_department`); `id: null` — a new one. */
export type DepartmentDraft = { id: string | null; name: string; head_id: string | null; parent_id: string | null };

/**
 * The structure as it will be once `save_department` has run — what the screen shows at the tap,
 * before the answer (principle 1a). The new head moves into the department and an employee becomes
 * a manager, as the SQL does; a new department stands under `pendingId` until the list is read again.
 */
export function applySave<P extends OrgPerson>(departments: readonly Department[], people: readonly P[], draft: DepartmentDraft, pendingId: string, now: string): { departments: Department[]; people: P[] } {
  const id = draft.id ?? pendingId;
  const was = departments.find((d) => d.id === id);
  const row: Department = {
    ...(was ?? { id, company_id: departments[0]?.company_id ?? "", created_at: now }),
    name: draft.name.trim(),
    head_id: draft.head_id,
    parent_id: draft.parent_id,
    updated_at: now,
  };
  return {
    departments: was ? departments.map((d) => (d.id === id ? row : d)) : [...departments, row],
    people: people.map((p) => (p.id === draft.head_id ? { ...p, department_id: id, role: p.role === "employee" ? "manager" : p.role } : p)),
  };
}

/**
 * The structure once `delete_department` has run: the departments under it one step up, and its
 * people with them — a group's into the department above, whoever deleted it; a top department's
 * without one (live finding 19, the same rule as the SQL).
 */
export function applyDelete<P extends OrgPerson>(departments: readonly Department[], people: readonly P[], departmentId: string): { departments: Department[]; people: P[] } {
  const gone = departments.find((d) => d.id === departmentId);
  if (!gone) return { departments: [...departments], people: [...people] };
  const to = gone.parent_id && departments.some((d) => d.id === gone.parent_id) ? gone.parent_id : null;
  return {
    departments: departments.filter((d) => d.id !== departmentId).map((d) => (d.parent_id === departmentId ? { ...d, parent_id: gone.parent_id } : d)),
    people: people.map((p) => (p.department_id === departmentId ? { ...p, department_id: to } : p)),
  };
}

/** A department's node in the picture, wherever it stands — a head's own tree starts there (D-229). */
export function findNode<P extends OrgPerson>(tree: OrgTree<P>, departmentId: string): OrgNode<P> | null {
  const walk = (nodes: readonly OrgNode<P>[]): OrgNode<P> | null => {
    for (const node of nodes) {
      if (node.department.id === departmentId) return node;
      const below = walk(node.children);
      if (below) return below;
    }
    return null;
  };
  return walk(tree.roots);
}

/** The people once they are moved into a department (or out of any, `null`). */
export function applyJoin<P extends OrgPerson>(people: readonly P[], ids: readonly string[], departmentId: string | null): P[] {
  const moving = new Set(ids);
  return people.map((p) => (moving.has(p.id) ? { ...p, department_id: departmentId } : p));
}

/**
 * A manager who heads no department — his department was deleted, the role was once set by hand
 * (R13 closes that), he came so from the old `manager_id`: wherever he sits, the role holds nothing,
 * and the card says «Руководитель · не ведёт отдел», quietly, so the director sees it (A-4).
 */
export function looseManager(person: Pick<OrgPerson, "id" | "role" | "is_active" | "department_id">, departments: readonly Department[]): boolean {
  return person.is_active && person.role === "manager" && !headedBy(person.id, departments);
}

/** Open work of a department a person holds: who it is on, which department gave it. */
export type HeldTask = { assignee_id: string; department_id: string | null };

/** A department's open work a person keeps on moving out (A-12): so many tasks, and who still runs them. */
export type LeftBehind<P extends OrgPerson = OrgPerson> = { department: Department; count: number; runner: P | null };

/**
 * What stays behind when people move to `to` (A-12, D-222): a task belongs to the department that
 * gave it, not to where its person sits — so the open tasks of every other department stay run by
 * that department's head (`runner`, the nearest head up the tree, the person aside; null — the
 * director). Said before the move, a line per department; the director's own tasks go nowhere.
 */
export function workLeftBehind<P extends OrgPerson>(
  movingIds: readonly string[],
  tasks: readonly HeldTask[],
  to: string | null,
  people: readonly P[],
  departments: readonly Department[],
): LeftBehind<P>[] {
  const all = index(departments);
  const moving = new Set(movingIds);
  const byDepartment = new Map<string, { count: number; holders: Set<string> }>();
  for (const task of tasks) {
    if (!moving.has(task.assignee_id) || !task.department_id || task.department_id === to || !all.has(task.department_id)) continue;
    const entry = byDepartment.get(task.department_id) ?? { count: 0, holders: new Set<string>() };
    entry.count += 1;
    entry.holders.add(task.assignee_id);
    byDepartment.set(task.department_id, entry);
  }
  return [...byDepartment.entries()]
    .map(([id, { count, holders }]) => {
      const department = all.get(id) as Department;
      // the nearest head over the work, never one of the people it is on (nobody runs their own task)
      const holder = holders.size === 1 ? [...holders][0] : "";
      return { department, count, runner: bossOf({ id: holder, department_id: id }, people, departments) };
    })
    .sort((a, b) => b.count - a.count || byTitle(a.department, b.department));
}

/**
 * What keeps a department from going (`delete_department`: any of its tasks not done or recalled):
 * how many, how many of them are the director's own orders done down there by its people (a
 * subtask whose chain starts in his lane — his «Мои» holds them, the department's list does not),
 * and how many wait for the morning (`scheduled` — only the one who gave them sees them).
 */
export type DepartmentOpen = { total: number; mine: number; morning: number };

/**
 * `delete_department`'s refusal while the department's work is open (`has_open_tasks`, E-4), in the
 * words of who asked: the director and a head close or pass it themselves — a head's department
 * under his own is a «группа» (D-229); the secretary neither sees nor runs it (principle 3), so she
 * is told who can. The director is told which of them are his own orders, in «Мои», and what waits
 * for the morning, out of his sight — so the list he is led to is not a riddle. A count that did not
 * come leaves the numbers out.
 */
export function openTasksRefusal(role: string, open: DepartmentOpen | null): string {
  const what = role === "manager" ? "В группе" : "В отделе";
  const n = open?.total ?? 0;
  const head = n > 0 ? `${what} ${n} ${pluralRu(n, ["незакрытая задача", "незакрытые задачи", "незакрытых задач"])}` : `${what} есть незакрытые задачи`;
  // one task is «её», several (or a count that did not come) — «их»
  const them = n === 1 ? "её" : "их";
  if (role === "secretary") return `${head}. Закрыть ${them} может руководитель отдела или директор`;
  const notes: string[] = [];
  if (open && role === "director" && open.mine > 0) {
    const m = open.mine;
    const who = m === n ? (m === 1 ? "Это" : "Все они —") : `${m} из них —`;
    notes.push(`${who} ${pluralRu(m, ["ваше поручение", "ваши поручения", "ваших поручений"])}, ${pluralRu(m, ["его", "их", "их"])} делают люди отдела: ${pluralRu(m, ["оно", "они", "они"])} в «Мои»`);
  }
  if (open && open.morning > 0) {
    const m = open.morning;
    notes.push(`${m} ${pluralRu(m, ["ждёт", "ждут", "ждут"])} утра — ${pluralRu(m, ["её", "их", "их"])} видит только тот, кто ${pluralRu(m, ["её", "их", "их"])} выдал`);
  }
  return [`${head} — сначала закройте или передайте ${them}`, ...notes].join(". ");
}

/**
 * Where the refusal leads (E-4): to the list that holds what keeps the department — the director to
 * the department's tasks, or to his «Мои» when all he can act on are his own orders; a head to his
 * «Отдел»; nowhere when only the morning's tasks are left (their author's) or for the secretary.
 */
export function openTasksLink(viewer: "director" | "secretary" | "manager", open: DepartmentOpen | null, departmentName: string): { href: string; label: string } | null {
  if (viewer === "secretary") return null;
  const listed = open ? open.total - open.mine - open.morning : 1;
  if (viewer === "manager") return listed > 0 || (open?.mine ?? 0) > 0 ? { href: "/desk/tasks?view=department", label: "Открыть «Отдел»" } : null;
  if (listed > 0) return { href: `/desk/tasks?whose=departments&q=${encodeURIComponent(departmentName)}`, label: "Открыть задачи отдела" };
  return open && open.mine > 0 ? { href: "/desk/tasks", label: "Открыть «Мои»" } : null;
}

/** People of a node: the head and the members. */
export function nodeSize(node: OrgNode): number {
  return (node.head ? 1 : 0) + node.members.length;
}

/** People of a node and of every node under it. */
export function branchSize(node: OrgNode): number {
  return node.children.reduce((sum, child) => sum + branchSize(child), nodeSize(node));
}
