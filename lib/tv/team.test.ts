import { describe, expect, it } from "vitest";

import { largeNamesFit, teamFigures, teamGrid, teamPages, teamPosition } from "./team";

describe("teamGrid — сцена «Команда» по размеру команды (D-194)", () => {
  it("до трёх — один ряд больших карточек, четверо — два на два, до шести — два ряда по три", () => {
    expect([1, 2, 3].map((n) => teamGrid(n))).toEqual([
      { cols: 1, rows: 1, size: "large", perPage: 3 },
      { cols: 2, rows: 1, size: "large", perPage: 3 },
      { cols: 3, rows: 1, size: "large", perPage: 3 },
    ]);
    expect(teamGrid(4)).toEqual({ cols: 2, rows: 2, size: "wide", perPage: 4 });
    expect(teamGrid(5)).toEqual({ cols: 3, rows: 2, size: "medium", perPage: 6 });
    expect(teamGrid(6)).toMatchObject({ cols: 3, rows: 2, size: "medium" });
  });

  it("от семи до двенадцати — те же карточки страницами, дальше — список по 16", () => {
    expect(teamGrid(7)).toMatchObject({ size: "wide", perPage: 4 });
    expect(teamGrid(8)).toMatchObject({ size: "wide", perPage: 4 });
    expect(teamGrid(9)).toMatchObject({ size: "medium", perPage: 6 });
    expect(teamGrid(12)).toMatchObject({ size: "medium", perPage: 6 });
    expect(teamGrid(13)).toMatchObject({ cols: 4, rows: 4, size: "compact", perPage: 16 });
    expect(teamGrid(40).perPage).toBe(16);
  });

  it("страница никогда не шире своей сетки", () => {
    for (let n = 1; n <= 40; n++) {
      const grid = teamGrid(n);
      expect(grid.cols * grid.rows).toBeGreaterThanOrEqual(Math.min(n, grid.perPage));
      for (const size of teamPages(n, grid)) expect(size).toBeLessThanOrEqual(grid.cols * grid.rows);
    }
  });
});

describe("teamPages — кто на какой странице", () => {
  it("карточки делятся поровну, первые страницы полнее", () => {
    expect(teamPages(6, teamGrid(6))).toEqual([6]);
    expect(teamPages(7, teamGrid(7))).toEqual([4, 3]);
    expect(teamPages(8, teamGrid(8))).toEqual([4, 4]);
    expect(teamPages(9, teamGrid(9))).toEqual([5, 4]);
    expect(teamPages(11, teamGrid(11))).toEqual([6, 5]);
    expect(teamPages(12, teamGrid(12))).toEqual([6, 6]);
  });

  it("список заполняет страницу целиком, остаток — на последней", () => {
    expect(teamPages(13, teamGrid(13))).toEqual([13]);
    expect(teamPages(40, teamGrid(40))).toEqual([16, 16, 8]);
    expect(teamPages(0, teamGrid(0))).toEqual([]);
  });

  it("на страницах стоят все и никто дважды", () => {
    for (let n = 1; n <= 60; n++) expect(teamPages(n, teamGrid(n)).reduce((sum, size) => sum + size, 0)).toBe(n);
  });
});

describe("largeNamesFit — три большие карточки в ряд", () => {
  it("имя до семи букв держит размер заголовка, длиннее — весь ряд на шаг меньше", () => {
    expect(largeNamesFit(["Алексей", "Юля", "Ербол"], 3)).toBe(true);
    expect(largeNamesFit(["Александра", "Юля", "Ербол"], 3)).toBe(false);
    expect(largeNamesFit(["Александра", "Константин"], 2)).toBe(true);
  });
});

describe("teamFigures — числа карточки словами, только хорошие (D-45)", () => {
  it("в работе и готово за неделю — со словами; ноль не пишется", () => {
    expect(teamFigures({ active: 2, done_today: 1, done_week: 3 })).toEqual([
      { key: "work", value: 2, label: "задачи в работе" },
      { key: "done", value: 3, label: "готово за неделю" },
    ]);
    expect(teamFigures({ active: 1, done_today: 0, done_week: 0 })).toEqual([{ key: "work", value: 1, label: "задача в работе" }]);
    expect(teamFigures({ active: 5, done_week: 0 })[0]?.label).toBe("задач в работе");
    expect(teamFigures({ active: 0, done_today: 0, done_week: 0 })).toEqual([]);
  });

  it("база без недели — «готово сегодня»", () => {
    expect(teamFigures({ active: 0, done_today: 2 })).toEqual([{ key: "done", value: 2, label: "готово сегодня" }]);
  });
});

describe("teamPosition — должность под фамилией", () => {
  it("пишется, если не повторяет фамилию", () => {
    expect(teamPosition({ name: "Айболат Нурланов", position: "Прораб" })).toBe("Прораб");
    expect(teamPosition({ name: "Ербол Сотрудник", position: "Сотрудник" })).toBeNull();
    expect(teamPosition({ name: "Юля", position: "  " })).toBeNull();
    expect(teamPosition({ name: "Юля", position: null })).toBeNull();
    expect(teamPosition({ name: "Юля" })).toBeNull();
  });
});
