import { describe, expect, it } from "vitest";

import { REMIND_DESK, REMIND_PHONE, remindChoicesWith, remindLabel } from "./agenda";

describe("a meeting's reminder — one set of values, each screen in its own words", () => {
  it("the phone says «мин», the desk «минут»; an hour and a day by name on both", () => {
    expect(REMIND_PHONE.map((option) => option.label)).toEqual(["за 10 мин", "за 30 мин", "за час", "за день"]);
    expect(REMIND_DESK.map((option) => option.label)).toEqual(["за 10 минут", "за 30 минут", "за час", "за день"]);
    expect(REMIND_PHONE.map((option) => option.min)).toEqual(REMIND_DESK.map((option) => option.min));
  });

  it("an offset said by voice keeps its own choice, «за 120 мин», in its place", () => {
    expect(remindChoicesWith(REMIND_DESK, 120).map((option) => option.label)).toEqual(["за 10 минут", "за 30 минут", "за час", "за 120 мин", "за день"]);
    expect(remindChoicesWith(REMIND_PHONE, 30)).toBe(REMIND_PHONE);
    expect(remindLabel(5)).toBe("за 5 мин");
  });
});
