import { describe, expect, it } from "vitest";

import { CompanySettingsSchema } from "./settings";
import { CONFIDENCE_STEPS, RETENTION_CLOSED_STEPS, RETENTION_DEFAULTS, RETENTION_ORPHAN_STEPS, stepsWith } from "./settings-plain";

describe("the settings' choices, the phone's and the desk's", () => {
  it("keep the steps they had", () => {
    expect(CONFIDENCE_STEPS).toEqual([0.5, 0.6, 0.7, 0.8, 0.9, 1]);
    expect(RETENTION_CLOSED_STEPS).toEqual([30, 90, 180, 365]);
    expect(RETENTION_ORPHAN_STEPS).toEqual([7, 30, 90]);
  });

  it("a value set some other way is its own step, in order, never twice", () => {
    expect(stepsWith(RETENTION_ORPHAN_STEPS, 14)).toEqual([7, 14, 30, 90]);
    expect(stepsWith(RETENTION_ORPHAN_STEPS, 30)).toEqual([7, 30, 90]);
    expect(stepsWith(CONFIDENCE_STEPS, 0.75)).toEqual([0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1]);
  });

  it("the screens' default terms are the schema's", () => {
    expect(CompanySettingsSchema.parse({}).voice_retention).toEqual(RETENTION_DEFAULTS);
    expect(CompanySettingsSchema.parse({ voice_retention: "broken" }).voice_retention).toEqual(RETENTION_DEFAULTS);
  });
});
