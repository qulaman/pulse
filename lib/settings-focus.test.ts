import { describe, expect, it } from "vitest";

import { COMPANY_GROUPS, COMPANY_ITEMS, companyAnchor, parseCompanyFocus } from "./settings-focus";

describe("parseCompanyFocus", () => {
  it("accepts every group and every section", () => {
    for (const key of [...COMPANY_GROUPS, ...COMPANY_ITEMS]) expect(parseCompanyFocus(key)).toBe(key);
  });

  it("is no focus for a missing or unknown key", () => {
    expect(parseCompanyFocus(undefined)).toBeNull();
    expect(parseCompanyFocus("")).toBeNull();
    expect(parseCompanyFocus("team")).toBeNull();
  });

  it("takes the first of a repeated key", () => {
    expect(parseCompanyFocus(["points", "report"])).toBe("points");
  });

  it("names a group and a section apart from each other", () => {
    const ids = [...COMPANY_GROUPS, ...COMPANY_ITEMS].map(companyAnchor);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
