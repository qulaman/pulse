import { dehydrate, hydrate, onlineManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isUsable, restoreSnapshot, shouldKeep, SNAPSHOT_MAX_AGE_MS, type Snapshot } from "./persist";

const query = (key: unknown[], status: "success" | "pending" | "error" = "success", meta?: Record<string, unknown>) =>
  ({ queryKey: key, state: { status }, meta }) as unknown as Parameters<typeof shouldKeep>[0];

describe("shouldKeep", () => {
  it("keeps settled data of the screens", () => {
    expect(shouldKeep(query(["tasks", "sent", "u1"]))).toBe(true);
    expect(shouldKeep(query(["people"]))).toBe(true);
  });
  it("does not keep what has not settled", () => {
    expect(shouldKeep(query(["tasks"], "pending"))).toBe(false);
    expect(shouldKeep(query(["tasks"], "error"))).toBe(false);
  });
  it("leaves out the heavy desk tools and a query that asks not to be kept", () => {
    expect(shouldKeep(query(["admin", "tasks", 0]))).toBe(false);
    expect(shouldKeep(query(["lab"]))).toBe(false);
    expect(shouldKeep(query(["lab", "parser"]))).toBe(false);
    expect(shouldKeep(query(["people"], "success", { keep: false }))).toBe(false);
  });
});

describe("isUsable", () => {
  const now = 1_800_000_000_000;
  const snapshot = (build: string, age: number): Snapshot => ({ build, savedAt: now - age, state: { queries: [], mutations: [] } });
  it("takes this build's fresh snapshot", () => {
    expect(isUsable(snapshot("b1", 60_000), "b1", now)).toBe(true);
  });
  it("refuses another build's data — its shape may differ", () => {
    expect(isUsable(snapshot("b0", 60_000), "b1", now)).toBe(false);
  });
  it("refuses a week-old snapshot and one from the future", () => {
    expect(isUsable(snapshot("b1", SNAPSHOT_MAX_AGE_MS + 1), "b1", now)).toBe(false);
    expect(isUsable(snapshot("b1", -1), "b1", now)).toBe(false);
  });
  it("refuses nothing kept", () => {
    expect(isUsable(undefined, "b1", now)).toBe(false);
  });
});


