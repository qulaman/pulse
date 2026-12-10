import { describe, expect, it } from "vitest";

import { lookOf, toneFor, urgencyOf, wordOf, type CrewTask } from "@/lib/idle/look";

const task = (patch: Partial<CrewTask>): CrewTask => ({
  id: "t",
  title: "Задача",
  status: "accepted",
  overdue: false,
  question: null,
  unread: false,
  reason: null,
  href: "/tasks/t",
  ...patch,
});

describe("team look", () => {
  it("keeps an idler below, grey and still", () => {
    expect(lookOf([])).toMatchObject({ busy: false, ring: "idle" });
  });

  it("spins while the work is done, waits before it is taken up, closes when handed in", () => {
    expect(lookOf([task({ status: "accepted" })]).ring).toBe("spinning");
    expect(lookOf([task({ status: "rework" })]).ring).toBe("spinning");
    expect(lookOf([task({ status: "sent" })]).ring).toBe("waiting");
    expect(lookOf([task({ status: "pending_review" })]).ring).toBe("closed");
    expect(lookOf([task({ status: "declined" })]).ring).toBe("broken");
  });

  it("closes in gold the moment the director accepts the last one, and flashes gold on one of several", () => {
    expect(lookOf([task({ status: "done" })])).toMatchObject({ busy: true, ring: "done", tone: "var(--gold)", accepted: true });
    expect(lookOf([task({ id: "a", status: "done" }), task({ id: "b" })])).toMatchObject({ busy: true, ring: "spinning", accepted: true });
    expect(lookOf([task({})]).accepted).toBe(false);
  });

  it("speaks the colours of «Задачи»: grey not taken yet, green at work, yellow handed in, orange returned, red late or refused", () => {
    expect(toneFor(task({ status: "sent" }))).toBe("var(--text-muted)");
    expect(toneFor(task({ status: "accepted" }))).toBe("var(--ok)");
    expect(toneFor(task({ status: "pending_review" }))).toBe("var(--warn)");
    expect(toneFor(task({ status: "rework" }))).toBe("var(--redo)");
    expect(toneFor(task({ status: "accepted", overdue: true }))).toBe("var(--danger)");
    expect(toneFor(task({ status: "declined" }))).toBe("var(--danger)");
    // handed in late is the director's to look at now, not a red mark on him
    expect(toneFor(task({ status: "pending_review", overdue: true }))).toBe("var(--warn)");
  });

  it("puts the task that needs the director first", () => {
    const order = [task({ id: "w" }), task({ id: "s", status: "sent" }), task({ id: "r", status: "pending_review" }), task({ id: "l", overdue: true }), task({ id: "d", status: "declined" })]
      .sort((a, b) => urgencyOf(a) - urgencyOf(b))
      .map((t) => t.id);
    expect(order).toEqual(["d", "l", "r", "s", "w"]);
  });

  it("shows the task that needs the director first, and counts the arcs by the tasks in work", () => {
    const look = lookOf([task({ id: "a" }), task({ id: "b", status: "rework" }), task({ id: "c", status: "pending_review" })]);
    expect(look.ring).toBe("closed");
    expect(look.lead?.id).toBe("c");
    expect(look.arcs).toBe(2);
    expect(lookOf([task({ id: "a" }), task({ id: "b" }), task({ id: "c" }), task({ id: "d" })]).arcs).toBe(3);
  });

  it("a request for time is a question to the director (D-128)", () => {
    expect(lookOf([task({ unread: true }), task({ request: "2026-09-27T05:00:00Z" })]).badge).toBe("question");
  });

  it("puts one badge on, the most pressing: a refusal, then a question, then an unread word", () => {
    expect(lookOf([task({ unread: true }), task({ question: "Какой адрес?" })]).badge).toBe("question");
    expect(lookOf([task({ unread: true }), task({ status: "declined" })]).badge).toBe("declined");
    expect(lookOf([task({ unread: true })]).badge).toBe("message");
    expect(lookOf([task({})]).badge).toBeNull();
  });

  it("names the stage the way the director says it", () => {
    expect(wordOf(task({ status: "sent" }))).toBe("выдана, ещё не принята");
    expect(wordOf(task({ overdue: true }))).toBe("просрочена · в работе");
    expect(wordOf(task({ status: "declined", reason: "занят срочным" }))).toBe("не может: занят срочным");
  });
});

