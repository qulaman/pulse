import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import { holdsTask, taskKeys } from "./query-core";
import { optimistic, overlays, restoreOne, rollbackTask, withOverlays } from "./task-cache";

const row = (id: string, status: string) => ({ id, status });

describe("«Отменить» puts back one task only (D-139)", () => {
  it("restores the row in place and keeps what changed on the others meanwhile", () => {
    const before = [row("a", "pending_review"), row("b", "pending_review")];
    // a — taken back; b — accepted in its own window, still shown as done
    const now = [row("a", "done"), row("b", "done")];
    expect(restoreOne(before, now, "a")).toEqual([row("a", "pending_review"), row("b", "done")]);
  });

  it("brings a deleted row back to its old place", () => {
    const before = [row("a", "accepted"), row("b", "sent"), row("c", "sent")];
    const now = [row("a", "accepted"), row("c", "sent")];
    expect(restoreOne(before, now, "b")).toEqual(before);
  });

  it("restores the task's own object, leaves other caches alone", () => {
    expect(restoreOne(row("a", "pending_review"), row("a", "done"), "a")).toEqual(row("a", "pending_review"));
    const other = row("z", "sent");
    expect(restoreOne(row("z", "accepted"), other, "a")).toBe(other);
    // a list that never held the task stays as it is now
    const list = [row("x", "sent")];
    expect(restoreOne([row("y", "sent")], list, "a")).toBe(list);
  });
});

describe("a failed tap takes back its own task only (D-255)", () => {
  it("lanes kept as lists inside one object go back each on its own", () => {
    const before = { open: [row("a", "scheduled"), row("b", "sent")], held: [row("c", "scheduled")] };
    const now = { open: [row("a", "sent"), row("b", "accepted")], held: [row("c", "scheduled")] };
    const back = restoreOne(before, now, "a") as typeof now;
    expect(back.open).toEqual([row("a", "scheduled"), row("b", "accepted")]);
    expect(back.held).toBe(now.held);
    // an object of lists without the task stays the very object
    expect(restoreOne(before, now, "z")).toBe(now);
  });

  it("a neighbour's tap made meanwhile survives the rollback; the whole snapshot would have undone it", async () => {
    const client = new QueryClient();
    const key = taskKeys.mine("u1");
    client.setQueryData(key, [row("a", "accepted"), row("b", "accepted")]);
    const snapshot = await optimistic(client, (old) => (old as ReturnType<typeof row>[]).map((task) => (task.id === "a" ? { ...task, status: "pending_review" } : task)));
    // b — handed in by another tap while a's call was on its way
    client.setQueryData(key, (old: ReturnType<typeof row>[] | undefined) => old?.map((task) => (task.id === "b" ? { ...task, status: "pending_review" } : task)));
    rollbackTask(client, snapshot, "a");
    expect(client.getQueryData(key)).toEqual([row("a", "accepted"), row("b", "pending_review")]);
    client.clear();
  });
});

describe("a refused move does not put its tap-time row over a newer one (D-255)", () => {
  const stamped = (id: string, status: string, updated_at: string) => ({ id, status, updated_at });

  it("a row the server rewrote meanwhile (a revoke from the socket) stays; one still as the tap left it goes back", () => {
    const before = [stamped("a", "sent", "2026-12-04T09:00:00.000000+00:00")];
    // the accept at the tap: the same stamp, another status
    expect(restoreOne(before, [stamped("a", "accepted", "2026-12-04T09:00:00.000000+00:00")], "a")).toEqual(before);
    // the director revoked it while the accept was on its way
    const revoked = [stamped("a", "revoked", "2026-12-04T09:00:03.120000+00:00")];
    expect(restoreOne(before, revoked, "a")).toBe(revoked);
    // the task's own object, likewise
    const own = stamped("a", "revoked", "2026-12-04T09:00:03.120000+00:00");
    expect(restoreOne(before[0], own, "a")).toBe(own);
    // the same moment written another way is the same row
    expect(restoreOne(before, [stamped("a", "accepted", "2026-12-04T09:00:00Z")], "a")).toEqual(before);
  });

  it("the lists that hold the task are read anew on a refusal — not on «Отменить»", async () => {
    const client = new QueryClient();
    const mine = taskKeys.mine("u1");
    client.setQueryData(mine, [row("a", "sent")]);
    // a list without the task is not read
    client.setQueryData(taskKeys.sent("u1"), [row("z", "sent")]);
    const spy = vi.spyOn(client, "invalidateQueries");
    const snapshot = await optimistic(client, (old) => (Array.isArray(old) ? old.map((task: { id: string }) => (task.id === "a" ? { ...task, status: "accepted" } : task)) : old));
    rollbackTask(client, snapshot, "a", { reread: false });
    expect(spy).not.toHaveBeenCalled();
    rollbackTask(client, snapshot, "a");
    expect(spy.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([mine]);
    client.clear();
  });
});

describe("a delete moves a list only when the phone holds the task (D-255)", () => {
  it("held in a list, a board object or a person's figures — yes; anywhere else — no", () => {
    const client = new QueryClient();
    client.setQueryData(taskKeys.mine("u1"), [row("a", "sent")]);
    client.setQueryData(taskKeys.detail("d"), row("d", "sent"));
    client.setQueryData(["people", "u2", "tasks"], { open: [row("p", "sent")] });
    client.setQueryData(taskKeys.fresh("u1"), 3);
    expect(holdsTask(client, "a")).toBe(true);
    expect(holdsTask(client, "d")).toBe(true);
    expect(holdsTask(client, "p")).toBe(true);
    // a task of another company, or one this phone never read
    expect(holdsTask(client, "other")).toBe(false);
    client.clear();
  });

  it("a head's rows waiting for a decision are a home too, though no task list holds them (D-255)", () => {
    const client = new QueryClient();
    client.setQueryData(["head-decisions", "h1", "d1"], [row("asks", "pending_review")]);
    expect(holdsTask(client, "asks")).toBe(true);
    expect(holdsTask(client, "other")).toBe(false);
    client.clear();
  });
});

describe("a row patched from the socket keeps the open «Отменить» windows (D-255)", () => {
  it("the window's patch goes over the new list", () => {
    overlays.set("t", (old) => (Array.isArray(old) ? old.map((task: { id: string }) => (task.id === "a" ? { ...task, status: "done" } : task)) : old));
    try {
      expect(withOverlays([row("a", "pending_review"), row("b", "sent")])).toEqual([row("a", "done"), row("b", "sent")]);
    } finally {
      overlays.delete("t");
    }
    const list = [row("a", "pending_review")];
    expect(withOverlays(list)).toBe(list);
  });
});
