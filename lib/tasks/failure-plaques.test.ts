import { beforeEach, describe, expect, it, vi } from "vitest";

// the toast store is the screen's: here only what was raised and what was taken down
const raised: { id: number; text: string; subject?: string }[] = [];
const dismissed: number[] = [];
let nextId = 1;
vi.mock("@/components/ui/Toast", () => ({
  toast: (text: string, options?: { subject?: string }) => {
    const id = nextId++;
    raised.push({ id, text, subject: options?.subject });
    return id;
  },
  dismissToast: (id: number) => {
    dismissed.push(id);
  },
}));

const { clearFailure, sayFailure } = await import("./failure-plaques");

const retry = () => undefined;

beforeEach(() => {
  raised.length = 0;
  dismissed.length = 0;
});

describe("плашка сбоя: одна на задачу и действие (D-266)", () => {
  it("новый сбой того же действия заменяет прежнюю плашку, другие задачи не трогает", () => {
    sayFailure({ taskId: "a", action: "move", text: "Не сдано", subject: "Экран 7a", retry });
    sayFailure({ taskId: "b", action: "move", text: "Не сдано", subject: "Экран 7b", retry });
    sayFailure({ taskId: "a", action: "move", text: "Не сдано", subject: "Экран 7a", retry });
    expect(raised.map((r) => r.subject)).toEqual(["Экран 7a", "Экран 7b", "Экран 7a"]);
    expect(dismissed).toEqual([raised[0].id]);
    clearFailure("a", "move");
    clearFailure("b", "move");
  });

  it("сбой хода и сбой просьбы о сроке одной задачи — две разные плашки", () => {
    sayFailure({ taskId: "c", action: "move", text: "Не сдано", retry });
    sayFailure({ taskId: "c", action: "time", text: "Просьба о сроке не отправлена", retry });
    expect(dismissed).toEqual([]);
    clearFailure("c", "move");
    expect(dismissed).toEqual([raised[0].id]);
    clearFailure("c", "time");
  });

  it("повтор снимает плашку; повтор без плашки ничего не снимает", () => {
    sayFailure({ taskId: "d", action: "move", text: "Не сдано", retry });
    clearFailure("d", "move");
    clearFailure("d", "move");
    expect(dismissed).toEqual([raised[0].id]);
  });

  it("плашку сообщения снимает только повтор того же сообщения", () => {
    sayFailure({ taskId: "e", action: "message", text: "Сообщение не отправлено", retry, of: "m1" });
    clearFailure("e", "message", "m2");
    expect(dismissed).toEqual([]);
    clearFailure("e", "message", "m1");
    expect(dismissed).toEqual([raised[0].id]);
  });

  it("пустое название задачи плашку не подписывает", () => {
    sayFailure({ taskId: "f", action: "move", text: "Не сдано", subject: "  ", retry });
    expect(raised[0].subject).toBeUndefined();
    clearFailure("f", "move");
  });
});
