import { describe, expect, it } from "vitest";

import { settingsSourceOf } from "./settings-query";

describe("settingsSourceOf (live pass 2026-12-01)", () => {
  it("the director and the secretary read «Настройки»' own route, as before", () => {
    expect(settingsSourceOf("director")).toBe("api");
    expect(settingsSourceOf("secretary")).toBe("api");
  });

  it("anybody else reads the company's row: the route answers them 403", () => {
    for (const role of ["manager", "employee", "shopkeeper"]) expect(settingsSourceOf(role)).toBe("row");
  });

  it("the wall asks nothing: it may read neither, and «no row» must not become the defaults (D-255)", () => {
    expect(settingsSourceOf("tv")).toBeNull();
  });

  it("nothing is asked before it is known who reads", () => {
    expect(settingsSourceOf(undefined)).toBeNull();
    expect(settingsSourceOf(null)).toBeNull();
  });
});
