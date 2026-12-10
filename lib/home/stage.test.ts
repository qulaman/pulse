import { describe, expect, it } from "vitest";

import { checkOf, groupsOf, nearestDeadline, stageCalls, stageOf, stageTone, STAGE_LABEL, summaryOf, waitingHint, waitingLabel, waitingTone, type HomeStage } from "./stage";

const NOW = new Date("2026-12-07T06:00:00Z"); // 11:00 in Aqtobe
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000).toISOString();
type Status = Parameters<typeof stageOf>[0]["status"];
const task = (id: string, status: Status, deadline: string | null = null) => ({ id, status, deadline });

describe("stageOf — the six looks of an order on the home dashboard (D-264)", () => {
  it("a new order waits, a return is rework, handed in is on review", () => {
    expect(stageOf(task("a", "sent"), NOW)).toBe("waiting");
    expect(stageOf(task("b", "rework", at(-5)), NOW)).toBe("rework");
    expect(stageOf(task("c", "pending_review", at(-5)), NOW)).toBe("review");
  });
  it("work in hand goes working → soon → overdue by the deadline", () => {
    expect(stageOf(task("a", "accepted"), NOW)).toBe("working");
    expect(stageOf(task("a", "accepted", at(48)), NOW)).toBe("working");
    expect(stageOf(task("a", "accepted", at(24)), NOW)).toBe("working");
    // an order due today is green until its last three hours: «Принял» must not paint it amber
    expect(stageOf(task("a", "accepted", at(23.9)), NOW)).toBe("working");
    expect(stageOf(task("a", "accepted", at(3)), NOW)).toBe("working");
    expect(stageOf(task("a", "accepted", at(2.99)), NOW)).toBe("soon");
    expect(stageOf(task("a", "in_progress", at(0.01)), NOW)).toBe("soon");
    expect(stageOf(task("a", "accepted", at(-0.01)), NOW)).toBe("overdue");
  });
  it("a new order past its deadline still waits: the tap comes first", () => {
    expect(stageOf(task("a", "sent", at(-3)), NOW)).toBe("waiting");
  });
  it("closed, refused, recalled and held orders are not on the dashboard", () => {
    for (const status of ["done", "declined", "revoked", "scheduled"] as const) expect(stageOf(task("a", status, at(1)), NOW)).toBeNull();
  });
});

describe("stageTone — colours from the one map of states (D-194)", () => {
  it("a new order is blue, a return orange, work green, a close deadline amber, late red, handed in grey", () => {
    const tones: Record<HomeStage, string> = { waiting: "fresh", rework: "redo", working: "ok", soon: "warn", overdue: "danger", review: "muted" };
    for (const stage of Object.keys(tones) as HomeStage[]) expect(stageTone(stage)).toBe(tones[stage]);
  });
  it("six stages — six colours: no two stages read alike", () => {
    const stages = Object.keys(STAGE_LABEL) as HomeStage[];
    expect(stages).toHaveLength(6);
    expect(new Set(stages.map(stageTone)).size).toBe(6);
  });
  it("«Принял» always repaints the card: whatever the deadline, the stage after it has another colour", () => {
    for (const deadline of [null, at(72), at(8), at(2), at(-2)]) {
      const before = stageOf(task("a", "sent", deadline), NOW);
      const after = stageOf(task("a", "accepted", deadline), NOW);
      expect(before).toBe("waiting");
      expect(after).not.toBeNull();
      expect(stageTone(after!)).not.toBe(stageTone(before!));
    }
  });
  it("«Принял» on an order due later today turns it green, not amber", () => {
    expect(stageTone(stageOf(task("a", "accepted", at(4)), NOW)!)).toBe("ok");
    expect(stageTone(stageOf(task("a", "accepted", at(2)), NOW)!)).toBe("warn");
  });
  it("every tap of the holder repaints it: a return taken up again, work handed in", () => {
    for (const deadline of [null, at(72), at(8), at(2), at(-2)]) {
      const back = stageTone(stageOf(task("a", "rework", deadline), NOW)!);
      const going = stageTone(stageOf(task("a", "accepted", deadline), NOW)!);
      const handed = stageTone(stageOf(task("a", "pending_review", deadline), NOW)!);
      expect(new Set([back, going, handed]).size).toBe(3);
    }
  });
  it("the tile of what waits takes the colour of its loudest card", () => {
    expect(waitingTone({ mine: 3, overdue: 1, fresh: 1 })).toBe("danger");
    expect(waitingTone({ mine: 2, overdue: 0, fresh: 1 })).toBe("fresh");
    expect(waitingTone({ mine: 1, overdue: 0, fresh: 0 })).toBe("redo");
    expect(waitingTone({ mine: 0, overdue: 0, fresh: 0 })).toBe("warn");
  });
  it("never the brand colour", () => {
    for (const stage of Object.keys(STAGE_LABEL) as HomeStage[]) expect(stageTone(stage)).not.toBe("accent");
  });
  it("the loud stages are the ones that ask for a tap", () => {
    expect((Object.keys(STAGE_LABEL) as HomeStage[]).filter(stageCalls)).toEqual(["waiting", "overdue", "rework"]);
  });
});

