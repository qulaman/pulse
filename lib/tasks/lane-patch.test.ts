import { describe, expect, it } from "vitest";

import { laneChange } from "./lane-patch";
import type { TaskWithPeople } from "./query-core";

const task = (id: string, patch: Partial<TaskWithPeople> = {}) =>
  ({
    id,
    status: "sent",
    assignee_id: "p1",
    author_id: "dir",
    passed_to: null,
    department_id: null,
    title: "Сделать",
    assignee: { full_name: "Стас" },
    author: { full_name: "Директор" },
    passed: null,
    ...patch,
  }) as TaskWithPeople;

/** The director's lane: his tasks outside the departments. */
const directorLane = (row: Partial<TaskWithPeople>) => row.department_id == null;

describe("«Задачи» of the director patched from the socket (D-255)", () => {
  it("a known row takes the changed columns in place; the names stay", () => {
    const list = [task("a"), task("b")];
    const change = laneChange(list, { ...task("b"), status: "accepted", assignee: undefined, author: undefined } as never, directorLane);
    expect(change.kind).toBe("patch");
    if (change.kind !== "patch") return;
    expect(change.rows[1]).toMatchObject({ id: "b", status: "accepted", assignee: { full_name: "Стас" }, author: { full_name: "Директор" } });
    expect(change.rows[0]).toBe(list[0]);
    expect(change.closed).toBe(false);
  });

  it("a row closing moves the count of closed ones", () => {
    const change = laneChange([task("a", { status: "pending_review" })], { id: "a", status: "done" }, directorLane);
    expect(change).toMatchObject({ kind: "patch", closed: true });
  });

  it("a new row, or a new name on a known one, is read again", () => {
    expect(laneChange([task("a")], { id: "n", status: "sent", department_id: null }, directorLane)).toEqual({ kind: "refetch", closed: false });
    expect(laneChange([task("a")], { id: "a", status: "sent", assignee_id: "p2" }, directorLane).kind).toBe("refetch");
    expect(laneChange([task("a")], { id: "a", status: "sent", passed_to: "p3" }, directorLane).kind).toBe("refetch");
  });

  it("a row of another lane is none of this list's business", () => {
    expect(laneChange([task("a")], { id: "n", status: "sent", department_id: "d1" }, directorLane)).toEqual({ kind: "none" });
  });

  it("a row that leaves the lane leaves the list", () => {
    const change = laneChange([task("a"), task("b")], { id: "b", status: "sent", department_id: "d1" }, directorLane);
    expect(change.kind).toBe("patch");
    if (change.kind === "patch") expect(change.rows.map((row) => row.id)).toEqual(["a"]);
  });

  it("the same row again changes nothing; no list yet — nothing to patch; a row too big for the socket — read again", () => {
    const list = [task("a")];
    expect(laneChange(list, { id: "a", status: "sent", title: "Сделать" }, directorLane)).toEqual({ kind: "none" });
    expect(laneChange(undefined, { id: "a", status: "sent" }, directorLane)).toEqual({ kind: "none" });
    expect(laneChange(list, {}, directorLane)).toEqual({ kind: "refetch", closed: true });
  });
});
