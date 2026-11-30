import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FOLD_MS, isPeopleRead, touchesMe, want, type MeLike } from "./live";

const ME: MeLike = { userId: "u1", role: "employee", isActive: true, fullName: "Данияр Кенжебеков" };
const row = (patch: Record<string, unknown> = {}) => ({ id: "u1", role: "employee", is_active: true, full_name: "Данияр Кенжебеков", streak_count: 3, ...patch });

describe("touchesMe — which change of `profiles` reads the profile again (A-8)", () => {
  it("one's own row with a new role, «работает» or name", () => {
    expect(touchesMe({ eventType: "UPDATE", new: row({ role: "manager" }), old: { id: "u1" } }, ME)).toBe(true);
    expect(touchesMe({ eventType: "UPDATE", new: row({ is_active: false }), old: { id: "u1" } }, ME)).toBe(true);
    expect(touchesMe({ eventType: "UPDATE", new: row({ full_name: "Данияр К." }), old: { id: "u1" } }, ME)).toBe(true);
  });

  it("not a streak or a setting on one's own row, not anybody else's row", () => {
    expect(touchesMe({ eventType: "UPDATE", new: row({ streak_count: 4 }), old: { id: "u1" } }, ME)).toBe(false);
    expect(touchesMe({ eventType: "UPDATE", new: row({ id: "u2", role: "manager" }), old: { id: "u2" } }, ME)).toBe(false);
    expect(touchesMe({ eventType: "INSERT", new: row({ id: "u3" }), old: {} }, ME)).toBe(false);
  });

  it("a row it cannot read, or one's own row deleted, is read again to be sure", () => {
    expect(touchesMe({ eventType: "UPDATE", new: { id: "u1" }, old: { id: "u1" } }, ME)).toBe(true);
    expect(touchesMe({ eventType: "DELETE", new: {}, old: { id: "u1" } }, ME)).toBe(true);
  });

  it("nothing while nobody is signed in", () => {
    expect(touchesMe({ eventType: "UPDATE", new: row({ role: "manager" }), old: { id: "u1" } }, undefined)).toBe(false);
  });
});

describe("isPeopleRead", () => {
  it("the roster and a person's row, not the reads under a card", () => {
    expect(isPeopleRead(["people"])).toBe(true);
    expect(isPeopleRead(["people", "u1"])).toBe(true);
    expect(isPeopleRead(["people", "u1", "messages"])).toBe(false);
    expect(isPeopleRead(["people", "u1", "stats", "2026-11-30"])).toBe(false);
    expect(isPeopleRead(["roster"])).toBe(false);
    expect(isPeopleRead(["me"])).toBe(false);
  });
});

describe("want — a burst heard by every listener is one read per key", () => {
  let client: QueryClient;
  beforeEach(() => {
    vi.useFakeTimers();
    client = new QueryClient();
  });
  afterEach(() => {
    vi.useRealTimers();
    client.clear();
  });

  it("folds the listeners of one change and the changes of one burst", () => {
    const spy = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
    // three screens hear the same change, then a second change comes 100 ms later
    for (let i = 0; i < 3; i++) want(client, { people: true, again: false });
    vi.advanceTimersByTime(100);
    want(client, { people: true, again: false });
    expect(spy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(FOLD_MS);
    // the roster with the open cards, and the pickers' roster: two reads, not eight
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[1]?.[0]).toEqual({ queryKey: ["roster"], exact: true });
    expect(spy.mock.calls[0]?.[1]).toEqual({ cancelRefetch: true });
  });

  it("a resubscribe joins a read on its way; one's own profile only when asked", () => {
    const spy = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
    want(client, { people: true });
    vi.advanceTimersByTime(FOLD_MS);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[0]?.[1]).toEqual({ cancelRefetch: false });
    spy.mockClear();
    want(client, { me: true, again: false });
    vi.advanceTimersByTime(FOLD_MS);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toEqual([{ queryKey: ["me"], exact: true }, { cancelRefetch: true }]);
  });

  it("marks the roster's own keys only", () => {
    const keys = [["people"], ["people", "u1"], ["people", "u1", "messages"], ["roster"], ["me"], ["tasks", "mine", "u1"]];
    for (const key of keys) client.setQueryData(key, "old");
    want(client, { people: true, again: false });
    vi.advanceTimersByTime(FOLD_MS);
    const stale = keys.filter((key) => client.getQueryState(key)?.isInvalidated).map((key) => key.join("/"));
    expect(stale).toEqual(["people", "people/u1", "roster"]);
  });
});
