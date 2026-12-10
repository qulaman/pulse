import { describe, expect, it } from "vitest";

import { aboveLabel, aboveOf, aboveTone, checksWords, checkWords, DOER_BOARD_FILTER, relayCallsHolder, relayDetail, relayLine, relayOf, relayTone, returnedWords, staysWithDoer } from "./chain";

const erlan = { full_name: "Ерлан Сулейменов" };

describe("relayOf — an order passed down", () => {
  it("is a stage of its own while the holder has the order and somebody below does it", () => {
    expect(relayOf({ status: "accepted" }, { status: "sent", assignee: erlan })).toEqual({ step: "untaken", doer: "Ерлан" });
    expect(relayOf({ status: "accepted" }, { status: "accepted", assignee: erlan })?.step).toBe("working");
    expect(relayOf({ status: "accepted" }, { status: "rework", assignee: erlan })?.step).toBe("rework");
    expect(relayOf({ status: "accepted" }, { status: "pending_review", assignee: erlan })?.step).toBe("handed");
    expect(relayOf({ status: "accepted" }, { status: "declined", assignee: erlan })?.step).toBe("refused");
    // a return from above passed down again
    expect(relayOf({ status: "rework" }, { status: "accepted", assignee: erlan })?.step).toBe("working");
  });

  it("is nothing without a live subtask, or once the order has left its holder's hands", () => {
    expect(relayOf({ status: "accepted" }, null)).toBeNull();
    expect(relayOf({ status: "pending_review" }, { status: "accepted", assignee: erlan })).toBeNull();
    expect(relayOf({ status: "done" }, { status: "accepted", assignee: erlan })).toBeNull();
    expect(relayOf({ status: "accepted" }, { status: "done", assignee: erlan })).toBeNull();
    expect(relayOf({ status: "accepted" }, { status: "revoked", assignee: erlan })).toBeNull();
  });

  it("names nobody it does not know", () => {
    expect(relayOf({ status: "accepted" }, { status: "accepted" })?.doer).toBe("Сотрудник");
  });
});

describe("the words and the colour of a passed-down order", () => {
  const relay = (status: Parameters<typeof relayOf>[1] extends infer T ? (T extends { status: infer S } ? S : never) : never) =>
    relayOf({ status: "accepted" }, { status, assignee: erlan })!;

  it("says where the work stands, to the holder and to the reader above", () => {
    expect(relayLine(relay("accepted"), "above", "Марат Ахметов")).toBe("Делегирована · Ерлан · в работе");
    expect(relayDetail(relay("sent"), "holder")).toBe("Ерлан · ждёт принятия");
    expect(relayDetail(relay("pending_review"), "above", "Марат Ахметов")).toBe("Ерлан · сдано · проверяет Марат");
    expect(relayDetail(relay("pending_review"), "holder")).toBe("Ерлан · сдано · ждёт вашей проверки");
    expect(relayDetail(relay("declined"), "above")).toBe("Ерлан · отказ · решает руководитель");
    expect(relayDetail(relay("declined"), "holder")).toBe("Ерлан · отказ · решение за вами");
  });

  it("has its own colour; late is red for everybody; the holder's own move is amber or red", () => {
    expect(relayTone(relay("accepted"), "above", false)).toBe("relay");
    expect(relayTone(relay("accepted"), "holder", false)).toBe("relay");
    expect(relayTone(relay("accepted"), "above", true)).toBe("danger");
    expect(relayTone(relay("pending_review"), "holder", false)).toBe("warn");
    expect(relayTone(relay("declined"), "holder", false)).toBe("danger");
    // the reader above is not disturbed by what the holder has to solve (D-224)
    expect(relayTone(relay("pending_review"), "above", false)).toBe("relay");
    expect(relayTone(relay("declined"), "above", false)).toBe("relay");
  });

  it("calls the holder when the doer handed in or refused", () => {
    expect(relayCallsHolder(relay("pending_review"))).toBe(true);
    expect(relayCallsHolder(relay("declined"))).toBe(true);
    expect(relayCallsHolder(relay("accepted"))).toBe(false);
  });
});

