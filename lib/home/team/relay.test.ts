import { describe, expect, it } from "vitest";

import { checkedBy, doerOf, handedHint, handedLabel, handedTitle, handedWords, ownChain, passedWords, type ChainOrder, type Doer } from "./relay";

const NOW = new Date("2026-12-10T06:00:00Z");
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR).toISOString();

// the director's orders to the head: no department, his own hands
const order = (id: string, status: ChainOrder["status"], deadline: number | null, created = -30): ChainOrder => ({
  id,
  status,
  deadline: deadline === null ? null : at(deadline),
  created_at: at(created),
  department_id: null,
  assignee_id: "marat",
});
const doer = (status: Doer["status"], name = "Ерлан Бекмуханов"): Doer => ({ status, assignee: { full_name: name } });

describe("doerOf — who does the work of an order passed down", () => {
  it("the live subtask first; while «Делегировать» is on its way — the person picked, not taken yet", () => {
    const live = new Map([["a", doer("accepted")]]);
    const of = doerOf(live, { a: { name: "Дана Жумабаева" }, b: { name: "Дана Жумабаева" } });
    expect(of("a")).toEqual(doer("accepted"));
    expect(of("b")).toEqual({ status: "sent", assignee: { full_name: "Дана Жумабаева" } });
    expect(of("c")).toBeNull();
  });
});

describe("ownChain — his orders out of his hands", () => {
  const own = [
    order("far", "accepted", 50),
    order("near", "accepted", 6),
    order("none", "accepted", null),
    order("late", "accepted", -2),
    order("handed", "pending_review", 4),
    order("handed-early", "pending_review", 2),
    order("mine", "accepted", 20),
    order("new", "sent", 10),
  ];
  const live = new Map([
    ["far", doer("accepted")],
    ["near", doer("rework")],
    ["none", doer("declined")],
    ["late", doer("accepted")],
  ]);

  it("what waits for him below first (late, refused — by deadline), then the nearest deadline; handed in apart; in his hands — not here", () => {
    const chain = ownChain(own, NOW, new Set(), doerOf(live, { new: { name: "Дана Жумабаева" } }));
    expect(chain.passed.map((one) => one.task.id)).toEqual(["late", "none", "near", "new", "far"]);
    expect(chain.handed.map((task) => task.id)).toEqual(["handed-early", "handed"]);
    expect([...chain.apart].sort()).toEqual(["far", "handed", "handed-early", "late", "near", "new", "none"]);
    expect(chain.apart.has("mine")).toBe(false);
  });

  it("each with its step below and whether it runs late", () => {
    const chain = ownChain(own, NOW, new Set(), doerOf(live, { new: { name: "Дана Жумабаева" } }));
    const step = Object.fromEntries(chain.passed.map((one) => [one.task.id, [one.relay.step, one.overdue]]));
    expect(step).toEqual({ late: ["working", true], near: ["rework", false], new: ["untaken", false], far: ["working", false], none: ["refused", false] });
  });

  it("what calls him stands on top among his moves, not here", () => {
    const chain = ownChain(own, NOW, new Set(["late", "handed"]), doerOf(live));
    expect(chain.passed.map((one) => one.task.id)).toEqual(["none", "near", "far"]);
    expect(chain.handed.map((task) => task.id)).toEqual(["handed-early"]);
    expect(chain.apart.has("late")).toBe(false);
  });

  it("a closed order, or one whose subtask has closed, is not passed down", () => {
    const chain = ownChain([order("done", "done", -1), order("back", "accepted", 8)], NOW, new Set(), doerOf(new Map([["back", doer("done")]])));
    expect(chain.passed).toEqual([]);
    expect(chain.apart.size).toBe(0);
  });
});

describe("the words of the block and of the line", () => {
  it("who checks what he handed in", () => {
    expect(checkedBy([])).toBeNull();
    expect(checkedBy([order("a", "pending_review", 3)])).toBe("director");
    expect(handedLabel(order("a", "pending_review", 3))).toBe("На проверке у директора");
    expect(handedTitle("director")).toBe("Сдано директору");
    expect(handedTitle("head")).toBe("Сдано руководителю");
    expect(handedTitle("both")).toBe("Сдано на проверку");
    // the folded row's line: one — its title, several — where they wait
    expect(handedHint([{ ...order("a", "pending_review", 3), title: "Собрать заявки" }], "director")).toBe("Собрать заявки");
    const two = [order("a", "pending_review", 3), order("b", "pending_review", 5)].map((one) => ({ ...one, title: one.id }));
    expect(handedHint(two, "director")).toBe("на проверке у директора");
    expect(handedHint(two, "head")).toBe("на проверке у руководителя");
  });

  it("in the tone of the line's other pieces", () => {
    expect(passedWords(1)).toBe("1 делегирована");
    expect(passedWords(3)).toBe("3 делегированы");
    expect(passedWords(5)).toBe("5 делегировано");
    expect(handedWords(1, "director")).toBe("1 на проверке у директора");
    expect(handedWords(2, "head")).toBe("2 на проверке у руководителя");
    expect(handedWords(2, "both")).toBe("2 на проверке");
  });
});