describe("restoreSnapshot — the kept copy comes back as a copy (D-127)", () => {
  const KEY = ["tasks", "mine", "u1"];
  // what the phone kept: a list touched a second ago, its rows an hour old
  const kept = (rows: string[], touchedAgoMs = 1_000) => {
    const before = new QueryClient();
    before.setQueryData(KEY, rows, { updatedAt: Date.now() - touchedAgoMs });
    const state = dehydrate(before);
    before.clear();
    return state;
  };
  let client: QueryClient;
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
    // as QueryClientProvider does: the client hears the network coming back
    client.mount();
  });
  afterEach(() => {
    client.unmount();
    client.clear();
    onlineManager.setOnline(true);
  });

  it("the cause: restored as is, a recent stamp passes for fresh and the screen asks the network nothing", async () => {
    hydrate(client, kept(["old"]));
    const queryFn = vi.fn(async () => ["old", "new"]);
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(queryFn).not.toHaveBeenCalled();
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    stop();
  });

  it("a screen opening after the restore reads the network at once, whatever the copy's stamp", async () => {
    const filled = restoreSnapshot(client, kept(["old"]));
    expect(filled).toHaveLength(1);
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    expect(client.getQueryState(KEY)?.isInvalidated).toBe(true);
    const queryFn = vi.fn(async () => ["old", "new"]);
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    await vi.waitFor(() => expect(client.getQueryData(KEY)).toEqual(["old", "new"]));
    expect(queryFn).toHaveBeenCalledTimes(1);
    stop();
  });

  it("a screen already open: the copy fills it while its read is on the way, and the read starts again over the copy", async () => {
    const answers: ((rows: string[]) => void)[] = [];
    const queryFn = vi.fn(() => new Promise<string[]>((resolve) => answers.push(resolve)));
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    expect(queryFn).toHaveBeenCalledTimes(1);
    restoreSnapshot(client, kept(["old"]));
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    // the read begun from the empty cache is let go; the one begun over the copy is the read
    expect(queryFn).toHaveBeenCalledTimes(2);
    answers[0]!(["stale answer"]);
    answers[1]!(["old", "new"]);
    await vi.waitFor(() => expect(client.getQueryData(KEY)).toEqual(["old", "new"]));
    stop();
  });

  it("the cause: the copy put under a read already under way, a tap's cancel with rollback empties the list", async () => {
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn: () => new Promise<string[]>(() => {}) });
    const stop = observer.subscribe(() => {});
    hydrate(client, kept(["old"]));
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    await client.cancelQueries({ queryKey: KEY });
    expect(client.getQueryState(KEY)).toMatchObject({ data: undefined, status: "pending", fetchStatus: "idle" });
    stop();
  });

  it("a tap's cancel with rollback keeps the copy on screen: the read under way began over it", async () => {
    const queryFn = vi.fn(() => new Promise<string[]>(() => {}));
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    restoreSnapshot(client, kept(["old"]));
    // an optimistic move: the reads in flight stop and go back to where they began
    await client.cancelQueries({ queryKey: KEY });
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    expect(client.getQueryState(KEY)?.status).toBe("success");
    // and still a copy: the next look reads the network
    expect(client.getQueryState(KEY)?.isInvalidated).toBe(true);
    stop();
  });

  it("a cold start without network: the copy, a tap's cancel with rollback — the list stays, the read waits for the network", async () => {
    onlineManager.setOnline(false);
    const queryFn = vi.fn(async () => ["old", "new"]);
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    // the first read waits for the network: nothing on screen yet
    expect(observer.getCurrentResult().fetchStatus).toBe("paused");
    restoreSnapshot(client, kept(["old"]));
    await client.cancelQueries({ queryKey: KEY });
    expect(client.getQueryData(KEY)).toEqual(["old"]);
    expect(observer.getCurrentResult().data).toEqual(["old"]);
    expect(queryFn).not.toHaveBeenCalled();
    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(client.getQueryData(KEY)).toEqual(["old", "new"]));
    stop();
  });

  it("a read frozen at a task's opening is never kept", () => {
    const query = { queryKey: ["tasks", "seen-at-open", "t", "u"], state: { status: "success" }, meta: undefined } as unknown as Parameters<typeof shouldKeep>[0];
    expect(shouldKeep({ ...query, gcTime: 0 })).toBe(false);
    expect(shouldKeep({ ...query, meta: { keep: false } })).toBe(false);
    expect(shouldKeep({ ...query, gcTime: 86_400_000 })).toBe(true);
  });

  it("never writes over data read meanwhile", () => {
    client.setQueryData(KEY, ["old", "new"]);
    const filled = restoreSnapshot(client, kept(["old"], 60_000));
    expect(filled).toHaveLength(0);
    expect(client.getQueryData(KEY)).toEqual(["old", "new"]);
    expect(client.getQueryState(KEY)?.isInvalidated).toBe(false);
  });

  it("without network the copy stays on screen and the read waits", async () => {
    onlineManager.setOnline(false);
    restoreSnapshot(client, kept(["old"]));
    const queryFn = vi.fn(async () => ["old", "new"]);
    const observer = new QueryObserver(client, { queryKey: KEY, queryFn });
    const stop = observer.subscribe(() => {});
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(queryFn).not.toHaveBeenCalled();
    expect(observer.getCurrentResult().data).toEqual(["old"]);
    expect(observer.getCurrentResult().fetchStatus).toBe("paused");
    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(client.getQueryData(KEY)).toEqual(["old", "new"]));
    stop();
  });
});