describe("aboveOf — accepted work whose order above is open", () => {
  it("waits for the check above, by whoever checks", () => {
    expect(aboveOf({ status: "done", above_status: "pending_review", above_lane: "director" })).toEqual({ kind: "review", by: "director" });
    expect(aboveOf({ status: "done", above_status: "pending_review", above_lane: "head" })).toEqual({ kind: "review", by: "head" });
    // a lane not said is the director's
    expect(aboveOf({ status: "done", above_status: "pending_review", above_lane: null })).toEqual({ kind: "review", by: "director" });
  });

  it("is «returned» while the order above is back in its holder's hands", () => {
    expect(aboveOf({ status: "done", above_status: "rework" })).toEqual({ kind: "returned" });
    expect(aboveOf({ status: "done", above_status: "accepted" })).toEqual({ kind: "returned" });
  });

  it("is nothing for work not accepted yet, with nothing above, or with the chain settled", () => {
    expect(aboveOf({ status: "pending_review", above_status: "pending_review" })).toBeNull();
    expect(aboveOf({ status: "done" })).toBeNull();
    expect(aboveOf({ status: "done", above_status: null })).toBeNull();
    expect(aboveOf({ status: "done", above_status: "done" })).toBeNull();
    expect(aboveOf({ status: "done", above_status: "revoked" })).toBeNull();
    expect(aboveOf({ status: "done", above_status: "scheduled" })).toBeNull();
  });

  it("counts several in one line", () => {
    expect(checksWords(1, "head")).toBe("Ждёт проверки руководителя");
    expect(checksWords(2, "director")).toBe("2 ждут проверки директора");
    expect(checksWords(21, "director")).toBe("21 ждёт проверки директора");
    expect(checksWords(3, null)).toBe("3 ждут проверки");
    expect(returnedWords(1)).toBe("Возвращена на доработку");
    expect(returnedWords(2)).toBe("2 возвращены на доработку");
    expect(checksWords(1, "director", { counted: true })).toBe("1 ждёт проверки директора");
    expect(returnedWords(1, { counted: true })).toBe("1 возвращена на доработку");
  });

  it("says it in the owner's words and colours", () => {
    expect(checkWords("head")).toBe("Ждёт проверки руководителя");
    expect(aboveLabel({ kind: "review", by: "director" })).toBe("Ждёт проверки директора");
    expect(aboveLabel({ kind: "returned" })).toBe("Возвращена на доработку");
    expect(aboveTone({ kind: "review", by: "director" })).toBe("muted");
    expect(aboveTone({ kind: "returned" })).toBe("redo");
  });
});

describe("staysWithDoer — what a doer's screens hold", () => {
  it("holds the board and accepted work that waits above", () => {
    expect(staysWithDoer({ status: "accepted" })).toBe(true);
    expect(staysWithDoer({ status: "pending_review" })).toBe(true);
    expect(staysWithDoer({ status: "done", above_status: "pending_review", above_lane: "director" })).toBe(true);
    expect(staysWithDoer({ status: "done" })).toBe(false);
    expect(staysWithDoer({ status: "done", above_status: "done" })).toBe(false);
    // the holder refused the returned order, the director insisted: the work is not «Готово» in between
    expect(staysWithDoer({ status: "done", above_status: "declined", above_lane: "director" })).toBe(true);
    expect(staysWithDoer({ status: "done", above_status: "sent", above_lane: "director" })).toBe(true);
    expect(aboveOf({ status: "done", above_status: "declined", above_lane: "director" })).toEqual({ kind: "returned" });
    expect(staysWithDoer({ status: "revoked", above_status: "pending_review" })).toBe(false);
  });

  it("has the same rule as a filter of the read", () => {
    expect(DOER_BOARD_FILTER).toBe(
      "status.in.(sent,accepted,in_progress,rework,pending_review,declined),and(status.eq.done,above_status.in.(pending_review,rework,accepted,in_progress,declined,sent))",
    );
  });
});
