import { describe, expect, it } from "vitest";

import { personNow } from "@/lib/desk/tasks";
import { alarmLoad, foldLoads, loadColor, ownRule } from "@/lib/people/loads";
import type { Department } from "@/lib/people/org";
import type { BoardTask } from "@/lib/pulse/board";
import type { HeadTree } from "@/lib/tasks/department";
import { GIVE_LIMITS } from "@/lib/tasks/give";

import { teamDesk } from "./figures";
import { byNeed, giveHints, HANDED_IN, HEAVY_LOAD, isBusy, peopleLanes, teamLoad, teamPeople, type Staff } from "./people";

const NOW = new Date("2026-12-07T06:00:00Z");
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR).toISOString();

const marat = { userId: "marat", role: "manager" } as const;
const department = (id: string, name: string, head_id: string | null, parent_id: string | null): Department => ({ id, company_id: "c", name, head_id, parent_id, created_at: at(-999), updated_at: at(-999) });
// Марат heads «Продажи»; «Опт» under it is Ерлан's group, «Филиал Алматы» stands under «Опт»; «Склад» is a neighbour
const departments = [
  department("sales", "Продажи", "marat", null),
  department("opt", "Опт", "erlan", "sales"),
  department("almaty", "Филиал Алматы", null, "opt"),
  department("retail", "Розница", null, "sales"),
  department("store", "Склад", null, null),
];
const staff = (id: string, full_name: string, more: Partial<Staff> = {}): Staff => ({ id, full_name, role: "employee", is_active: true, availability: "active", away_until: null, department_id: "sales", ...more });
const roster: Staff[] = [
  staff("marat", "Марат Оспанов", { role: "manager" }),
  staff("aigul", "Айгуль Сейтказиева"),
  staff("madi", "Мади Каримов"),
  staff("stas", "Стас Ковалев"),
  staff("timur", "Тимур Ахметов"),
  staff("erlan", "Ерлан Бекмуханов", { role: "manager", department_id: "opt" }),
  staff("dana", "Дана Жумабаева", { department_id: "opt" }),
  staff("kamila", "Камила Рахимова", { department_id: "almaty", availability: "vacation" }),
  staff("gone", "Ушёл Человек", { is_active: false }),
  staff("keeper", "Кладовщик", { department_id: "store" }),
];
const branch = new Set(["aigul", "madi", "stas", "timur", "erlan", "dana", "kamila", "gone"]);
const reach = { people: branch, departments: new Set(["sales", "opt", "almaty", "retail"]) };
const tree: HeadTree = {
  departments: departments.map(({ id, head_id, parent_id }) => ({ id, head_id, parent_id })),
  people: roster.map(({ id, is_active, availability, full_name }) => ({ id, is_active, availability, full_name })),
};

let n = 0;
function task(change: Partial<BoardTask> & { status: BoardTask["status"] }): BoardTask {
  n += 1;
  return {
    id: `t${n}`,
    company_id: "c",
    author_id: "marat",
    assignee_id: "aigul",
    department_id: "sales",
    delegated_from: null,
    title: `Задача ${n}`,
    body: null,
    priority: "normal",
    deadline: at(72),
    created_at: at(-5),
    updated_at: at(-5),
    accepted_at: null,
    completed_at: null,
    closed_at: null,
    scheduled_send_at: null,
    assignee: { full_name: "" },
    author: { full_name: "Марат Оспанов" },
    question: null,
    question_id: null,
    question_at: null,
    decline_reason: null,
    time_request: null,
    suggestion: null,
    last_message: null,
    seen_seq: 0,
    ...change,
  } as unknown as BoardTask;
}

