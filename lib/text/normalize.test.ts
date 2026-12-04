import { describe, expect, it } from "vitest";

import { capitalize, clip, firstNameOf, initialsOf, lowerFirst, normalize, stem, stems, tokens } from "./normalize";

describe("normalize", () => {
  it("lowercases, strips punctuation, folds ё and spells numerals as digits", () => {
    expect(normalize("В десять, Ё!")).toBe("в 10 е");
  });

  it("tokenizes into non-empty words", () => {
    expect(tokens("  Марат,  КП   Казхром ")).toEqual(["марат", "кп", "казхром"]);
    expect(stems("Ерлану Байжанову")).toEqual(["ерлан", "байжанов"]);
  });
});

describe("stem", () => {
  const sameStem = (...forms: string[]) => new Set(forms.map((f) => stem(normalize(f)))).size === 1;

  it.each([
    ["Ерлан", ["Ерлан", "Ерлану", "Ерланға"]],
    ["Марат", ["Марат", "Марату", "Маратқа"]],
    ["Сәкен", ["Сәкен", "Сәкенге"]],
    ["Алия", ["Алия", "Алияға"]],
    ["Динара", ["Динара", "Динаре"]],
  ])("collapses case forms of %s", (_name, forms) => {
    expect(sameStem(...forms)).toBe(true);
  });

  it("strips only the -ге ending, not -нге", () => {
    expect(stem(normalize("Сәкенге"))).toBe("сәкен");
    expect(stem(normalize("Сәкенге"))).not.toBe("сәк");
  });

  it("leaves short words (<= 3 letters) untouched", () => {
    for (const word of ["кп", "год", "дом", "ул"]) {
      expect(stem(normalize(word))).toBe(normalize(word));
    }
  });
});

describe("names", () => {
  it("takes the first word of a name, nothing for none", () => {
    expect(firstNameOf("  Марат   Оспанов ")).toBe("Марат");
    expect(firstNameOf(null)).toBe("");
    expect(firstNameOf(undefined)).toBe("");
    expect(firstNameOf("")).toBe("");
  });

  it("makes the round face's two letters", () => {
    expect(initialsOf("марат оспанов")).toBe("МО");
    expect(initialsOf("Айгуль")).toBe("А");
    expect(initialsOf("  ")).toBe("•");
  });
});

describe("first letter", () => {
  it("capitalizes and lowers the first letter only", () => {
    expect(capitalize("сдан 17:52")).toBe("Сдан 17:52");
    expect(capitalize("")).toBe("");
    expect(lowerFirst("Занят срочным")).toBe("занят срочным");
    expect(lowerFirst("")).toBe("");
  });
});

describe("clip", () => {
  it("keeps a short text whole and cuts a long one at max with «…»", () => {
    expect(clip("Кофе", 10)).toBe("Кофе");
    expect(clip("Позвонить в банк до обеда", 12)).toBe("Позвонить в…");
  });

  it("keeps spaces and line breaks as they are unless asked to flatten", () => {
    expect(clip("Кофе\nбез  сахара", 40)).toBe("Кофе\nбез  сахара");
    expect(clip("  Кофе\nбез  сахара ", 40, { flat: true })).toBe("Кофе без сахара");
    expect(clip("Позвонить\n\nв банк до обеда", 12, { flat: true })).toBe("Позвонить в…");
  });
});
