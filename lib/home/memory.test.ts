import { describe, expect, it } from "vitest";

import { forgetIn, keepIn, keptOf, NO_MEMORY } from "./memory";

const TODAY = "2026-12-09";
const TOMORROW = "2026-12-10";

describe("память главного экрана", () => {
  it("нетронутое — не «закрыто»: правило экрана решает само", () => {
    expect(keptOf(NO_MEMORY, "employee:work", TODAY)).toBeUndefined();
  });

  it("выбор руки читается в тот же день — и раскрытое, и закрытое", () => {
    const opened = keepIn(NO_MEMORY, "employee:work", true, TODAY);
    expect(keptOf(opened, "employee:work", TODAY)).toBe(true);
    const closed = keepIn(opened, "employee:work", false, TODAY);
    expect(keptOf(closed, "employee:work", TODAY)).toBe(false);
  });

  it("соседние ключи не задевают друг друга", () => {
    const memory = keepIn(keepIn(NO_MEMORY, "employee:work", true, TODAY), "head:decision", "task-7", TODAY);
    expect(keptOf(memory, "employee:work", TODAY)).toBe(true);
    expect(keptOf(memory, "head:decision", TODAY)).toBe("task-7");
    expect(keptOf(memory, "employee:review", TODAY)).toBeUndefined();
  });

  it("новый день — с чистого листа: вчерашний выбор не читается", () => {
    const memory = keepIn(NO_MEMORY, "employee:work", true, TODAY);
    expect(keptOf(memory, "employee:work", TOMORROW)).toBeUndefined();
  });

  it("первый выбор нового дня стирает вчерашние", () => {
    const yesterday = keepIn(keepIn(NO_MEMORY, "employee:work", true, TODAY), "employee:review", true, TODAY);
    const next = keepIn(yesterday, "employee:day", true, TOMORROW);
    expect(next.kept).toEqual({ "employee:day": true });
    expect(keptOf(next, "employee:work", TOMORROW)).toBeUndefined();
  });

  it("тот же выбор второй раз не меняет память (никто не перерисовывается)", () => {
    const memory = keepIn(NO_MEMORY, "employee:work", true, TODAY);
    expect(keepIn(memory, "employee:work", true, TODAY)).toBe(memory);
  });

  it("экран забывает только своё", () => {
    const memory = keepIn(keepIn(NO_MEMORY, "employee:work", true, TODAY), "head:people", true, TODAY);
    const left = forgetIn(memory, "employee:");
    expect(keptOf(left, "employee:work", TODAY)).toBeUndefined();
    expect(keptOf(left, "head:people", TODAY)).toBe(true);
  });
});