function rows(): BoardTask[] {
  return [
    // Айгуль: one late, one in work
    task({ id: "late", status: "accepted", deadline: at(-3), title: "Сверить остатки" }),
    task({ id: "work", status: "accepted" }),
    // Мади: handed in — waits for Марат
    task({ id: "review", status: "pending_review", assignee_id: "madi" }),
    // Стас: only the director's order — work, not Марат's alarm, late as it is
    task({ id: "boss", status: "accepted", assignee_id: "stas", author_id: "boss", department_id: null, deadline: at(-9) }),
    // Дана: her group's own late work — Ерлан chases it
    task({ id: "group", status: "accepted", assignee_id: "dana", author_id: "erlan", department_id: "opt", deadline: at(-2) }),
    // closed work is nobody's load
    task({ id: "closed", status: "done", assignee_id: "timur", closed_at: at(-30) }),
  ];
}

function people(list: BoardTask[] = rows(), unreached?: ReadonlySet<string>) {
  const desk = teamDesk(list, [], marat, reach, tree, NOW);
  return { desk, people: teamPeople(roster, desk, marat, branch, departments, tree, NOW, { unreached }) };
}

describe("teamPeople", () => {
  it("is the branch's working people: nobody outside it, nobody who left, not the head himself", () => {
    expect(people().people.map((person) => person.id).sort()).toEqual(["aigul", "dana", "erlan", "kamila", "madi", "stas", "timur"]);
  });

  it("says each person in the words and the colour of «Команда сейчас» (`personNow` over the head's own alarm)", () => {
    const { desk, people: list } = people();
    const loads = foldLoads(
      desk.all.filter((row) => row.status !== "done").map((row) => ({ id: row.id, title: row.title, assignee_id: row.assignee_id, author_id: row.author_id, department_id: row.department_id, delegated_from: row.delegated_from, deadline: row.deadline, status: row.status, created_at: row.created_at })),
      ownRule(marat, departments, tree),
      NOW.getTime(),
    );
    const aigul = list.find((person) => person.id === "aigul")!;
    const load = alarmLoad(loads.aigul);
    const said = personNow({ availability: "active" }, load, loadColor(load, true, NOW.getTime()), desk.all.filter((row) => row.assignee_id === "aigul"), desk.reasons, NOW);
    expect({ ring: aigul.ring, line: aigul.line }).toEqual({ ring: said.ring, line: said.line });
    expect(aigul).toMatchObject({ ring: "danger", word: "1 просрочка", late: 1, active: 2 });
  });

  it("the holder of an order passed down further: a lime circle, its word the step below (D-269, `withRelay`)", () => {
    // Марат's order to Ерлан, passed down by Ерлан to Дана, in time
    const list = [task({ id: "order", status: "accepted", assignee_id: "erlan", assignee: { full_name: "Ерлан Бекмуханов" } }), task({ id: "sub", status: "accepted", assignee_id: "dana", author_id: "erlan", department_id: "opt", delegated_from: "order", assignee: { full_name: "Дана Жумабаева" } })];
    const of = (id: string, rows: BoardTask[]) => people(rows).people.find((person) => person.id === id)!;
    const erlan = of("erlan", list);
    expect(erlan).toMatchObject({ relay: true, word: "делегирована · в работе" });
    expect(erlan.look.tone).toBe("var(--relay)");
    expect(erlan.look.lead?.relay?.doer).toBe("Дана");
    // not taken below yet; handed in below — the step says so
    expect(of("erlan", [list[0], { ...list[1], status: "sent" } as BoardTask]).word).toBe("делегирована · ждёт принятия");
    expect(of("erlan", [list[0], { ...list[1], status: "pending_review" } as BoardTask]).word).toBe("делегирована · сдано");
    // late, the order is the person's alarm in its own words, not the stage
    const late = of("erlan", [{ ...list[0], deadline: at(-2) } as BoardTask, list[1]]);
    expect(late.relay).toBe(false);
    // the doer's own circle is her work, not the stage
    expect(of("dana", list).relay).toBe(false);
    // nothing passed down: no stage
    expect(people().people.every((person) => !person.relay)).toBe(true);
  });

  it("work handed in to him is amber; a director's late order and a group's late work keep the person busy, never red (D-224, D-234)", () => {
    const { people: list } = people();
    const of = (id: string) => list.find((person) => person.id === id)!;
    expect(of("madi")).toMatchObject({ ring: "warn", word: "на проверке" });
    expect(of("stas").ring).not.toBe("danger");
    expect(of("stas")).toMatchObject({ active: 1, late: 0 });
    expect(of("stas").look.busy).toBe(true);
    expect(of("dana").ring).not.toBe("danger");
    expect(of("dana").look.busy).toBe(true);
  });

  it("work handed in to somebody else has its word too: never an empty line under a lit circle", () => {
    // Дана's only task waits for Ерлан's «Принять» — neither in her hands nor on Марат's review
    const { people: list } = people([task({ status: "pending_review", assignee_id: "dana", author_id: "erlan", department_id: "opt", deadline: null })]);
    const dana = list.find((person) => person.id === "dana")!;
    expect(dana).toMatchObject({ word: HANDED_IN, line: HANDED_IN });
  });

  it("nothing open — «дел нет», the circle is down; vacation is the whole line", () => {
    const { people: list } = people();
    const timur = list.find((person) => person.id === "timur")!;
    expect(timur).toMatchObject({ line: "дел нет", active: 0, absence: null });
    expect(isBusy(timur)).toBe(false);
    expect(list.find((person) => person.id === "kamila")).toMatchObject({ line: "в отпуске", absence: "vacation" });
  });

  it("the circle is the phone's own (`lookOf`): the stage of the loudest task the head runs", () => {
    const { people: list } = people();
    expect(list.find((person) => person.id === "aigul")!.look).toMatchObject({ busy: true, ring: "spinning", arcs: 2 });
    expect(list.find((person) => person.id === "madi")!.look).toMatchObject({ busy: true, ring: "closed" });
    expect(list.find((person) => person.id === "timur")!.look).toMatchObject({ busy: false, ring: "idle" });
  });

  it("marks whom pushes do not reach and who carries a lot", () => {
    const many = Array.from({ length: HEAVY_LOAD }, () => task({ status: "accepted", assignee_id: "timur" }));
    const { people: list } = people([...rows(), ...many], new Set(["dana"]));
    expect(list.filter((person) => person.noPush).map((person) => person.id)).toEqual(["dana"]);
    expect(list.filter((person) => person.heavy).map((person) => person.id)).toEqual(["timur"]);
  });

  it("until the departments are read nothing is red: the alarm waits for the tree", () => {
    const desk = teamDesk(rows(), [], marat, reach, tree, NOW);
    const list = teamPeople(roster, desk, marat, branch, undefined, tree, NOW);
    expect(list.find((person) => person.id === "aigul")).toMatchObject({ active: 2 });
    expect(list.every((person) => person.ring !== "danger" || person.id === "aigul")).toBe(true);
  });
});

