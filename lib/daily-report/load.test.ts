import { describe, expect, it } from "vitest";

import { AI_NOTICE, asDayLoad, DAY_LOAD_QUESTION, DAY_LOADS, dayLoadLabel } from "./load";

describe("the day's load (D-270)", () => {
  it("four words, light first — the order of the chips", () => {
    expect(DAY_LOADS.map((item) => item.value)).toEqual(["light", "normal", "hard", "rush"]);
    expect(DAY_LOADS.map((item) => item.label)).toEqual(["Мало дел", "Обычный", "Трудный", "Аврал"]);
    expect(DAY_LOAD_QUESTION).toBe("Каким был день");
  });

  it("a stored code is said by its word; nothing or an unknown code — null", () => {
    expect(dayLoadLabel("hard")).toBe("Трудный");
    expect(dayLoadLabel(null)).toBeNull();
    expect(dayLoadLabel(undefined)).toBeNull();
    expect(dayLoadLabel("chill")).toBeNull();
  });

  it("a value from outside is a load or null", () => {
    expect(asDayLoad("rush")).toBe("rush");
    expect(asDayLoad("")).toBeNull();
    expect(asDayLoad("Аврал")).toBeNull();
    expect(asDayLoad(3)).toBeNull();
    expect(asDayLoad(null)).toBeNull();
  });

  it("the form's notice is plain: no «одной строкой», no length", () => {
    expect(AI_NOTICE).toMatch(/ИИ/);
    expect(AI_NOTICE).not.toMatch(/одной строкой|коротк/);
  });
});
