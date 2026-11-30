import { departmentPath, orgTree, type Department, type OrgNode, type OrgPerson } from "@/lib/people/org";
import { pluralRu } from "@/lib/tasks/status-text";

/**
 * «Люди» on the desk's «Сегодня» by department (D-239): the circles of the people stand in the
 * company's structure — each department in the order of «Команда → Структура» (`orgTree`), its head
 * first, its groups (departments inside it, any depth) under it, and the people of no department —
 * the secretary, the storekeeper — last. A company with no department keeps the one flat block.
 * Pure: the screen reads the people, the departments and its rows, and only draws this.
 */

/** A lane of the block: a department at the top, a group inside one, or the people of none. */
export type CrewLane<P extends OrgPerson, R> = {
  /** The department's id; «loose» — the people of no department. */
  key: string;
  /** null — «Без отдела». */
  department: Department | null;
  /** The department at the top this lane stands in (its own id at the top): a rule falls where it changes. */
  top: string;
  /** 0 — a department at the top, or «Без отдела»; 1 and more — a group inside. */
  depth: number;
  /** The words of the lane's head line: the name at the top; inside — the way from under the top, «Опт › Филиал Алматы». */
  title: string;
  /** The lane's own name, «Филиал Алматы»; «Без отдела» for the people of none. */
  name: string;
  /** The way to it from under the top, «Опт» — empty at the top and one level down: the screen keeps the own name whole and lets this give way. */
  trail: string;
  /** The whole way, «Продажи › Опт › Филиал Алматы» — the hint over the title. */
  path: string;
  /** The head who still works here; null — nobody heads it (or the people of no department). */
  head: P | null;
  /** A department nobody heads («Без руководителя», as in «Структура»). */
  vacant: boolean;
  /** The lane's own people: the head first, then the rest in the block's order. */
  rows: R[];
  /** The people of this lane and of every group under it. */
  total: number;
  /** Groups stand under it. */
  nested: boolean;
  /** The viewer's own late tasks of the lane's people (`lateOf`): what the circles already say in red. */
  late: number;
};

const LOOSE = "loose";

/**
 * The block's order inside a lane (D-168, kept by D-239): those with work first, then the free, by
 * name inside each — a place stands still while the tasks move.
 */
export function busyFirst<R extends { name: string }>(busy: (row: R) => boolean): (a: R, b: R) => number {
  return (a, b) => Number(busy(b)) - Number(busy(a)) || a.name.localeCompare(b.name, "ru");
}

type Options<R> = {
  /** The order of the people under the head; by default — as they came. */
  order?: (a: R, b: R) => number;
  /** How many of a person's tasks are late in the viewer's own alarm (`alarmLoad`, D-234); none by default. */
  lateOf?: (row: R) => number;
};

/**
 * The lanes of «Люди», top down in the order of «Структура»: a department, then its groups depth
 * first, then the next department; «Без отдела» last, only when somebody is in it. `null` — the
 * company has no department (or they are not known): the block stays one flat list, as it was.
 *
 * Every row is drawn once. A head belongs to the department they head, even when their own card
 * says another one (the database keeps a head inside their department; a row that does not is not
 * drawn twice). A row the tree does not hold — the secretary, a person whose department is gone —
 * stands in «Без отдела». A department with nobody is a lane too: its head line says so.
 */
export function crewLanes<P extends OrgPerson, R extends { id: string }>(
  rows: readonly R[],
  people: readonly P[],
  departments: readonly Department[] | null | undefined,
  { order, lateOf }: Options<R> = {},
): CrewLane<P, R>[] | null {
  if (!departments || departments.length === 0) return null;
  const tree = orgTree(people, departments);
  const rowById = new Map(rows.map((row) => [row.id, row]));
  const sorted = (list: R[]) => (order ? [...list].sort(order) : list);
  const late = (list: readonly R[]) => (lateOf ? list.reduce((sum, row) => sum + lateOf(row), 0) : 0);

  // the heads first, all over the tree: a head who sits in another department is drawn as a head only
  const claimed = new Set<string>();
  const headRow = new Map<string, R>();
  const walkHeads = (nodes: readonly OrgNode<P>[]) => {
    for (const node of nodes) {
      const row = node.head ? rowById.get(node.head.id) : undefined;
      if (row && !claimed.has(row.id)) {
        claimed.add(row.id);
        headRow.set(node.department.id, row);
      }
      walkHeads(node.children);
    }
  };
  walkHeads(tree.roots);

  const lanes: CrewLane<P, R>[] = [];
  // depth first, as «Структура» hangs a department's own under it; the total is known once its groups are
  const walk = (node: OrgNode<P>, top: string, depth: number, trail: readonly string[]): number => {
    const head = headRow.get(node.department.id) ?? null;
    const members: R[] = [];
    for (const person of node.members) {
      const row = rowById.get(person.id);
      if (!row || claimed.has(row.id)) continue;
      claimed.add(row.id);
      members.push(row);
    }
    const own = [...(head ? [head] : []), ...sorted(members)];
    const lane: CrewLane<P, R> = {
      key: node.department.id,
      department: node.department,
      top,
      depth,
      title: depth === 0 ? node.department.name : [...trail, node.department.name].join(" › "),
      name: node.department.name,
      trail: trail.join(" › "),
      path: departmentPath(node.department, departments),
      head: node.head,
      vacant: node.head === null,
      rows: own,
      total: own.length,
      nested: node.children.length > 0,
      late: late(own),
    };
    lanes.push(lane);
    const below = depth === 0 ? [] : [...trail, node.department.name];
    for (const child of node.children) lane.total += walk(child, top, depth + 1, below);
    return lane.total;
  };
  for (const root of tree.roots) walk(root, root.department.id, 0, []);

  const loose = sorted(rows.filter((row) => !claimed.has(row.id)));
  if (loose.length > 0) {
    lanes.push({ key: LOOSE, department: null, top: LOOSE, depth: 0, title: "Без отдела", name: "Без отдела", trail: "", path: "Без отдела", head: null, vacant: false, rows: loose, total: loose.length, nested: false, late: late(loose) });
  }
  return lanes;
}

const PEOPLE: [string, string, string] = ["человек", "человека", "человек"];
const LATE: [string, string, string] = ["просрочка", "просрочки", "просрочек"];

/**
 * A lane's short line under its name, in the words of «Структура» and of a person's line: «5 человек
 * · всего 12 · 1 просрочка». `late` stands apart — the screen draws it red, as the circles' count
 * (D-158). `empty` — the quiet words in place of circles when the lane has nobody of its own.
 */
export function laneFacts(lane: Pick<CrewLane<OrgPerson, unknown>, "rows" | "total" | "nested" | "late" | "department">): {
  people: string | null;
  total: string | null;
  late: string | null;
  empty: string | null;
} {
  const own = lane.rows.length;
  return {
    people: own > 0 ? `${own} ${pluralRu(own, PEOPLE)}` : null,
    total: lane.nested && lane.total > own ? `всего ${lane.total}` : null,
    late: lane.late > 0 ? `${lane.late} ${pluralRu(lane.late, LATE)}` : null,
    empty: own > 0 ? null : lane.total > 0 ? "Люди — в группах ниже" : "В отделе пока никого",
  };
}