describe("teamLoad", () => {
  it("who is free to take the next task, who is away, who carries a lot", () => {
    const load = teamLoad(people().people);
    expect(load).toMatchObject({ total: 7, away: 1, busy: 4 });
    expect(load.free.map((person) => person.id).sort()).toEqual(["erlan", "timur"]);
    expect(load.heavy).toEqual([]);
  });
});

describe("peopleLanes", () => {
  it("his own department first, then its groups in the tree's order; an empty group and the neighbours are not there", () => {
    const { people: list } = people();
    const lanes = peopleLanes(list, roster, departments, "sales")!;
    expect(lanes.map((lane) => lane.name)).toEqual(["Продажи", "Опт", "Филиал Алматы"]);
    // the busy first, by name inside (the computer's order)
    expect(lanes[0].rows.map((person) => person.id)).toEqual(["aigul", "madi", "stas", "timur"]);
    // a group's head leads its lane
    expect(lanes[1].rows.map((person) => person.id)).toEqual(["erlan", "dana"]);
    expect(lanes[1].head?.id).toBe("erlan");
    expect(lanes[0].late).toBe(1);
  });

  it("no departments read, or no department of his own — no lanes: the block is one row", () => {
    const { people: list } = people();
    expect(peopleLanes(list, roster, undefined, "sales")).toBeNull();
    expect(peopleLanes(list, roster, departments, null)).toBeNull();
  });

  it("flat, the people stand by who needs him first", () => {
    const { people: list } = people();
    expect(byNeed(list).map((person) => person.id)).toEqual(["aigul", "madi", "dana", "stas", "erlan", "timur", "kamila"]);
  });
});

