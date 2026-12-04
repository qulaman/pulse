import { describe, expect, it } from "vitest";

import { initialsOf } from "@/lib/people/names";

import { lookOf } from "./look";
import { addressOf, crewRowOf, groupByAssignee, SKIRT, sizeFor, tasksOf, teamField, type CrewSource } from "./people";

const NOW = new Date("2026-09-17T12:00:00Z").getTime();
const AREA = { hx: 160, hy: 320 };

describe("tasksOf", () => {
  const rows = [
    { id: "1", assignee_id: "a", status: "sent" as const, deadline: null, title: "раз" },
    { id: "2", assignee_id: "a", status: "accepted" as const, deadline: "2026-09-17T09:00:00Z", title: "два", unread: true },
    { id: "3", assignee_id: "a", status: "pending_review" as const, deadline: "2026-09-16T09:00:00Z", title: "три" },
    { id: "4", assignee_id: "b", status: "declined" as const, deadline: null, title: "четыре", decline_reason: "занят" },
    { id: "5", assignee_id: "b", status: "done" as const, deadline: null, title: "пять" },
    { id: "6", assignee_id: "c", status: "revoked" as const, deadline: null, title: "шесть" },
    { id: "7", assignee_id: null, status: "sent" as const, deadline: null, title: "семь" },
    { id: "8", assignee_id: "c", status: "accepted" as const, deadline: null, title: "восемь", question: "А когда?" },
  ];

  it("hands everybody his own tasks, loudest first, each a tap away from its screen", () => {
    const byPerson = tasksOf(rows, NOW);
    expect(byPerson.a!.map((t) => t.id)).toEqual(["2", "3", "1"]);
    expect(byPerson.a![0]).toMatchObject({ overdue: true, unread: true, href: "/tasks/2" });
    // handed in late is not overdue any more: it waits for the director
    expect(byPerson.a![1]!.overdue).toBe(false);
    expect(byPerson.b!.find((t) => t.id === "4")).toMatchObject({ status: "declined", reason: "занят" });
    expect(byPerson.c!.map((t) => t.id)).toEqual(["8"]);
    expect(byPerson.c![0]!.question).toBe("А когда?");
  });

  it("keeps a task just accepted for the moment of gold, and drops recalled and unassigned ones", () => {
    const byPerson = tasksOf(rows, NOW);
    expect(byPerson.b!.map((t) => t.status)).toEqual(["declined", "done"]);
    expect(Object.values(byPerson).flat().some((t) => t.id === "6" || t.id === "7")).toBe(false);
    // the done one alone would still read as work: the screen keeps it only for that moment
    expect(lookOf(byPerson.b!.filter((t) => t.status === "done")).ring).toBe("done");
  });

  it("puts a department's tasks under the director's, with who gave them (D-224)", () => {
    const byPerson = tasksOf(
      [
        { id: "d", assignee_id: "a", status: "declined" as const, deadline: null, title: "отдела", department: true, from: "от Марата" },
        { id: "m", assignee_id: "a", status: "accepted" as const, deadline: null, title: "директора" },
      ],
      NOW,
    );
    expect(byPerson.a!.map((t) => t.id)).toEqual(["m", "d"]);
    expect(byPerson.a![1]).toMatchObject({ department: true, from: "от Марата" });
    expect(byPerson.a![0]).not.toHaveProperty("department");
  });
});

describe("names", () => {
  it("reads initials and the name the director calls him by", () => {
    expect(initialsOf("Марат Оспанов")).toBe("МО");
    expect(initialsOf("  ")).toBe("•");
    expect(addressOf({ id: "x", fullName: "Ерлан Бек", alias: null })).toBe("Ерлан, ");
    expect(addressOf({ id: "x", fullName: "Ерлан Бек", alias: "Ерлану" })).toBe("Ерлану, ");
  });
});