describe("summaryOf — the numbers of the tiles", () => {
  const tasks = [
    task("new", "sent", at(4)),
    task("back", "rework", at(26)),
    task("late", "accepted", at(-2)),
    task("soon", "accepted", at(2)),
    task("today", "accepted", at(8)),
    task("calm", "accepted", at(72)),
    task("open", "in_progress"),
    task("in", "pending_review", at(3)),
    task("gone", "done", at(-30)),
    task("no", "declined"),
  ];
  it("counts what waits by the tab badge's rule, the work going in time and the handed in", () => {
    expect(summaryOf(tasks, NOW)).toEqual({ mine: 3, work: 4, review: 1, overdue: 1, soon: 1, fresh: 1 });
  });
  it("every order is in exactly one tile: a late one waits for the person and is not «в работе» too", () => {
    const summary = summaryOf(tasks, NOW);
    const onScreen = tasks.filter((row) => stageOf(row, NOW) !== null).length;
    expect(summary.mine + summary.work + summary.review).toBe(onScreen);
    // two orders, one of them late: 1 + 1, not 1 + 2
    expect(summaryOf([task("late", "accepted", at(-2)), task("calm", "accepted", at(72))], NOW)).toMatchObject({ mine: 1, work: 1, review: 0 });
  });
  it("a tile's number is the number of cards in its group", () => {
    const summary = summaryOf(tasks, NOW);
    const groups = groupsOf(tasks, NOW);
    expect([summary.mine, summary.work, summary.review]).toEqual([groups.mine.length, groups.work.length, groups.review.length]);
  });
  it("nothing in hand is all zeros", () => {
    expect(summaryOf([], NOW)).toEqual({ mine: 0, work: 0, review: 0, overdue: 0, soon: 0, fresh: 0 });
  });
});

describe("waitingLabel, waitingHint — the words of the «Ждут вас» tile", () => {
  const none = { mine: 0, work: 0, review: 0, overdue: 0, soon: 0, fresh: 0 };
  it("the label goes by the number over it", () => {
    expect([0, 1, 2, 5, 11, 21, 22].map(waitingLabel)).toEqual(["Ждут вас", "Ждёт вас", "Ждут вас", "Ждут вас", "Ждут вас", "Ждёт вас", "Ждут вас"]);
  });
  it("nothing waits: «ничего не ждёт», and only «нового нет» beside a close deadline", () => {
    expect(waitingHint(none)).toBe("ничего не ждёт");
    expect(waitingHint({ ...none, work: 2, soon: 1 })).toBe("нового нет");
  });
  it("late work is said first, with its number", () => {
    expect([1, 2, 5, 11, 21, 22].map((overdue) => waitingHint({ ...none, mine: overdue + 1, fresh: 1, overdue }))).toEqual([
      "1 просрочена",
      "2 просрочены",
      "5 просрочено",
      "11 просрочено",
      "21 просрочена",
      "22 просрочены",
    ]);
  });
  it("else what kind they are: new, returned, or both", () => {
    expect(waitingHint({ ...none, mine: 1, fresh: 1 })).toBe("новая");
    expect(waitingHint({ ...none, mine: 5, fresh: 5 })).toBe("новые");
    expect(waitingHint({ ...none, mine: 2 })).toBe("на доработке");
    expect(waitingHint({ ...none, mine: 3, fresh: 2 })).toBe("2 новые · 1 на доработке");
    expect(waitingHint({ ...none, mine: 7, fresh: 5 })).toBe("5 новых · 2 на доработке");
  });
});

