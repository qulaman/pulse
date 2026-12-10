import { describe, expect, it } from "vitest";

import { headReasons } from "@/lib/desk/head";
import type { BoardTask } from "@/lib/pulse/board";
import type { HeadTree } from "@/lib/tasks/department";
import { decisionsOf, departmentLane, headScreen, headWaitingCount, oneCardPerWork } from "@/lib/tasks/head-view";
import { directorScreen } from "@/lib/tasks/overview";

import { moveGroups, openByItself, ownCalling, standingInFor, standInNotice, teamDesk, teamVerdict } from "./figures";

const NOW = new Date("2026-12-07T06:00:00Z");
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR).toISOString();

const marat = { userId: "marat", role: "manager" } as const;
// Марат heads «Продажи»; «Опт» under it is Ерлан's group
const reach = { people: new Set(["erlan", "aigul", "madi", "dana"]), departments: new Set(["sales", "opt"]) };
const tree: HeadTree = {
  departments: [
    { id: "sales", head_id: "marat", parent_id: null },
    { id: "opt", head_id: "erlan", parent_id: "sales" },
  ],
  people: [
    { id: "marat", is_active: true, availability: "active", full_name: "Марат Оспанов" },
    { id: "erlan", is_active: true, availability: "active", full_name: "Ерлан Бекмуханов" },
  ],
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
    deadline: at(48),
    created_at: at(-5),
    updated_at: at(-5),
    accepted_at: null,
    completed_at: null,
    closed_at: null,
    scheduled_send_at: null,
    assignee: { full_name: "Айгуль Сейтказиева" },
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

/** A day of «Продажи»: decisions of every kind, a late one, work in hand, the quiet and the far. */
function day(): BoardTask[] {
  return [
    task({ id: "review", status: "pending_review" }),
    task({ id: "refused", status: "declined", assignee_id: "madi", decline_reason: "Нет доступа" }),
    task({ id: "question", status: "accepted", question: "По дилерам или по городам?" }),
    task({ id: "time", status: "accepted", assignee_id: "madi", time_request: { id: "r", proposed: at(72), words: null, at: at(-1), senderId: "madi" } }),
    task({ id: "late", status: "accepted", deadline: at(-3) }),
    task({ id: "work", status: "accepted", assignee_id: "madi" }),
    task({ id: "fresh", status: "sent", created_at: at(-0.1) }),
    task({ id: "stale", status: "sent", created_at: at(-2), assignee_id: "dana" }),
    task({ id: "held", status: "scheduled", scheduled_send_at: at(14) }),
    task({ id: "closed", status: "done", closed_at: at(-1) }),
    // the director's order to Марат's person: seen, not run
    task({ id: "boss", status: "pending_review", department_id: null, author_id: "boss", assignee_id: "madi" }),
    // the group's own work: Ерлан decides it, Марат only sees it
    task({ id: "group", status: "pending_review", department_id: "opt", author_id: "erlan", assignee_id: "dana" }),
  ];
}

const own = [
  { id: "o1", status: "sent" as const, deadline: at(6) },
  { id: "o2", status: "accepted" as const, deadline: at(30) },
];

describe("teamDesk", () => {
  it("counts the tiles as the status bar of «Отдел» counts them", () => {
    const rows = day();
    const desk = teamDesk(rows, own, marat, reach, tree, NOW);
    // «Отдел» by hand: its lane, its reasons, one card per work, the director's screen in the head's words
    const lane = departmentLane(rows, marat, reach, tree);
    const reasons = headReasons(lane.all, marat, reach, NOW, tree);
    const listed = oneCardPerWork(lane.all, (id) => reasons.has(id));
    const heard = listed.filter((row) => !lane.quiet.has(row.id) && !lane.far.has(row.id));
    const seen = listed.filter((row) => lane.quiet.has(row.id) || lane.far.has(row.id));
    const screen = headScreen(directorScreen(heard, reasons, NOW, { seen }));
    const count = (key: string) => screen.segments.find((segment) => segment.key === key)?.count ?? 0;

    expect(desk.screen).toEqual(screen);
    expect(desk.figures.late).toBe(count("overdue"));
    expect(desk.figures.working).toBe(count("working"));
    expect(desk.figures.untaken).toBe(count("unseen"));
    expect(desk.figures.scheduled).toBe(count("scheduled"));
    expect(desk.figures.aside).toBe(count("aside"));
    expect(desk.figures.yours).toBe(screen.value);
    expect(desk.figures.open).toBe(screen.open);
  });

  it("says the numbers of the day", () => {
    const { figures } = teamDesk(day(), own, marat, reach, tree, NOW);
    expect(figures).toMatchObject({ yours: 5, decisions: 4, review: 1, time: 1, question: 1, declined: 1, late: 1, working: 1, untaken: 2, untakenStale: 1, scheduled: 1, aside: 2, own: 1, ownCalls: 1, ownLate: 0 });
  });

  it("the decisions are the number of the «Отдел» chip, the badge — the «Дела» tab's", () => {
    const rows = day();
    const desk = teamDesk(rows, own, marat, reach, tree, NOW);
    const lane = departmentLane(rows, marat, reach, tree);
    expect(desk.figures.decisions).toBe(decisionsOf(lane.all, marat, reach, tree).length);
    expect(desk.figures.badge).toBe(headWaitingCount(own, lane.all, marat, reach, NOW, tree));
    expect(desk.figures.badge).toBe(desk.figures.decisions + desk.figures.own);
  });

  it("queues «Ждут меня» as its tab does: review, time, question, refusal, then the late", () => {
    const desk = teamDesk(day(), own, marat, reach, tree, NOW);
    expect(desk.queue.map((item) => item.task.id)).toEqual(["review", "time", "question", "refused", "late"]);
    expect(desk.queue.map((item) => item.reason)).toEqual(["review", "time", "question", "declined", "overdue"]);
    expect(desk.queue).toHaveLength(desk.figures.yours);
  });

  it("neither the director's orders to his people nor a group's own work wait for him", () => {
    const desk = teamDesk(day(), own, marat, reach, tree, NOW);
    expect(desk.quiet.has("boss")).toBe(true);
    expect(desk.far.has("group")).toBe(true);
    expect(desk.reasons.has("boss")).toBe(false);
    expect(desk.reasons.has("group")).toBe(false);
    expect(desk.queue.some((item) => item.task.id === "boss" || item.task.id === "group")).toBe(false);
  });

  it("an order to somebody pushes do not reach needs him at once", () => {
    const rows = [task({ id: "fresh", status: "sent", created_at: at(-0.05), assignee_id: "dana" })];
    expect(teamDesk(rows, [], marat, reach, tree, NOW).figures.untakenStale).toBe(0);
    const blind = teamDesk(rows, [], marat, reach, tree, NOW, { noPush: new Set(["dana"]) });
    expect(blind.figures.untakenStale).toBe(1);
    expect([...blind.stale]).toEqual(["fresh"]);
  });

  it("an order to somebody pushes do not reach is «не принята», not «давно»: it is minutes old", () => {
    const blind = teamDesk([task({ status: "sent", created_at: at(-0.05), assignee_id: "dana" })], [], marat, reach, tree, NOW, { noPush: new Set(["dana"]) });
    expect(blind.figures).toMatchObject({ untakenStale: 1, untakenBlind: 1 });
    expect(teamVerdict(blind).headline).toBe("1 не принята — без уведомлений");
    // one of each: neither word is true of both
    const rows = [task({ status: "sent", created_at: at(-0.05), assignee_id: "dana" }), task({ status: "sent", created_at: at(-3), assignee_id: "madi" })];
    const mixed = teamDesk(rows, [], marat, reach, tree, NOW, { noPush: new Set(["dana"]) });
    expect(mixed.figures).toMatchObject({ untakenStale: 2, untakenBlind: 1 });
    expect(teamVerdict(mixed).headline).toBe("2 не приняты");
  });

  it("names the orders nobody has taken for long", () => {
    const desk = teamDesk(day(), own, marat, reach, tree, NOW);
    expect([...desk.stale]).toEqual(["stale"]);
  });

  it("a task and its subtask are one card; the subtask stands alone only when it calls him", () => {
    const rows = [
      task({ id: "parent", status: "accepted", assignee_id: "erlan" }),
      task({ id: "child", status: "accepted", assignee_id: "dana", author_id: "erlan", department_id: "opt", delegated_from: "parent" }),
    ];
    const desk = teamDesk(rows, [], marat, reach, tree, NOW);
    expect(desk.listed.map((row) => row.id)).toEqual(["parent"]);
    expect(desk.all).toHaveLength(2);
    expect(desk.delegates.get("parent")?.id).toBe("child");
    expect(desk.figures.working).toBe(1);
  });

  it("while the group's head is away its work waits for the head above (D-236)", () => {
    const away: HeadTree = { ...tree, people: [tree.people![0], { ...tree.people![1], availability: "vacation" }] };
    const desk = teamDesk(day(), own, marat, reach, away, NOW);
    expect(desk.reasons.get("group")).toBe("review");
    expect(desk.figures.review).toBe(2);
    // …and the home says whom he decides for, in the words the away head reads on his own screen
    expect(desk.standsFor).toEqual([{ id: "erlan", name: "Ерлан Бекмуханов", away: "vacation" }]);
    expect(standInNotice(desk.standsFor)).toBe("Ерлан в отпуске — решения по отделу сейчас принимаете вы");
  });

  it("stands in for nobody while every head under him is at work — and for nobody while away himself", () => {
    expect(teamDesk(day(), own, marat, reach, tree, NOW).standsFor).toEqual([]);
    expect(standInNotice([])).toBeNull();
    const both: HeadTree = { ...tree, people: [{ ...tree.people![0], availability: "sick" }, { ...tree.people![1], availability: "vacation" }] };
    expect(standingInFor(marat, both)).toEqual([]);
    expect(teamDesk(day(), own, marat, reach, both, NOW).standsFor).toEqual([]);
  });

  it("a head who has left, or one on a short «не на месте», is not stood in for; two away heads are both named", () => {
    const left: HeadTree = { ...tree, people: [tree.people![0], { ...tree.people![1], is_active: false, availability: "vacation" }] };
    expect(standingInFor(marat, left)).toEqual([]);
    const out: HeadTree = { ...tree, people: [tree.people![0], { ...tree.people![1], availability: "out" }] };
    expect(standingInFor(marat, out)).toEqual([]);
    const two: HeadTree = {
      departments: [...tree.departments, { id: "retail", head_id: "dana", parent_id: "sales" }],
      people: [tree.people![0], { ...tree.people![1], availability: "vacation" }, { id: "dana", is_active: true, availability: "sick", full_name: "Дана Жумабаева" }],
    };
    expect(standInNotice(standingInFor(marat, two))).toBe("Ерлан в отпуске, Дана на больничном — решения по отделам сейчас принимаете вы");
    // a group two levels down whose own head above is at work is that head's to decide, not his
    const deep: HeadTree = {
      departments: [...tree.departments, { id: "north", head_id: "dana", parent_id: "opt" }],
      people: [...tree.people!, { id: "dana", is_active: true, availability: "sick", full_name: "Дана Жумабаева" }],
    };
    expect(standingInFor(marat, deep)).toEqual([]);
  });

  it("away himself, nothing calls him and the screen says who decides", () => {
    const sick: HeadTree = { ...tree, people: [{ ...tree.people![0], availability: "sick" }, tree.people![1]] };
    const desk = teamDesk(day(), own, marat, reach, sick, NOW);
    expect(desk.away).toBe("Вы на больничном — решения по отделу сейчас принимает директор");
    expect(desk.figures.yours).toBe(0);
    expect(desk.queue).toEqual([]);
    expect(teamVerdict(desk)).toMatchObject({ kind: "away", tone: "muted", headline: "Вас замещают", detail: desk.away });
  });
});

describe("teamVerdict", () => {
  it("his move: the status screen of «Отдел» as it is, red while something is late", () => {
    const desk = teamDesk(day(), [], marat, reach, tree, NOW);
    const verdict = teamVerdict(desk);
    expect(verdict).toMatchObject({ kind: "move", tone: "danger", value: 5, eyebrow: "Ваш ход", label: "задач ждут вас" });
    // the one line of the home: the tiles' own numbers, in the order their cards stand under it
    expect(verdict.headline).toBe("1 просрочка, 4 ждут решения");
    // each piece in the colour of what it says
    expect(verdict.parts).toEqual([
      { text: "1 просрочка", tone: "danger", key: "late" },
      { text: "4 ждут решения", tone: "warn", key: "decisions" },
    ]);
    // the line holds two things: the third is said quietly under it
    expect(verdict.rest).toEqual([{ text: "1 не принята давно", tone: "warn", key: "untaken" }]);
    expect(verdict.detail).toContain("1 на проверке");
    expect(verdict.under).toBe("");
  });

  it("amber with decisions and nothing late", () => {
    const desk = teamDesk([task({ status: "pending_review" })], [], marat, reach, tree, NOW);
    expect(teamVerdict(desk)).toMatchObject({ kind: "move", tone: "warn", value: 1, headline: "1 ждёт решения" });
  });

  it("no decision, an order nobody has taken for long: it needs him all the same", () => {
    const desk = teamDesk([task({ status: "sent", created_at: at(-2) })], [], marat, reach, tree, NOW);
    expect(teamVerdict(desk)).toMatchObject({ kind: "attention", tone: "warn", eyebrow: "Требует внимания", headline: "1 не принята давно", rest: [] });
  });

  it("a deadline within the hour is said before it is late", () => {
    const desk = teamDesk([task({ status: "accepted", deadline: at(0.5) })], [], marat, reach, tree, NOW);
    expect(desk.figures.soon).toBe(1);
    expect(teamVerdict(desk)).toMatchObject({ kind: "attention", tone: "warn", headline: "1 срок близко" });
  });

  it("calm only with work taken: «Всё идёт по плану», in the head's words", () => {
    const desk = teamDesk([task({ status: "accepted" }), task({ status: "accepted", assignee_id: "madi" })], [], marat, reach, tree, NOW);
    expect(teamVerdict(desk)).toMatchObject({ kind: "calm", tone: "ok", value: 2, eyebrow: "Всё идёт по плану", label: "задачи у отдела", headline: "Отдел в порядке", parts: [{ text: "Отдел в порядке", tone: "ok" }], under: "2 задачи у отдела · решений от вас не ждут" });
  });

  it("fresh orders nobody has answered yet are not «по плану»", () => {
    const desk = teamDesk([task({ status: "sent", created_at: at(-0.1) })], [], marat, reach, tree, NOW);
    expect(teamVerdict(desk)).toMatchObject({ kind: "waiting", tone: "muted", headline: "Ждём ответа" });
  });

  it("an empty department says so once", () => {
    const desk = teamDesk([], [], marat, reach, tree, NOW);
    expect(teamVerdict(desk)).toMatchObject({ kind: "empty", value: null, label: "У отдела нет открытых задач", headline: "Открытых задач нет" });
  });

  it("an empty department with orders of his own going in time speaks of the department alone", () => {
    const desk = teamDesk([], [{ id: "mine", status: "accepted", deadline: at(60) }], marat, reach, tree, NOW);
    expect(desk.figures).toMatchObject({ ownOpen: 1, ownCalls: 0 });
    expect(teamVerdict(desk)).toMatchObject({ kind: "empty", headline: "У отдела задач нет" });
    // a closed order of his own is not «дела»
    expect(teamVerdict(teamDesk([], [{ id: "old", status: "done", deadline: at(-5) }], marat, reach, tree, NOW)).headline).toBe("Открытых задач нет");
  });
});

describe("his own orders in the verdict", () => {
  const calmRows = () => [task({ status: "accepted" }), task({ status: "accepted", assignee_id: "madi" })];
  const fresh = { id: "new", status: "sent" as const, deadline: at(30) };
  const back = { id: "back", status: "rework" as const, deadline: at(40) };
  // inside three hours of its deadline: «Срок близко» (`SOON_MS`)
  const near = { id: "near", status: "accepted" as const, deadline: at(2) };
  // due today, hours away: still «Принято · в работе»
  const today = { id: "today", status: "accepted" as const, deadline: at(5) };
  const gone = { id: "gone", status: "accepted" as const, deadline: at(-2) };
  const far = { id: "far", status: "accepted" as const, deadline: at(60) };
  const handed = { id: "handed", status: "pending_review" as const, deadline: at(3) };

  it("a calm department is not «в порядке» while the director waits for his «Принял»", () => {
    const desk = teamDesk(calmRows(), [fresh, far], marat, reach, tree, NOW);
    const verdict = teamVerdict(desk);
    expect(desk.figures).toMatchObject({ ownCalls: 1, ownLate: 0, yours: 0 });
    // a new order of his own: the piece and the light in a new order's colour, never amber
    expect(verdict).toMatchObject({ kind: "move", tone: "fresh", headline: "1 ждёт вас лично", rest: [] });
    expect(verdict.parts).toEqual([{ text: "1 ждёт вас лично", tone: "fresh", key: "own" }]);
    // a return alone is orange, a deadline hours away alone — amber
    expect(teamVerdict(teamDesk(calmRows(), [back], marat, reach, tree, NOW)).parts[0]).toMatchObject({ tone: "redo", key: "own" });
    expect(teamVerdict(teamDesk(calmRows(), [near], marat, reach, tree, NOW)).parts[0]).toMatchObject({ tone: "warn", key: "own" });
    // the department's calm is said quietly under it, never in green over his own order
    expect(verdict.under).toBe("Отдел в порядке · 2 задачи у отдела");
  });

  it("a return, a deadline hours away and a late order of his call him too; work in time — due today too — and work handed in do not", () => {
    const calling = ownCalling([far, today, near, handed, gone, back, fresh], NOW);
    // in the order their cards stand on top: new, returned, late, the deadline near
    expect(calling.map((one) => one.task.id)).toEqual(["new", "back", "gone", "near"]);
    expect(calling.map((one) => one.stage)).toEqual(["waiting", "rework", "overdue", "soon"]);
    const desk = teamDesk(calmRows(), [far, today, near, handed, gone, back, fresh], marat, reach, tree, NOW);
    expect(desk.figures).toMatchObject({ ownCalls: 4, ownLate: 1, ownOpen: 7 });
    // his own late order turns the piece and the light red
    expect(teamVerdict(desk)).toMatchObject({ kind: "move", tone: "danger", parts: [{ text: "4 ждут вас лично", tone: "danger", key: "own" }] });
  });

  it("an order passed down and going in time is not his to press; late or back, it is his again", () => {
    const passed = (id: string) => id === "near" || id === "gone";
    expect(ownCalling([near, gone], NOW, passed).map((one) => one.task.id)).toEqual(["gone"]);
    // through the department's rows: the live subtask of his own order
    const rows = [...calmRows(), task({ id: "sub", status: "accepted", assignee_id: "dana", delegated_from: "near" })];
    expect(teamDesk(rows, [near], marat, reach, tree, NOW).figures.ownCalls).toBe(0);
    expect(teamDesk(calmRows(), [near], marat, reach, tree, NOW).figures.ownCalls).toBe(1);
  });

  it("his own stands first in the line, as its cards stand on top; the late is never pushed out of it", () => {
    const desk = teamDesk(day(), [fresh], marat, reach, tree, NOW);
    const verdict = teamVerdict(desk);
    expect(verdict.headline).toBe("1 ждёт вас лично, 1 просрочка");
    expect(verdict.rest.map((part) => part.text)).toEqual(["4 ждут решения", "1 не принята давно"]);
    expect(verdict.tone).toBe("danger");
    expect(verdict.under).toBe("");
  });

  it("with nothing of the department open, his own order is the whole line", () => {
    const verdict = teamVerdict(teamDesk([], [fresh], marat, reach, tree, NOW));
    expect(verdict).toMatchObject({ kind: "move", headline: "1 ждёт вас лично", under: "" });
  });

  it("away himself, his own orders do not call him either", () => {
    // (the block of his orders out of his hands is his own side: away, the home draws none of it)
    const sick: HeadTree = { ...tree, people: [{ ...tree.people![0], availability: "sick" }, tree.people![1]] };
    const desk = teamDesk(calmRows(), [fresh, gone], marat, reach, sick, NOW);
    expect(desk.figures.ownCalls).toBe(0);
    expect(teamVerdict(desk).kind).toBe("away");
  });
});

describe("his orders out of his hands in the verdict (D-269)", () => {
  // the director's order to him, passed down to Дана: in time, the work below in hand
  const order = { id: "order", status: "accepted" as const, deadline: at(20), department_id: null, assignee_id: "marat" };
  const sub = () => task({ id: "sub", status: "accepted", assignee_id: "dana", delegated_from: "order" });

  it("the department's only work is his order passed down: never «задач нет»", () => {
    const desk = teamDesk([sub()], [order], marat, reach, tree, NOW);
    expect(desk.figures).toMatchObject({ ownPassed: 1, ownHanded: 0, ownCalls: 0 });
    expect(desk.chain.passed.map((one) => [one.task.id, one.relay.step])).toEqual([["order", "working"]]);
    expect(teamVerdict(desk).headline).not.toMatch(/задач нет/);
  });

  it("from the tap of «Делегировать», before the server's subtask: the department is empty, the line says what is passed", () => {
    const desk = teamDesk([], [order], marat, reach, tree, NOW, { passing: { order: { name: "Дана Жумабаева" } } });
    expect(desk.passedDown("order")).toBe(true);
    expect(desk.chain.passed.map((one) => [one.task.id, one.relay.step, one.relay.doer])).toEqual([["order", "untaken", "Дана"]]);
    const verdict = teamVerdict(desk);
    expect(verdict).toMatchObject({ kind: "waiting", tone: "relay", headline: "1 делегирована", label: "У отдела нет открытых задач" });
    expect(verdict.parts).toEqual([{ text: "1 делегирована", tone: "relay", key: "passed" }]);
    // without the tap the same order is in his hands: the department is empty and the line says so
    expect(teamVerdict(teamDesk([], [order], marat, reach, tree, NOW)).headline).toBe("У отдела задач нет");
  });

  it("accepted by him and handed to the director: «на проверке у директора», not emptiness", () => {
    const handed = { ...order, status: "pending_review" as const };
    const desk = teamDesk([task({ id: "sub", status: "done", assignee_id: "dana", delegated_from: "order", closed_at: at(-0.1) })], [handed], marat, reach, tree, NOW);
    expect(desk.figures).toMatchObject({ ownPassed: 0, ownHanded: 1, ownHandedBy: "director" });
    expect(desk.chain.handed.map((one) => one.id)).toEqual(["order"]);
    const verdict = teamVerdict(desk);
    expect(verdict).toMatchObject({ kind: "waiting", tone: "muted", headline: "1 на проверке у директора" });
    // both at once — in the order their blocks stand
    const both = teamVerdict(teamDesk([], [handed, { ...order, id: "two" }], marat, reach, tree, NOW, { passing: { two: { name: "Дана Жумабаева" } } }));
    expect(both.parts.map((part) => part.text)).toEqual(["1 делегирована", "1 на проверке у директора"]);
  });

  it("passed down and late: his to move again — on top among his moves, not in the block", () => {
    const late = { ...order, deadline: at(-2) };
    const desk = teamDesk([sub()], [late], marat, reach, tree, NOW);
    expect(desk.figures).toMatchObject({ ownCalls: 1, ownLate: 1, ownPassed: 0 });
    expect(desk.chain.apart.has("order")).toBe(false);
    expect(teamVerdict(desk).parts[0]).toMatchObject({ key: "own", tone: "danger" });
  });

  it("passed down and late with its subtask late too: one work, one loud card — the subtask's, among his decisions", () => {
    const late = { ...order, deadline: at(-2) };
    const desk = teamDesk([task({ id: "sub", status: "accepted", assignee_id: "dana", delegated_from: "order", deadline: at(-2) })], [late], marat, reach, tree, NOW);
    expect(desk.queue.map((item) => [item.task.id, item.reason])).toEqual([["sub", "overdue"]]);
    expect(desk.figures).toMatchObject({ ownCalls: 0, ownPassed: 1, late: 1 });
    expect(desk.chain.passed.map((one) => [one.task.id, one.overdue])).toEqual([["order", true]]);
    expect(teamVerdict(desk).headline).toBe("1 просрочка");
    // handed in below: the decision is the move, the order waits in the block
    const handed = teamDesk([task({ id: "sub", status: "pending_review", assignee_id: "dana", delegated_from: "order", deadline: at(-2) })], [late], marat, reach, tree, NOW);
    expect(handed.figures).toMatchObject({ ownCalls: 0, ownPassed: 1 });
    expect(handed.chain.passed[0].relay.step).toBe("handed");
  });

  it("with the department's own work open, the line speaks of the department; the block holds his orders", () => {
    const desk = teamDesk([sub(), task({ status: "accepted", assignee_id: "madi" })], [order], marat, reach, tree, NOW);
    expect(teamVerdict(desk)).toMatchObject({ kind: "calm", headline: "Отдел в порядке" });
    expect(desk.chain.apart.has("order")).toBe(true);
  });
});

describe("moveGroups", () => {
  it("the late stand in a group of their own, in the order the verdict names them", () => {
    const desk = teamDesk(day(), [], marat, reach, tree, NOW);
    const groups = moveGroups(desk.queue);
    expect(groups.map((group) => group.key)).toEqual(["late", "decisions"]);
    expect(groups[0].items.map((item) => item.task.id)).toEqual(["late"]);
    expect(groups[1].items.map((item) => item.task.id)).toEqual(["review", "time", "question", "refused"]);
    // the order of the groups is the order of the verdict's words about them
    const verdict = teamVerdict(desk);
    const named = [...verdict.parts, ...verdict.rest].map((part) => part.key).filter((key) => key === "late" || key === "decisions");
    expect(groups.map((group) => group.key)).toEqual(named);
  });

  it("one word, one number: a group, its tile and the verdict count the same tasks", () => {
    const desk = teamDesk(day(), own, marat, reach, tree, NOW);
    const verdict = teamVerdict(desk);
    const said = (key: string) => Number.parseInt([...verdict.parts, ...verdict.rest].find((part) => part.key === key)?.text ?? "0", 10);
    const groups = new Map(moveGroups(desk.queue).map((group) => [group.key, group.items.length]));
    expect(groups.get("late")).toBe(desk.figures.late);
    expect(groups.get("late")).toBe(said("late"));
    expect(groups.get("decisions")).toBe(desk.figures.decisions);
    expect(groups.get("decisions")).toBe(said("decisions"));
    expect(said("own")).toBe(desk.figures.ownCalls);
    expect(said("own")).toBe(ownCalling(own, NOW).length);
  });

  it("a tile's number is the length of the list its tap opens", () => {
    const { figures, slices } = teamDesk(day(), own, marat, reach, tree, NOW);
    expect(slices.late.map((row) => row.id)).toEqual(["late"]);
    expect(slices.late).toHaveLength(figures.late);
    expect(slices.untaken.map((row) => row.id)).toEqual(["stale", "fresh"]);
    expect(slices.untaken).toHaveLength(figures.untaken);
    expect(slices.working.map((row) => row.id)).toEqual(["work"]);
    expect(slices.working).toHaveLength(figures.working);
    expect(slices.review.map((row) => row.id)).toEqual(["review"]);
    expect(slices.review).toHaveLength(figures.review);
  });

  it("a task passed down is counted at the stage of whoever does it — in the list too", () => {
    const rows = [
      task({ id: "parent", status: "accepted", assignee_id: "erlan" }),
      task({ id: "child", status: "sent", assignee_id: "dana", author_id: "erlan", department_id: "opt", delegated_from: "parent" }),
    ];
    const { figures, slices } = teamDesk(rows, [], marat, reach, tree, NOW);
    expect(slices.untaken.map((row) => row.id)).toEqual(["parent"]);
    expect(slices.untaken).toHaveLength(figures.untaken);
    expect(slices.working).toHaveLength(figures.working);
  });

  it("the first decision stands open by itself; with none — the first late task", () => {
    const desk = teamDesk(day(), [], marat, reach, tree, NOW);
    expect(openByItself(moveGroups(desk.queue))).toBe("review");
    const lateOnly = teamDesk([task({ id: "l1", status: "accepted", deadline: at(-3) }), task({ id: "l2", status: "accepted", deadline: at(-9) })], [], marat, reach, tree, NOW);
    expect(moveGroups(lateOnly.queue).map((group) => group.key)).toEqual(["late"]);
    expect(openByItself(moveGroups(lateOnly.queue))).toBe("l2");
    expect(openByItself([])).toBeNull();
  });
});
