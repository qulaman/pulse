import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";

import { setChangedQueries, taskKeys } from "./query-core";
import { dropCached, optimistic, patchCached, releaseCached, restoreTasks, rollbackTask } from "./task-cache";

describe("a change that touches no row leaves a list's stamp alone (D-127)", () => {
  const client = new QueryClient();
  const HOUR_AGO = Date.now() - 3_600_000;
  const mine = taskKeys.mine("u1");
  const board = taskKeys.board();
  afterEach(() => client.clear());

  it("the cause: TanStack's setQueriesData stamps every list «read now», even when nothing in it changed", () => {
    client.setQueryData(mine, [{ id: "a" }], { updatedAt: HOUR_AGO });
    client.setQueriesData({ queryKey: taskKeys.root }, (old: unknown) => old);
    expect(client.getQueryState(mine)!.dataUpdatedAt).toBeGreaterThan(HOUR_AGO + 3_000_000);
  });

  it("setChangedQueries: the list the change touches is set, the others keep their stamp", () => {
    const mineRows = [{ id: "a", status: "accepted" }];
    client.setQueryData(mine, mineRows, { updatedAt: HOUR_AGO });
    client.setQueryData(board, [{ id: "b", status: "sent" }], { updatedAt: HOUR_AGO });
    setChangedQueries(client, { queryKey: taskKeys.root }, (old) => patchCached(old, "b", { status: "accepted" }));
    expect(client.getQueryState(mine)!.dataUpdatedAt).toBe(HOUR_AGO);
    expect(client.getQueryData(mine)).toBe(mineRows);
    expect(client.getQueryState(board)!.dataUpdatedAt).toBeGreaterThan(HOUR_AGO);
    expect(client.getQueryData<{ status: string }[]>(board)?.[0]?.status).toBe("accepted");
  });

  it("patchCached hands back the very list that does not hold the task", () => {
    const rows = [{ id: "a" }];
    expect(patchCached(rows, "zzz", { status: "done" })).toBe(rows);
    expect(patchCached(rows, "a", { status: "done" })).not.toBe(rows);
  });
});

describe("a move and its rollback write only where they change something (D-127)", () => {
  const client = new QueryClient();
  const HOUR_AGO = Date.now() - 3_600_000;
  const sent = taskKeys.sent("u-dir");
  const mine = taskKeys.mine("u1");
  afterEach(() => client.clear());

  it("«Удалить» → «Отменить»: the list without the task keeps its stamp and its «устарело»", async () => {
    const sentRows = [{ id: "a" }, { id: "b" }];
    const mineRows = [{ id: "c" }];
    client.setQueryData(sent, sentRows, { updatedAt: HOUR_AGO });
    client.setQueryData(mine, mineRows, { updatedAt: HOUR_AGO });
    await client.invalidateQueries({ queryKey: mine, refetchType: "none" });
    const snapshot = await optimistic(client, (old) => dropCached(old, "a"));
    expect(client.getQueryData(sent)).toEqual([{ id: "b" }]);
    // taken back: the row returns to its place
    rollbackTask(client, snapshot, "a");
    expect(client.getQueryData(sent)).toEqual(sentRows);
    // the list the move never touched: the very data, its old stamp, still stale
    expect(client.getQueryData(mine)).toBe(mineRows);
    expect(client.getQueryState(mine)).toMatchObject({ dataUpdatedAt: HOUR_AGO, isInvalidated: true });
    // a whole rollback writes nothing where nothing changed
    restoreTasks(client, snapshot);
    expect(client.getQueryState(mine)).toMatchObject({ dataUpdatedAt: HOUR_AGO, isInvalidated: true });
  });

  it("dropCached and releaseCached hand back the very cache that does not hold the task", () => {
    const rows = [{ id: "a", status: "scheduled" }];
    expect(dropCached(rows, "zzz")).toBe(rows);
    expect(dropCached(rows, "a")).toEqual([]);
    expect(releaseCached(rows, "zzz", "2026-12-01T10:00:00Z")).toBe(rows);
    expect(releaseCached([{ id: "a", status: "sent" }], "a", "2026-12-01T10:00:00Z")).toEqual([{ id: "a", status: "sent" }]);
    const board = { work: [{ id: "x", status: "accepted" }] };
    expect(releaseCached(board, "a", "2026-12-01T10:00:00Z")).toBe(board);
    expect((releaseCached(rows, "a", "2026-12-01T10:00:00Z") as { status: string }[])[0]?.status).toBe("sent");
  });
});