describe("nearestDeadline — the deadline card's subject", () => {
  it("the earliest deadline of what is still to do; a late one leads", () => {
    expect(nearestDeadline([task("a", "accepted", at(30)), task("b", "sent", at(4)), task("c", "rework", at(9))], NOW)?.id).toBe("b");
    expect(nearestDeadline([task("a", "accepted", at(2)), task("late", "accepted", at(-1))], NOW)?.id).toBe("late");
  });
  it("handed-in and closed work has no clock running; no deadline — no card", () => {
    expect(nearestDeadline([task("in", "pending_review", at(1)), task("done", "done", at(1)), task("a", "accepted", at(5))], NOW)?.id).toBe("a");
    expect(nearestDeadline([task("a", "accepted"), task("b", "sent")], NOW)).toBeNull();
  });
});

describe("groupsOf — the cards in their three groups", () => {
  it("what waits for a tap first (late, new, returned — the order the tile names them), then work by deadline, then handed in", () => {
    const groups = groupsOf(
      [
        task("calm", "accepted", at(72)),
        task("in", "pending_review", at(3)),
        task("late", "accepted", at(-2)),
        task("open", "accepted"),
        task("back", "rework", at(26)),
        task("soon", "accepted", at(2)),
        task("new2", "sent"),
        task("new", "sent", at(4)),
        task("gone", "revoked"),
      ],
      NOW,
    );
    expect(groups.mine.map((t) => t.id)).toEqual(["late", "new", "new2", "back"]);
    expect(groups.work.map((t) => t.id)).toEqual(["soon", "calm", "open"]);
    expect(groups.review.map((t) => t.id)).toEqual(["in"]);
  });
  it("equal cards keep the order they came in", () => {
    const groups = groupsOf([task("a", "accepted"), task("b", "accepted"), task("c", "accepted")], NOW);
    expect(groups.work.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });
});

describe("checkOf — handed-in work as its doer reads it (D-269)", () => {
  const above = (above_status: Status | null, above_lane: string | null = "director") => ({ ...task("a", "done", at(-2)), above_status, above_lane });

  it("handed in: who runs the order checks it, in grey", () => {
    expect(checkOf({ ...task("a", "pending_review"), department_id: null, assignee_id: "u" })).toEqual({ label: "Ждёт проверки директора", note: null, tone: "muted", by: "director", returned: false });
    expect(checkOf({ ...task("a", "pending_review"), department_id: "sales", assignee_id: "u" })?.label).toBe("Ждёт проверки руководителя");
  });

  it("accepted by the head: the order above says who checks it, or that it went back", () => {
    expect(checkOf(above("pending_review"))).toEqual({ label: "Ждёт проверки директора", note: "Руководитель принял работу", tone: "muted", by: "director", returned: false });
    expect(checkOf(above("pending_review", "head"))?.by).toBe("head");
    expect(checkOf(above("rework"))).toEqual({ label: "Возвращена на доработку", note: "Что делать дальше, скажет руководитель", tone: "redo", by: null, returned: true });
  });

  it("stays «На проверке» on the dashboard until the chain closes; nothing else is a check", () => {
    expect(stageOf(above("pending_review"), NOW)).toBe("review");
    expect(stageOf(above("accepted"), NOW)).toBe("review");
    expect(stageOf(above(null), NOW)).toBeNull();
    expect(stageOf(above("done"), NOW)).toBeNull();
    expect(checkOf(above(null))).toBeNull();
    expect(checkOf(task("a", "accepted"))).toBeNull();
    // counted with the work handed in, never as something to do
    expect(summaryOf([above("pending_review"), task("b", "pending_review")], NOW)).toMatchObject({ review: 2, mine: 0, work: 0 });
    expect(nearestDeadline([{ ...above("pending_review"), deadline: at(1) }], NOW)).toBeNull();
  });
});
