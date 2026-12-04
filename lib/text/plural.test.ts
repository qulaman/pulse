import { describe, expect, it } from "vitest";

import { counted, ENTITIES_FORMS, MINUTES_FORMS, PEOPLE_FORMS, pluralRu, POINTS_FORMS } from "./plural";

describe("pluralRu", () => {
  it.each([
    [1, "сущность"],
    [2, "сущности"],
    [5, "сущностей"],
    [11, "сущностей"],
    [21, "сущность"],
    [22, "сущности"],
    [25, "сущностей"],
    [111, "сущностей"],
    [0, "сущностей"],
  ])("%i → %s", (n, word) => {
    expect(pluralRu(n, ENTITIES_FORMS)).toBe(word);
  });

  it("keeps 12–14 and 112–114 in the many form", () => {
    for (const n of [12, 13, 14, 112, 113, 114]) expect(pluralRu(n, POINTS_FORMS)).toBe("очков");
  });

  it("declines a negative count as its absolute value", () => {
    expect(pluralRu(-1, POINTS_FORMS)).toBe("очко");
    expect(pluralRu(-3, POINTS_FORMS)).toBe("очка");
    expect(pluralRu(-11, POINTS_FORMS)).toBe("очков");
    expect(pluralRu(-21, POINTS_FORMS)).toBe("очко");
  });

  it("gives every non-negative count the form the rule always gave", () => {
    const before = (count: number, forms: readonly [string, string, string]) => {
      const mod10 = count % 10;
      const mod100 = count % 100;
      if (mod10 === 1 && mod100 !== 11) return forms[0];
      if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
      return forms[2];
    };
    for (let n = 0; n <= 1000; n += 1) expect(pluralRu(n, PEOPLE_FORMS)).toBe(before(n, PEOPLE_FORMS));
  });
});

describe("counted", () => {
  it.each([
    [1, "1 минуту"],
    [2, "2 минуты"],
    [5, "5 минут"],
    [11, "11 минут"],
    [21, "21 минуту"],
    [22, "22 минуты"],
    [25, "25 минут"],
    [111, "111 минут"],
  ])("%i → «%s»", (n, words) => {
    expect(counted(n, MINUTES_FORMS)).toBe(words);
  });

  it("puts the draft's entities as the Pulse line and the draft pill say them", () => {
    expect(counted(21, ENTITIES_FORMS)).toBe("21 сущность");
    expect(counted(0, ENTITIES_FORMS)).toBe("0 сущностей");
    expect(counted(3, ENTITIES_FORMS)).toBe("3 сущности");
  });
});
