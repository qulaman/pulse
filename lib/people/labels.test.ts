import { describe, expect, it } from "vitest";

import { ROLE_LABEL, ROLE_ORDER, positionBeyondRole, roleLine } from "./labels";

describe("positionBeyondRole", () => {
  it("keeps a position that says more than the role", () => {
    expect(positionBeyondRole({ role: "employee", position: "Снабженец" })).toBe("Снабженец");
  });

  it("drops a position that repeats the role, whatever the case", () => {
    expect(positionBeyondRole({ role: "employee", position: "сотрудник" })).toBeNull();
    expect(positionBeyondRole({ role: "director", position: "ДИРЕКТОР" })).toBeNull();
  });

  it("drops an empty or missing position", () => {
    expect(positionBeyondRole({ role: "manager", position: "" })).toBeNull();
    expect(positionBeyondRole({ role: "manager", position: null })).toBeNull();
  });
});

describe("roleLine", () => {
  it("says the role, then the position when it adds something", () => {
    expect(roleLine({ role: "employee", position: "Снабженец" })).toBe("Сотрудник · Снабженец");
    expect(roleLine({ role: "secretary", position: "Секретарь" })).toBe("Секретарь");
    expect(roleLine({ role: "tv", position: null })).toBe("ТВ-экран");
  });
});

describe("role tables", () => {
  it("has a word and a place for every role, the wall last", () => {
    expect(Object.keys(ROLE_ORDER).sort()).toEqual(Object.keys(ROLE_LABEL).sort());
    expect(Math.max(...Object.values(ROLE_ORDER))).toBe(ROLE_ORDER.tv);
  });
});
