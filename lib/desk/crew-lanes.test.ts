import { describe, expect, it } from "vitest";

import type { Department, OrgPerson } from "@/lib/people/org";

import { busyFirst, crewLanes, laneFacts } from "./crew-lanes";

type Row = { id: string; name: string; busy: boolean; late: number };

const AT = "2026-11-29T04:00:00Z";

function dept(id: string, name: string, head_id: string | null = null, parent_id: string | null = null): Department {
  return { id, name, head_id, parent_id, company_id: "c", created_at: AT, updated_at: AT };
}

function person(id: string, full_name: string, department_id: string | null, role = "employee", is_active = true): OrgPerson {
  return { id, full_name, department_id, role, is_active };
}

/** The block's rows as the screen makes them: the team only — never the director or the wall. */
function rowsOf(people: readonly OrgPerson[], extra: Partial<Record<string, Partial<Row>>> = {}): Row[] {
  return people
    .filter((p) => p.is_active && p.role !== "director" && p.role !== "tv")
    .map((p) => ({ id: p.id, name: p.full_name, busy: false, late: 0, ...extra[p.id] }));
}

const order = busyFirst<Row>((row) => row.busy);
const options = { order, lateOf: (row: Row) => row.late };
const ids = (rows: readonly Row[]) => rows.map((row) => row.id);