describe("teamField", () => {
  const team = (count: number, busyEvery = 2) =>
    Array.from({ length: count }, (_, i) => ({ id: `p${String(i).padStart(2, "0")}`, fullName: `Имя${String(i).padStart(2, "0")} Фамилия`, busy: i % busyEvery === 0 }));

  it("people with work stand above the face, the rest below it, clear of the words under the head", () => {
    const layout = teamField({ people: team(20), ...AREA });
    for (const person of team(20)) {
      const seat = layout.seats.get(person.id)!;
      if (person.busy) expect(seat.y + layout.size / 2).toBeLessThan(-100);
      // while the microphone is open the stage and the timer hang right under the head (2026-09-18)
      else expect(seat.y - layout.size / 2).toBeGreaterThanOrEqual(SKIRT);
    }
  });

  it("starts the floor further down when a screen keeps more under the face", () => {
    const skirt = SKIRT + 34;
    const layout = teamField({ people: team(20), ...AREA, skirt });
    for (const person of team(20).filter((p) => !p.busy)) {
      const seat = layout.seats.get(person.id);
      if (seat) expect(seat.y - layout.size / 2).toBeGreaterThanOrEqual(skirt);
    }
    // the sky above the face does not move
    const plain = teamField({ people: team(20), ...AREA });
    for (const person of team(20).filter((p) => p.busy)) expect(layout.seats.get(person.id)).toEqual(plain.seats.get(person.id));
  });

  it("puts everyone in the same place, wherever he stands in the roster", () => {
    const straight = teamField({ people: team(20), ...AREA });
    const shuffled = teamField({ people: [...team(20)].reverse(), ...AREA });
    expect([...shuffled.seats.entries()].sort()).toEqual([...straight.seats.entries()].sort());
  });

  it("gives everybody one size, smaller for a bigger team", () => {
    expect(teamField({ people: team(8), ...AREA }).size).toBe(44);
    expect(sizeFor(20)).toBe(40);
    expect(teamField({ people: team(52), ...AREA }).size).toBe(32);
  });

  it("never puts two rings on top of each other, and stands in rows", () => {
    const layout = teamField({ people: team(40), hx: 183, hy: 350 });
    const seats = [...layout.seats.values()];
    for (let i = 0; i < seats.length; i += 1) {
      for (let j = i + 1; j < seats.length; j += 1) {
        expect(Math.hypot(seats[i]!.x - seats[j]!.x, seats[i]!.y - seats[j]!.y)).toBeGreaterThan(layout.size + 8);
      }
    }
    const rows = new Set(seats.map((s) => Math.round(s.y / 10)));
    expect(rows.size).toBeLessThan(seats.length / 3);
  });

  it("fits a company of fifty on a phone, and on a short screen counts whoever does not fit", () => {
    const phone = teamField({ people: team(52), hx: 183, hy: 360 });
    expect(phone.overflow).toEqual({ top: 0, bottom: 0 });
    const short = teamField({ people: team(52), hx: 150, hy: 250 });
    expect(short.seats.size + short.overflow.top + short.overflow.bottom).toBe(52);
    expect(short.overflow.top + short.overflow.bottom).toBeGreaterThan(0);
  });

  it("may stand further out than the dream may fly: the rows stand still", () => {
    const tight = teamField({ people: team(40), hx: 150, hy: 250 });
    const roomy = teamField({ people: team(40), hx: 150, hy: 250, wide: 180, reach: 290 });
    expect(roomy.seats.size).toBeGreaterThan(tight.seats.size);
    for (const seat of roomy.seats.values()) expect(Math.abs(seat.y) + roomy.size / 2).toBeLessThanOrEqual(290);
  });
});

describe("tasksOf — held for the morning (D-139)", () => {
  it("keeps a held task with its sending time; a revoked one stays out", () => {
    const byPerson = tasksOf(
      [
        { id: "n", assignee_id: "a", status: "scheduled" as const, deadline: null, title: "утром", scheduled_send_at: "2026-09-18T03:00:00Z" },
        { id: "r", assignee_id: "a", status: "revoked" as const, deadline: null, title: "отозвана" },
      ],
      NOW,
    );
    expect(byPerson.a).toEqual([expect.objectContaining({ id: "n", status: "scheduled", sendAt: "2026-09-18T03:00:00Z" })]);
  });
});

describe("crewRowOf — a task of the board as the circles read it", () => {
  const task: CrewSource = {
    id: "t",
    assignee_id: "a",
    status: "accepted",
    deadline: "2026-09-18T12:00:00Z",
    title: "КП",
    question: "Какой срок?",
    time_request: { id: "r", proposed: "2026-09-19T12:00:00Z", words: null, at: "2026-09-17T10:00:00Z", senderId: "a" },
    decline_reason: null,
    scheduled_send_at: null,
    last_message: { id: "m", content: "готово?", type: "text", sender_id: "a", seq: 5, created_at: "2026-09-17T10:00:00Z" },
    seen_seq: 3,
  };
  const head = { id: "t", assignee_id: "a", status: "accepted", deadline: "2026-09-18T12:00:00Z", title: "КП" };

  it("the phone's own task: the question, the deadline asked and the unread word, no department", () => {
    expect(crewRowOf(task, "me")).toEqual({ ...head, question: "Какой срок?", request: "2026-09-19T12:00:00Z", decline_reason: null, unread: true, scheduled_send_at: null });
  });

  it("the desk: every row says whether it is a department's and who gave it", () => {
    expect(crewRowOf(task, "me", { department: true, from: "Марат Б." })).toEqual({
      ...head,
      question: "Какой срок?",
      request: "2026-09-19T12:00:00Z",
      decline_reason: null,
      unread: true,
      scheduled_send_at: null,
      department: true,
      from: "Марат Б.",
    });
    expect(crewRowOf(task, "me", { department: false, from: null })).toMatchObject({ department: false, from: null, unread: true });
  });

  it("the phone's department task: its stage and refusal only — its talk is its head's", () => {
    expect(crewRowOf(task, "me", { department: true, from: "Марат", bare: true })).toEqual({ ...head, decline_reason: null, scheduled_send_at: null, department: true, from: "Марат" });
  });

  it("a deadline asked by me and a word I wrote are not news to me", () => {
    const mine = { ...task, time_request: { ...task.time_request!, senderId: "me" }, last_message: { ...task.last_message!, sender_id: "me" } };
    expect(crewRowOf(mine, "me")).toMatchObject({ request: null, unread: false });
  });
});

describe("groupByAssignee", () => {
  it("keeps each person's tasks in the order they came", () => {
    const map = groupByAssignee([
      { id: "1", assignee_id: "a" },
      { id: "2", assignee_id: "b" },
      { id: "3", assignee_id: "a" },
    ]);
    expect([...map.keys()]).toEqual(["a", "b"]);
    expect(map.get("a")?.map((task) => task.id)).toEqual(["1", "3"]);
  });
});
