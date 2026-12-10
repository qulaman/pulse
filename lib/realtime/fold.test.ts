import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFold, FOLD_MAX_MS, FOLD_MS, rowIdOf } from "./fold";

type Change = { eventType: string; new?: { id?: string; status?: string; above_status?: string | null; delegated_from?: string }; old?: { id?: string } };

const update = (id: string, status: string, more: Record<string, unknown> = {}): Change => ({ eventType: "UPDATE", new: { id, status, ...more }, old: {} });

describe("the fold of a row's writes (М-3, D-269)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("hands on one change for two writes of one transaction — the last state of the row", () => {
    const got: Change[] = [];
    const fold = createFold<Change>((payload) => got.push(payload));
    // «Выполнено» after a return: rework → accepted → pending_review, two UPDATEs 56 ms apart
    fold.push(update("t1", "accepted"));
    vi.advanceTimersByTime(56);
    fold.push(update("t1", "pending_review"));
    expect(got).toEqual([]);
    vi.advanceTimersByTime(FOLD_MS);
    expect(got.map((payload) => payload.new?.status)).toEqual(["pending_review"]);
  });

  it("folds the chain's stamp into the status it came with", () => {
    const got: Change[] = [];
    const fold = createFold<Change>((payload) => got.push(payload));
    fold.push(update("t1", "accepted"));
    fold.push(update("t1", "pending_review", { above_status: null }));
    vi.advanceTimersByTime(FOLD_MS);
    expect(got).toHaveLength(1);
    expect(got[0]!.new).toEqual({ id: "t1", status: "pending_review", above_status: null });
  });

  it("a single write goes on after the short wait, and two rows are never held behind each other", () => {
    const got: string[] = [];
    const fold = createFold<Change>((payload) => got.push(`${payload.new?.id}:${payload.new?.status}`));
    fold.push(update("a", "accepted"));
    vi.advanceTimersByTime(40);
    fold.push(update("b", "sent"));
    vi.advanceTimersByTime(FOLD_MS - 40);
    expect(got).toEqual(["a:accepted"]);
    vi.advanceTimersByTime(40);
    expect(got).toEqual(["a:accepted", "b:sent"]);
  });

  it("a row written on and on is still handed on by the cap", () => {
    const got: Change[] = [];
    const fold = createFold<Change>((payload) => got.push(payload));
    for (let at = 0; at < FOLD_MAX_MS + 200; at += 50) {
      fold.push(update("t1", `s${at}`));
      vi.advanceTimersByTime(50);
    }
    expect(got.length).toBeGreaterThanOrEqual(1);
    expect(got[0]!.new?.status).toBe(`s${Math.floor(FOLD_MAX_MS / 50) * 50 - 50}`);
  });

  it("an insert or a delete is not held, and what is held of its row goes first", () => {
    const got: string[] = [];
    const fold = createFold<Change>((payload) => got.push(`${payload.eventType}:${rowIdOf(payload)}`));
    fold.push(update("t1", "accepted"));
    fold.push({ eventType: "DELETE", old: { id: "t1" } });
    expect(got).toEqual(["UPDATE:t1", "DELETE:t1"]);
    fold.push({ eventType: "INSERT", new: { id: "t2", status: "sent" } });
    expect(got).toEqual(["UPDATE:t1", "DELETE:t1", "INSERT:t2"]);
    vi.advanceTimersByTime(FOLD_MS * 2);
    expect(got).toHaveLength(3);
  });

  it("an order and its subtask written by one transaction go on together, in one batch (D-223)", () => {
    const got: string[] = [];
    const batches: number[] = [];
    let inBatch = false;
    const fold = createFold<Change>((payload) => got.push(`${payload.eventType}:${rowIdOf(payload)}${inBatch ? "" : "!"}`), {
      batch: (run) => {
        inBatch = true;
        run();
        inBatch = false;
        batches.push(got.length);
      },
    });
    // `delegate_task`: the subtask is inserted, then the order is taken in work
    fold.push({ eventType: "INSERT", new: { id: "sub", status: "sent", delegated_from: "order" } });
    vi.advanceTimersByTime(30);
    fold.push(update("order", "accepted"));
    vi.advanceTimersByTime(FOLD_MS - 1);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(got).toEqual(["INSERT:sub", "UPDATE:order"]);
    expect(batches).toEqual([2]);
  });

  it("the order's UPDATE first and its subtask after join the same way; the subtask's later write stays after its insert", () => {
    const got: string[] = [];
    const fold = createFold<Change>((payload) => got.push(`${payload.eventType}:${rowIdOf(payload)}:${payload.new?.status ?? ""}`));
    fold.push(update("order", "accepted"));
    fold.push({ eventType: "INSERT", new: { id: "sub", status: "sent", delegated_from: "order" } });
    fold.push(update("sub", "accepted", { delegated_from: "order" }));
    fold.push(update("order", "accepted", { above_status: null }));
    vi.advanceTimersByTime(FOLD_MS);
    expect(got).toEqual(["INSERT:sub:sent", "UPDATE:sub:accepted", "UPDATE:order:accepted"]);
  });

  it("the subtask's UPDATE first and the order's after are one batch: the head accepts, the order goes up (D-234)", () => {
    const got: string[] = [];
    const batches: number[] = [];
    const fold = createFold<Change>((payload) => got.push(`${payload.eventType}:${rowIdOf(payload)}:${payload.new?.status ?? ""}`), {
      batch: (run) => {
        run();
        batches.push(got.length);
      },
    });
    // `transition_task`: the subtask is closed, then its order is handed up — two rows, one transaction
    fold.push(update("sub", "done", { delegated_from: "order" }));
    vi.advanceTimersByTime(6);
    fold.push(update("order", "pending_review"));
    vi.advanceTimersByTime(FOLD_MS);
    expect(got).toEqual(["UPDATE:sub:done", "UPDATE:order:pending_review"]);
    expect(batches).toEqual([2]);
  });

  it("a subtask's insert alone goes on after the short wait; a task of nobody's order is not held", () => {
    const got: string[] = [];
    const fold = createFold<Change>((payload) => got.push(`${payload.eventType}:${rowIdOf(payload)}`));
    fold.push({ eventType: "INSERT", new: { id: "sub", status: "sent", delegated_from: "order" } });
    fold.push({ eventType: "INSERT", new: { id: "plain", status: "sent" } });
    expect(got).toEqual(["INSERT:plain"]);
    // another order's write is not the subtask's: it waits on its own
    fold.push(update("other", "accepted"));
    vi.advanceTimersByTime(FOLD_MS);
    expect(got).toEqual(["INSERT:plain", "INSERT:sub", "UPDATE:other"]);
  });

  it("a change with no row id is handed on at once; a cleared fold hands on nothing", () => {
    const got: Change[] = [];
    const fold = createFold<Change>((payload) => got.push(payload));
    fold.push({ eventType: "UPDATE", new: {} });
    expect(got).toHaveLength(1);
    fold.push(update("t1", "accepted"));
    fold.clear();
    vi.advanceTimersByTime(FOLD_MS * 2);
    expect(got).toHaveLength(1);
  });
});