describe("what the circle says", () => {
  it("what waits for the head is «ждёт решения» — the word of the verdict and the tile", () => {
    const madi = people().people.find((person) => person.id === "madi")!;
    expect(madi.line).not.toContain("вас");
  });

  it("a deadline asked for is not a question: the badge is a clock; a question keeps its «?»", () => {
    const request = { id: "m", proposed: at(48), created_at: at(-1) } as unknown as BoardTask["time_request"];
    const asked = people([task({ status: "accepted", time_request: request })]).people.find((person) => person.id === "aigul")!;
    expect(asked.look.badge).toBe("question");
    expect(asked.asksTime).toBe(true);
    const both = people([task({ status: "accepted", time_request: request }), task({ status: "accepted", question: "Какой склад?" })]).people.find((person) => person.id === "aigul")!;
    expect(both.asksTime).toBe(false);
    const plain = people().people.find((person) => person.id === "aigul")!;
    expect(plain.asksTime).toBe(false);
  });
});

describe("giveHints", () => {
  it("the word of the circle under each name; the free first, the busy by their load, those away last", () => {
    const { people: list } = people();
    const hints = giveHints(list, peopleLanes(list, roster, departments, "sales"), GIVE_LIMITS.people);
    expect(hints.notes.get("timur")).toBe("дел нет");
    expect(hints.notes.get("kamila")).toBe("в отпуске");
    expect(hints.notes.get("aigul")).toBe(list.find((person) => person.id === "aigul")!.word);
    const free = list.filter((person) => person.absence === null && !isBusy(person)).map((person) => person.id);
    expect(hints.firstIds.slice(0, free.length).sort()).toEqual([...free].sort());
    expect(hints.firstIds.at(-1)).toBe("kamila");
    expect(hints.firstIds).toHaveLength(list.length);
  });

  it("the row of everybody at work leaves out who is on vacation or on sick leave — and is named for what it holds", () => {
    const { people: list } = people();
    const { group } = giveHints(list, null, GIVE_LIMITS.people);
    // Камила is on vacation: the row does not promise «Весь отдел»
    expect(group?.label).toBe("Все, кто на работе");
    expect(group?.ids).not.toContain("kamila");
    expect(group?.ids.sort()).toEqual(list.filter((person) => person.id !== "kamila").map((person) => person.id).sort());
    // with everybody at work the row is the whole department
    const here = list.filter((person) => person.id !== "kamila");
    expect(giveHints(here, null, GIVE_LIMITS.people).group).toMatchObject({ label: "Весь отдел", ids: here.map((person) => person.id) });
  });

  it("a branch larger than one task may hold: the row is his own department under its name; a set of one is no row", () => {
    const { people: list } = people();
    const lanes = peopleLanes(list, roster, departments, "sales");
    const own = giveHints(list, lanes, 4).group;
    expect(own?.label).toBe("Продажи");
    expect(own?.ids.sort()).toEqual(["aigul", "madi", "stas", "timur"]);
    expect(giveHints(list, null, 4).group).toBeNull();
    expect(giveHints(list.slice(0, 1), null, GIVE_LIMITS.people).group).toBeNull();
  });
});
