import { describe, expect, it } from "vitest";

import { waitingWords } from "./signout";

describe("what is still unsent at sign-out (D-130)", () => {
  it("says the recordings and the files, declined, or nothing", () => {
    expect(waitingWords(0, 0)).toBe("");
    expect(waitingWords(1, 0)).toBe("1 запись");
    expect(waitingWords(2, 1)).toBe("2 записи и 1 файл из переписки");
    expect(waitingWords(5, 0)).toBe("5 записей");
    expect(waitingWords(0, 3)).toBe("3 файла из переписки");
    expect(waitingWords(11, 25)).toBe("11 записей и 25 файлов из переписки");
  });

  it("counts the taps waiting in the outbox and the notes too (D-255)", () => {
    expect(waitingWords(0, 0, 1)).toBe("1 действие");
    expect(waitingWords(0, 0, 0, 2)).toBe("2 заметки");
    expect(waitingWords(1, 0, 3)).toBe("1 запись и 3 действия");
    expect(waitingWords(2, 1, 5, 1)).toBe("2 записи, 1 файл из переписки, 5 действий и 1 заметка");
  });
});
