import { describe, expect, it, vi } from "vitest";

import { pressTaskKey, type TaskKeyTarget } from "@/components/desk/tasks/taskKeys";
import type { RowKey } from "@/lib/desk/tasks";

// handed-in work: A accepts, R sends it back (`rowKeys`)
const LETTERS: RowKey[] = [
  { code: "KeyA", action: "approve", label: "принять" },
  { code: "KeyR", action: "rework", label: "на доработку" },
];
const TASK = { id: "t1", deadline: null };
const press = (code: string) => ({ code, repeat: false });
const held = (code: string) => ({ code, repeat: true });

function target(extra: Partial<TaskKeyTarget> = {}): TaskKeyTarget & { onLetter: ReturnType<typeof vi.fn> } {
  return { root: null, letters: LETTERS, onLetter: vi.fn(), ...extra } as TaskKeyTarget & { onLetter: ReturnType<typeof vi.fn> };
}

describe("pressTaskKey (D-266)", () => {
  it("a letter's press does its move once", () => {
    const keys = target();
    expect(pressTaskKey(press("KeyA"), TASK, keys)).toBe(true);
    expect(keys.onLetter).toHaveBeenCalledTimes(1);
    expect(keys.onLetter).toHaveBeenCalledWith("approve");
  });

  it("a held A accepts one task, not the next ones that come up under it", () => {
    const keys = target();
    pressTaskKey(press("KeyA"), TASK, keys);
    // the key's repeats are still the task's — taken, so nothing else reads them — and do nothing
    for (let i = 0; i < 5; i++) expect(pressTaskKey(held("KeyA"), { id: `t${i + 2}`, deadline: null }, keys)).toBe(true);
    expect(keys.onLetter).toHaveBeenCalledTimes(1);
  });

  it("a held Enter gives the stack's main move once", () => {
    const onEnter = vi.fn();
    const keys = target({ onEnter });
    expect(pressTaskKey(press("Enter"), TASK, keys)).toBe(true);
    for (let i = 0; i < 5; i++) expect(pressTaskKey(held("Enter"), TASK, keys)).toBe(true);
    expect(pressTaskKey(held("NumpadEnter"), TASK, keys)).toBe(true);
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  it("Enter is not the task's where no main move is given (the table opens the panel with it)", () => {
    expect(pressTaskKey(press("Enter"), TASK, target())).toBe(false);
  });

  it("a held key that is not the task's is left to the screen — a held J still walks the stack", () => {
    const keys = target();
    expect(pressTaskKey(held("KeyJ"), TASK, keys)).toBe(false);
    expect(pressTaskKey(press("KeyZ"), TASK, keys)).toBe(false);
    expect(keys.onLetter).not.toHaveBeenCalled();
  });

  it("a held «.» opens «Ещё» once: its repeats are taken quietly", () => {
    const keys = target();
    expect(pressTaskKey(held("Period"), TASK, keys)).toBe(true);
  });
});
