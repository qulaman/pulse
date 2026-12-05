import { describe, expect, it } from "vitest";

import { deletedId, holdsId, passesWhere, planChannel, topicOf } from "./plan";

const A = { userId: "u-a", companyId: "c-a" };
const B = { userId: "u-b", companyId: "c-b" };

describe("which socket a listener joins (D-255)", () => {
  it("a spec without a filter listens to its own company only", () => {
    const plan = planChannel({ table: "errands" }, A);
    expect(plan.filter).toBe("company_id=eq.c-a");
    expect(plan.event).toBe("*");
    expect(plan.deletes).toBeNull();
  });

  it("a narrower filter stays as it is", () => {
    const plan = planChannel({ table: "tasks", filter: "assignee_id=eq.u-a" }, A);
    expect(plan.filter).toBe("assignee_id=eq.u-a");
    expect(plan.deletes).toBeNull();
  });

  it("a DELETE channel stays unfiltered: Realtime gives a filtered one no deletes", () => {
    const plan = planChannel({ table: "tasks", event: "DELETE" }, A);
    expect(plan.filter).toBeUndefined();
    expect(plan.event).toBe("DELETE");
  });

  it("a table without company_id keeps an unfiltered socket", () => {
    expect(planChannel({ table: "announcement_acks" }, A).filter).toBeUndefined();
    expect(planChannel({ table: "event_participants" }, A).filter).toBeUndefined();
  });

  it("all changes of a table the app deletes from: the company's socket and the shared DELETE one", () => {
    const plan = planChannel({ table: "profiles" }, A);
    expect(plan.filter).toBe("company_id=eq.c-a");
    expect(plan.deletes).toBe(planChannel({ table: "profiles", event: "DELETE" }, A).topic);
    // only UPDATE: no deletes to hear
    expect(planChannel({ table: "profiles", event: "UPDATE" }, A).deletes).toBeNull();
  });

  it("two sessions never share a channel, one session shares it between its listeners", () => {
    expect(planChannel({ table: "tasks" }, A).topic).not.toBe(planChannel({ table: "tasks" }, B).topic);
    expect(planChannel({ table: "tasks", event: "DELETE" }, A).topic).not.toBe(planChannel({ table: "tasks", event: "DELETE" }, B).topic);
    expect(planChannel({ table: "tasks" }, { ...A, userId: "u-a2" }).topic).not.toBe(planChannel({ table: "tasks" }, A).topic);
    expect(planChannel({ table: "tasks" }, A).topic).toBe(planChannel({ table: "tasks", event: "*" }, A).topic);
    expect(topicOf(A, "tasks", undefined, "DELETE")).toBe("rtq:c-a:u-a:tasks:all:DELETE");
  });
});

describe("what reaches a listener with `where`", () => {
  const sent = { eventType: "INSERT", new: { event_kind: "task_sent", company_id: "c-a" } };
  const errand = { eventType: "INSERT", new: { event_kind: "errand_sent", company_id: "c-a" } };

  it("a row of the named value passes, another does not", () => {
    expect(passesWhere({ event_kind: "task_sent" }, sent)).toBe(true);
    expect(passesWhere({ event_kind: "task_sent" }, errand)).toBe(false);
  });

  it("one of several values", () => {
    expect(passesWhere({ event_kind: ["event_invite", "task_sent"] }, sent)).toBe(true);
    expect(passesWhere({ event_kind: ["event_invite", "event_moved"] }, sent)).toBe(false);
  });

  it("no `where` takes everything; a delete carries no columns and passes", () => {
    expect(passesWhere(undefined, errand)).toBe(true);
    expect(passesWhere({ role: "secretary" }, { eventType: "DELETE", old: { id: "p1" } })).toBe(true);
  });
});

describe("a delete: whose row it is (D-255)", () => {
  it("the id of a delete, and nothing for other changes", () => {
    expect(deletedId({ eventType: "DELETE", old: { id: "t1" } })).toBe("t1");
    expect(deletedId({ eventType: "UPDATE", old: { id: "t1" } })).toBeNull();
    expect(deletedId({ eventType: "DELETE", old: {} })).toBeNull();
  });

  it("a list, one row and an object of lists are searched one level deep", () => {
    expect(holdsId([{ id: "a" }, { id: "b" }], "b")).toBe(true);
    expect(holdsId([{ id: "a" }], "b")).toBe(false);
    expect(holdsId({ id: "b", title: "x" }, "b")).toBe(true);
    expect(holdsId({ id: "a", title: "x" }, "b")).toBe(false);
    expect(holdsId({ rows: [{ id: "a" }], returns: [{ id: "b" }] }, "b")).toBe(true);
    expect(holdsId({ rows: [{ id: "a" }], returns: [] }, "b")).toBe(false);
  });

  it("data with no rows to tell by — a count, a summary — is no answer", () => {
    expect(holdsId(3, "b")).toBeUndefined();
    expect(holdsId({ total: 3 }, "b")).toBeUndefined();
    expect(holdsId([], "b")).toBeUndefined();
    expect(holdsId(undefined, "b")).toBeUndefined();
  });
});
