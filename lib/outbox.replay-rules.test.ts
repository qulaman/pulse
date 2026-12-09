import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { postJson } from "./api/client";
import {
  bindOutboxOwner,
  bindOutboxTapper,
  enqueue,
  outboxHolds,
  outboxSilentSize,
  outboxSize,
  outboxTurnedDown,
  refusedMessagesOf,
  replayOutbox,
  subscribeOutbox,
  waitingCalls,
} from "./outbox";

function stubStorage() {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    },
    location: { origin: "http://x", assign: vi.fn() },
  });
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const row = (id: string, taskId: string, content: string) => ({ id, task_id: taskId, company_id: "c1", sender_id: "u-a", type: "text", content, file_path: null, meta: {} });

beforeEach(() => {
  stubStorage();
  bindOutboxOwner("u-a");
  bindOutboxTapper(() => "u-a");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a message of the outbox answered 5xx is a failure, not a refusal (D-266)", () => {
  it("it stays under its id, holds back only its task, and goes on a later pass — once", async () => {
    enqueue({ id: "m5", kind: "message", path: "task_messages", payload: row("m5", "t1", "оставил у Серика") });
    enqueue({ id: "after", path: "/api/tasks/t1/transition", payload: {} });
    enqueue({ id: "other", path: "/api/tasks/t2/transition", payload: {} });
    const fetch = vi.fn().mockResolvedValue(json(200, {}));
    vi.stubGlobal("fetch", fetch);

    const write = vi.fn().mockResolvedValueOnce({ error: { message: "upstream connect error" }, status: 503 });
    const first = await replayOutbox(write);
    expect(first.refused).toEqual([]);
    expect(refusedMessagesOf("t1")).toEqual([]);
    expect(outboxHolds("m5")).toBe(true);
    expect(outboxSilentSize()).toBe(1);
    // «Выполнено» after the message waits for it; another task's tap goes
    expect(outboxHolds("after")).toBe(true);
    expect(fetch.mock.calls.map((call) => call[0])).toEqual(["/api/tasks/t2/transition"]);

    write.mockResolvedValueOnce({ error: null, status: 201 });
    const second = await replayOutbox(write);
    expect(second.sent).toBe(2);
    expect(write.mock.calls.map(([kept]) => (kept as { id: string }).id)).toEqual(["m5", "m5"]);
    expect(outboxSize()).toBe(0);
  });

  it("only a 4xx refuses it: its words stay in the thread; a dead session keeps it for the next sign-in", async () => {
    enqueue({ id: "m403", kind: "message", path: "task_messages", payload: row("m403", "t3", "нет доступа") });
    const refused = await replayOutbox(vi.fn().mockResolvedValue({ error: { message: "new row violates row-level security policy" }, status: 403 }));
    expect(refused.refused).toHaveLength(1);
    expect(refusedMessagesOf("t3").map((kept) => kept.id)).toEqual(["m403"]);

    enqueue({ id: "m401", kind: "message", path: "task_messages", payload: row("m401", "t4", "сессия") });
    const gone = await replayOutbox(vi.fn().mockResolvedValue({ error: { message: "JWT expired" }, status: 401 }));
    expect(gone.refused).toEqual([]);
    expect(outboxHolds("m401")).toBe(true);
    expect(refusedMessagesOf("t4")).toEqual([]);
  });
});

describe("a call kept again under its key keeps its place in the queue (D-266)", () => {
  it("two moves of one task never swap: the earlier, failed again, still goes first", async () => {
    enqueue({ id: "first", path: "/api/tasks/t1/transition", payload: { to_status: "accepted" } });
    enqueue({ id: "second", path: "/api/tasks/t1/transition", payload: { to_status: "pending_review" } });
    // the earlier tap's retry fails again and is kept again
    enqueue({ id: "first", path: "/api/tasks/t1/transition", payload: { to_status: "accepted" }, failed: "server" });

    expect(waitingCalls().map((entry) => entry.id)).toEqual(["first", "second"]);
    expect(waitingCalls()[0].failed).toBe("server");
    const fetch = vi.fn().mockResolvedValue(json(200, {}));
    vi.stubGlobal("fetch", fetch);
    await replayOutbox();
    expect(fetch.mock.calls.map((call) => JSON.parse(String(call[1]?.body)).to_status)).toEqual(["accepted", "pending_review"]);
  });

  it("postJson keeping its call again while a later tap waits for it: the same order", async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetch);
    await postJson("/api/tasks/t9/transition", { client_request_id: "a", to_status: "accepted" }).catch(() => undefined);
    // the later tap waits for the earlier one of its task (`startCallInTurn`), kept behind it
    const later = postJson("/api/tasks/t9/transition", { client_request_id: "b", to_status: "pending_review" }).catch(() => undefined);
    await postJson("/api/tasks/t9/transition", { client_request_id: "a", to_status: "accepted" }).catch(() => undefined);
    expect(waitingCalls().map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(fetch).toHaveBeenCalledTimes(2);

    // the earlier one taken at last: the later goes after it, and nothing is left
    fetch.mockResolvedValue(json(200, {}));
    await postJson("/api/tasks/t9/transition", { client_request_id: "a", to_status: "accepted" });
    await later;
    expect(fetch.mock.calls.map((call) => JSON.parse(String(call[1]?.body)).client_request_id)).toEqual(["a", "a", "a", "b"]);
    expect(waitingCalls()).toEqual([]);
  });
});

describe("the queue's line hears a tap was not taken before it sees the queue empty (D-266)", () => {
  /** What every listener of the outbox saw: how much waits, and how many were turned down by then. */
  function watch() {
    const seen: [number, number][] = [];
    const off = subscribeOutbox(() => seen.push([outboxSize(), outboxTurnedDown()]));
    return { seen, off };
  }

  it("a replay refusal: the empty queue is seen with the refusal already counted; a 2xx counts nothing", async () => {
    enqueue({ id: "r1", path: "/api/tasks/t1/transition", payload: {} });
    const before = outboxTurnedDown();
    const { seen, off } = watch();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(409, { error: { code: "invalid_transition", message_ru: "Так нельзя" } })));
    await replayOutbox();
    off();
    const empty = seen.find(([size]) => size === 0);
    expect(empty?.[1]).toBe(before + 1);

    enqueue({ id: "r2", path: "/api/tasks/t2/transition", payload: {} });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(200, {})));
    await replayOutbox();
    expect(outboxTurnedDown()).toBe(before + 1);
  });

  it("a refused message of the replay and a refused call of postJson: the same", async () => {
    enqueue({ id: "r3", kind: "message", path: "task_messages", payload: row("r3", "t5", "текст") });
    const before = outboxTurnedDown();
    const { seen, off } = watch();
    await replayOutbox(vi.fn().mockResolvedValue({ error: { message: "permission denied" }, status: 403 }));
    expect(seen.find(([size]) => size === 0)?.[1]).toBe(before + 1);

    // a call kept earlier, refused on its next try
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(json(403, { error: { message_ru: "Нет доступа" } })));
    await postJson("/api/tasks/t6/transition", { client_request_id: "r4" }).catch(() => undefined);
    seen.length = 0;
    await postJson("/api/tasks/t6/transition", { client_request_id: "r4" }).catch(() => undefined);
    off();
    expect(seen.find(([size]) => size === 0)?.[1]).toBe(before + 2);
  });
});