describe("a department's task on the director's waiting screen (D-224)", () => {
  const theirs = (patch: Partial<CrewTask>) => task({ department: true, from: "от Марата", ...patch });

  it("keeps the person up with work: somebody busy with a department is not free", () => {
    expect(lookOf([theirs({})])).toMatchObject({ busy: true, ring: "spinning", tone: "var(--ok)", badge: null });
    expect(lookOf([theirs({ status: "sent" })])).toMatchObject({ busy: true, ring: "waiting", tone: "var(--text-muted)" });
  });

  it("never alarms: a refusal, a deadline gone, a question or work handed in are the head's", () => {
    expect(lookOf([theirs({ status: "declined", reason: "нет машины" })])).toMatchObject({ ring: "waiting", tone: "var(--text-muted)", badge: null });
    expect(lookOf([theirs({ overdue: true })]).tone).toBe("var(--ok)");
    expect(lookOf([theirs({ question: "Какой адрес?", unread: true })]).badge).toBeNull();
    expect(lookOf([theirs({ status: "pending_review" })])).toMatchObject({ ring: "closed", tone: "var(--ok)" });
  });

  it("the director's own task leads; a department's only adds to the arcs", () => {
    const look = lookOf([theirs({ id: "d", status: "declined" }), task({ id: "m", status: "sent" }), theirs({ id: "w" }), theirs({ id: "x", status: "rework" })]);
    expect(look).toMatchObject({ ring: "waiting", badge: null, lead: { id: "m" }, arcs: 2 });
  });

  it("a department's task accepted by its head flashes no gold", () => {
    expect(lookOf([theirs({ status: "done" })])).toMatchObject({ busy: false, accepted: false });
    expect(lookOf([theirs({ id: "a", status: "done" }), theirs({ id: "b" })]).accepted).toBe(false);
  });
});

describe("a task held for the morning (D-139)", () => {
  it("puts the person up with work, grey and dashed, still", () => {
    const look = lookOf([task({ status: "scheduled", sendAt: "2026-09-18T03:00:00Z" })]);
    expect(look).toMatchObject({ busy: true, ring: "held", tone: "var(--text-muted)", badge: null, accepted: false });
  });

  it("gives way to any open work, and comes last in the card", () => {
    const held = task({ id: "h", status: "scheduled" });
    const work = task({ id: "w", status: "accepted" });
    expect(lookOf([held, work])).toMatchObject({ ring: "spinning", lead: { id: "w" } });
    expect(urgencyOf(held)).toBeGreaterThan(urgencyOf(work));
  });

  it("says when it goes", () => {
    expect(wordOf(task({ status: "scheduled", sendAt: null }))).toBe("отправлю позже");
    expect(wordOf(task({ status: "scheduled", sendAt: "2026-09-18T03:00:00Z" }))).toMatch(/^уйдёт /);
  });
});

describe("an order passed down — «Делегирована» (D-269)", () => {
  const relayed = (patch: Partial<CrewTask> = {}) => task({ id: "p", relay: { step: "working", doer: "Ерлан", holder: "Марат Оспанов" }, ...patch });

  it("lights the circle in the stage's colour, with the ring of work in motion — red when late", () => {
    expect(lookOf([relayed()])).toMatchObject({ ring: "spinning", tone: "var(--relay)" });
    expect(lookOf([relayed({ relay: { step: "untaken", doer: "Ерлан" }, status: "sent" })])).toMatchObject({ ring: "spinning", tone: "var(--relay)" });
    expect(toneFor(relayed({ overdue: true }))).toBe("var(--danger)");
  });

  it("is quieter than late work, a refusal, a hand-in and a return; louder than plain work", () => {
    const order = [task({ id: "w" }), relayed(), task({ id: "b", status: "rework" }), task({ id: "r", status: "pending_review" }), task({ id: "l", overdue: true }), task({ id: "d", status: "declined" })]
      .sort((a, b) => urgencyOf(a) - urgencyOf(b))
      .map((t) => t.id);
    expect(order).toEqual(["d", "l", "r", "b", "p", "w"]);
    expect(lookOf([relayed(), task({ id: "w" })]).lead?.id).toBe("p");
    expect(lookOf([relayed(), task({ id: "b", status: "rework" })]).lead?.id).toBe("b");
  });

  it("says the stage and its step, the holder named", () => {
    expect(wordOf(relayed())).toBe("делегирована · Ерлан · в работе");
    expect(wordOf(relayed({ relay: { step: "handed", doer: "Ерлан", holder: "Марат Оспанов" } }))).toBe("делегирована · Ерлан · сдано · проверяет Марат");
    expect(wordOf(relayed({ overdue: true }))).toBe("просрочена · делегирована · Ерлан · в работе");
  });
});
