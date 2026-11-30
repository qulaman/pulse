import { describe, expect, it } from "vitest";

import { canManageTeam, homeForRole, tabBarRole } from "./routes";

describe("canManageTeam (D-104)", () => {
  it("lets the director and the secretary run settings and the roster", () => {
    expect(canManageTeam("director")).toBe(true);
    expect(canManageTeam("secretary")).toBe(true);
  });

  it("keeps everyone else out", () => {
    for (const role of ["employee", "manager", "shopkeeper", "tv", undefined] as const) {
      expect(canManageTeam(role)).toBe(false);
    }
  });
});

describe("tabBarRole", () => {
  it("gives the secretary her own bar and the rest of the team the employee's", () => {
    expect(tabBarRole("director")).toBe("director");
    expect(tabBarRole("secretary")).toBe("secretary");
    expect(tabBarRole("manager")).toBe("employee");
    expect(tabBarRole("shopkeeper")).toBe("employee");
  });

  it("does not move the secretary's home: she still lands on her Лента", () => {
    expect(homeForRole("secretary")).toBe("/feed");
  });

  it("keeps a head of a department on the team's phone home and out of the roster's admin: his desk is his own (D-229)", () => {
    expect(homeForRole("manager")).toBe("/feed");
    expect(canManageTeam("manager")).toBe(false);
    expect(tabBarRole("manager")).toBe("employee");
  });

  it("lands the shop keeper on Лента too: a task can go to him (D-146)", () => {
    expect(homeForRole("shopkeeper")).toBe("/feed");
    expect(homeForRole("tv")).toBe("/tv");
  });
});