describe("crewLanes (D-239)", () => {
  it("a company with no department stays one flat block", () => {
    const people = [person("boss", "Ерлан Сапаров", null, "director"), person("a", "Асхат", null), person("b", "Бахыт", null)];
    expect(crewLanes(rowsOf(people), people, [], options)).toBeNull();
    // the departments not known (loading, failed): flat as well
    expect(crewLanes(rowsOf(people), people, undefined, options)).toBeNull();
    expect(crewLanes(rowsOf(people), people, null, options)).toBeNull();
  });

  it("one department: the head first, the rest busy first, then by name; the loose last", () => {
    const people = [
      person("boss", "Ерлан Сапаров", null, "director"),
      person("h", "Яна Головина", "sales", "manager"),
      person("a", "Асхат", "sales"),
      person("b", "Бахыт", "sales"),
      person("c", "Вадим", "sales"),
      person("s", "Сауле", null, "secretary"),
      person("k", "Канат", null, "shopkeeper"),
      person("tv", "Экран", null, "tv"),
    ];
    const rows = rowsOf(people, { c: { busy: true }, h: { busy: false } });
    const lanes = crewLanes(rows, people, [dept("sales", "Продажи", "h")], options);
    expect(lanes?.map((lane) => lane.key)).toEqual(["sales", "loose"]);
    const [sales, loose] = lanes!;
    expect(ids(sales.rows)).toEqual(["h", "c", "a", "b"]);
    expect(sales.head?.id).toBe("h");
    expect(sales.vacant).toBe(false);
    expect(sales.title).toBe("Продажи");
    expect(sales.depth).toBe(0);
    // the secretary and the storekeeper stand in «Без отдела»; the director and the wall nowhere
    expect(loose.department).toBeNull();
    expect(loose.title).toBe("Без отдела");
    expect(ids(loose.rows)).toEqual(["k", "s"]);
  });

  it("groups three levels deep stand under their department, depth first, with the way from under the top", () => {
    const people = [
      person("h1", "Марат", "sales", "manager"),
      person("h2", "Динара", "opt", "manager"),
      person("h3", "Тимур", "almaty", "manager"),
      person("a", "Асхат", "sales"),
      person("b", "Бахыт", "opt"),
      person("c", "Вадим", "almaty"),
      person("d", "Галым", "books"),
      person("e", "Елена", "retail"),
    ];
    const departments = [
      dept("books", "Бухгалтерия"),
      dept("sales", "Продажи", "h1"),
      dept("opt", "Опт", "h2", "sales"),
      dept("almaty", "Филиал Алматы", "h3", "opt"),
      dept("retail", "Розница", null, "sales"),
    ];
    const lanes = crewLanes(rowsOf(people), people, departments, options)!;
    // «Структура»'s order: the top by name, each with its own under it, by name
    expect(lanes.map((lane) => [lane.key, lane.depth, lane.title, lane.top])).toEqual([
      ["books", 0, "Бухгалтерия", "books"],
      ["sales", 0, "Продажи", "sales"],
      ["opt", 1, "Опт", "sales"],
      ["almaty", 2, "Опт › Филиал Алматы", "sales"],
      ["retail", 1, "Розница", "sales"],
    ]);
    const byKey = new Map(lanes.map((lane) => [lane.key, lane]));
    expect(byKey.get("almaty")?.path).toBe("Продажи › Опт › Филиал Алматы");
    // the own name apart from the way to it: a long way gives way, the name stays whole
    expect([byKey.get("almaty")?.trail, byKey.get("almaty")?.name]).toEqual(["Опт", "Филиал Алматы"]);
    expect([byKey.get("opt")?.trail, byKey.get("sales")?.trail]).toEqual(["", ""]);
    expect(ids(byKey.get("opt")!.rows)).toEqual(["h2", "b"]);
    // the totals count the groups under: Продажи 2 + Опт 2 + Алматы 2 + Розница 1
    expect(byKey.get("sales")?.total).toBe(7);
    expect(byKey.get("opt")?.total).toBe(4);
    expect(byKey.get("sales")?.nested).toBe(true);
    expect(byKey.get("almaty")?.nested).toBe(false);
    expect(laneFacts(byKey.get("sales")!)).toMatchObject({ people: "2 человека", total: "всего 7" });
  });

  it("a department nobody heads says so; its people are drawn by name", () => {
    const people = [person("a", "Бахыт", "store"), person("b", "Асхат", "store")];
    const [store] = crewLanes(rowsOf(people), people, [dept("store", "Склад")], options)!;
    expect(store.vacant).toBe(true);
    expect(store.head).toBeNull();
    expect(ids(store.rows)).toEqual(["b", "a"]);
    // a head who left is no head: the place is vacant
    const gone = [...people, person("h", "Ушедший", "store", "manager", false)];
    const [again] = crewLanes(rowsOf(gone), gone, [dept("store", "Склад", "h")], options)!;
    expect(again.vacant).toBe(true);
    expect(ids(again.rows)).toEqual(["b", "a"]);
  });

  it("a head whose card says another department is drawn once — as the head", () => {
    const people = [person("h", "Марат", "books", "manager"), person("a", "Асхат", "sales"), person("b", "Бахыт", "books")];
    const departments = [dept("books", "Бухгалтерия"), dept("sales", "Продажи", "h")];
    const lanes = crewLanes(rowsOf(people), people, departments, options)!;
    const byKey = new Map(lanes.map((lane) => [lane.key, lane]));
    expect(ids(byKey.get("sales")!.rows)).toEqual(["h", "a"]);
    expect(ids(byKey.get("books")!.rows)).toEqual(["b"]);
    const all = lanes.flatMap((lane) => ids(lane.rows));
    expect(new Set(all).size).toBe(all.length);
  });

  it("a person of no department, or of one that is gone, stands in «Без отдела»", () => {
    const people = [person("a", "Асхат", "sales"), person("b", "Бахыт", null), person("c", "Вадим", "gone")];
    const lanes = crewLanes(rowsOf(people), people, [dept("sales", "Продажи")], options)!;
    expect(lanes.map((lane) => lane.key)).toEqual(["sales", "loose"]);
    expect(ids(lanes[1].rows)).toEqual(["b", "c"]);
    // nobody loose — no «Без отдела»
    const placed = [person("a", "Асхат", "sales")];
    expect(crewLanes(rowsOf(placed), placed, [dept("sales", "Продажи")], options)!.map((lane) => lane.key)).toEqual(["sales"]);
  });

  it("an empty department is a lane with quiet words and no circles", () => {
    const people = [person("a", "Асхат", null)];
    const departments = [dept("store", "Склад"), dept("supply", "Снабжение"), dept("site", "Площадка", null, "supply")];
    const withSite = [...people, person("b", "Бахыт", "site")];
    const lanes = crewLanes(rowsOf(withSite), withSite, departments, options)!;
    const byKey = new Map(lanes.map((lane) => [lane.key, lane]));
    expect(byKey.get("store")!.rows).toEqual([]);
    expect(laneFacts(byKey.get("store")!)).toEqual({ people: null, total: null, late: null, empty: "В отделе пока никого" });
    // nobody of its own, its people in a group under it
    expect(laneFacts(byKey.get("supply")!)).toEqual({ people: null, total: "всего 1", late: null, empty: "Люди — в группах ниже" });
    expect(laneFacts(byKey.get("site")!)).toMatchObject({ people: "1 человек", empty: null });
  });

  it("the lane's late count is the circles' own red, summed", () => {
    const people = [person("h", "Марат", "sales", "manager"), person("a", "Асхат", "sales"), person("b", "Бахыт", "sales")];
    const rows = rowsOf(people, { a: { late: 2, busy: true }, b: { late: 1, busy: true } });
    const [sales] = crewLanes(rows, people, [dept("sales", "Продажи", "h")], options)!;
    expect(sales.late).toBe(3);
    expect(laneFacts(sales)).toEqual({ people: "3 человека", total: null, late: "3 просрочки", empty: null });
    // with no rule of late, nothing is red
    expect(crewLanes(rows, people, [dept("sales", "Продажи", "h")], { order })![0].late).toBe(0);
  });

  it("fifty people in eight departments with groups: everyone once, the tree's order, the loose last", () => {
    const names = Array.from({ length: 50 }, (_, i) => `Человек ${String(i + 1).padStart(2, "0")}`);
    const tops = ["Продажи", "Бухгалтерия", "Склад", "Юристы", "Логистика", "Производство", "Кадры", "Снабжение"];
    const departments: Department[] = tops.map((name, i) => dept(`d${i}`, name, i === 2 ? null : `p${i * 5}`));
    departments.push(dept("g1", "Опт", "p40", "d0"), dept("g2", "Филиал", "p43", "g1"));
    const people: OrgPerson[] = names.map((name, i) => {
      const where = i >= 46 ? null : i >= 43 ? "g2" : i >= 40 ? "g1" : `d${Math.floor(i / 5)}`;
      return person(`p${i}`, name, where, departments.some((d) => d.head_id === `p${i}`) ? "manager" : "employee");
    });
    people.push(person("sec", "Секретарь", null, "secretary"), person("boss", "Директор", null, "director"));
    const rows = rowsOf(people, Object.fromEntries(people.map((p, i) => [p.id, { busy: i % 3 === 0 }])));
    const lanes = crewLanes(rows, people, departments, options)!;
    const all = lanes.flatMap((lane) => ids(lane.rows));
    expect(all).toHaveLength(51);
    expect(new Set(all).size).toBe(51);
    expect(all).not.toContain("boss");
    // tops by name, the groups right under «Продажи», «Без отдела» last
    expect(lanes.map((lane) => lane.title)).toEqual([
      "Бухгалтерия",
      "Кадры",
      "Логистика",
      "Продажи",
      "Опт",
      "Опт › Филиал",
      "Производство",
      "Склад",
      "Снабжение",
      "Юристы",
      "Без отдела",
    ]);
    for (const lane of lanes) {
      if (lane.head) expect(lane.rows[0].id).toBe(lane.head.id);
      // under the head: busy first, then by name
      const rest = lane.head ? lane.rows.slice(1) : lane.rows;
      expect(rest).toEqual([...rest].sort(order));
    }
    expect(lanes.find((lane) => lane.title === "Продажи")?.total).toBe(11);
    expect(lanes.at(-1)?.rows.map((row) => row.id)).toContain("sec");
  });
});
