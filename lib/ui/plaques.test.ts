import { describe, expect, it } from "vitest";

import { PLAQUES_OVER_SHEET, PLAQUES_SHOWN, plaquesOnScreen } from "./plaques";

type T = { id: number; sticky?: boolean; leaving?: boolean };
const plaque = (id: number, leaving = false): T => ({ id, sticky: true, leaving });

describe("плашки сбоя на экране (D-266)", () => {
  it("не больше двух, самые свежие; остальные — «ещё N»", () => {
    const toasts: T[] = [plaque(1), { id: 2 }, plaque(3), plaque(4), plaque(5)];
    const { shown, folded, gone } = plaquesOnScreen(toasts, PLAQUES_SHOWN);
    expect(shown.map((t) => t.id)).toEqual([4, 5]);
    expect(folded).toBe(2);
    expect(gone).toEqual([]);
  });

  it("при открытом листе — одна", () => {
    const { shown, folded } = plaquesOnScreen([plaque(1), plaque(2), plaque(3)], PLAQUES_OVER_SHEET);
    expect(shown.map((t) => t.id)).toEqual([3]);
    expect(folded).toBe(2);
  });

  it("обычные подсказки в счёт не идут", () => {
    const { shown, folded } = plaquesOnScreen([{ id: 1 }, plaque(2), { id: 3 }], PLAQUES_SHOWN);
    expect(shown.map((t) => t.id)).toEqual([2]);
    expect(folded).toBe(0);
  });

  it("свёрнутая плашка, снятая удачным повтором, уходит сразу и в «ещё N» не считается", () => {
    const { shown, folded, gone } = plaquesOnScreen([plaque(1, true), plaque(2), plaque(3), plaque(4)], PLAQUES_SHOWN);
    expect(shown.map((t) => t.id)).toEqual([3, 4]);
    expect(folded).toBe(1);
    expect(gone.map((t) => t.id)).toEqual([1]);
  });
});
