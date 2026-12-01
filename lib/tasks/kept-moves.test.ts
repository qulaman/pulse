import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/client";
import { NetworkError } from "@/lib/net";

import { failedMoveWords, forgetMove, isServerFailure, keepMove, keptWordsOf, restoreKeptMoves, splitReason, useKeptMoves } from "./kept-moves";

describe("a move the server failed keeps its words (D-130)", () => {
  it("a 5xx or a broken answer is a failure worth «Повторить»; a refusal with words, no network, a taken-back tap are not", () => {
    expect(isServerFailure(new ApiError(500, null, "Не получилось", null))).toBe(true);
    expect(isServerFailure(new ApiError(502, "x", "x", null))).toBe(true);
    expect(isServerFailure(new Error("Не получилось"))).toBe(true);
    expect(isServerFailure(new ApiError(409, "invalid_transition", "Задача уже не в работе", null))).toBe(false);
    expect(isServerFailure(new ApiError(403, "forbidden", "Нет доступа", null))).toBe(false);
    expect(isServerFailure(new NetworkError())).toBe(false);
    const undone = new Error("undone");
    undone.name = "Undone";
    expect(isServerFailure(undone)).toBe(false);
  });

  it("the words of the move: the report, the reason, the comment", () => {
    expect(keptWordsOf({ toStatus: "pending_review", report: { text: "Фильтры заменены" } })).toBe("Фильтры заменены");
    expect(keptWordsOf({ toStatus: "declined", reason: "Нет доступа. Ключ у завхоза" })).toBe("Нет доступа. Ключ у завхоза");
    expect(keptWordsOf({ toStatus: "rework", comment: "Нет октября" })).toBe("Нет октября");
    expect(keptWordsOf({ toStatus: "pending_review" })).toBeNull();
    expect(keptWordsOf({ toStatus: "done" })).toBeNull();
  });

  it("the person is told it did not happen, and that the words are kept", () => {
    expect(failedMoveWords({ toStatus: "pending_review", report: { text: "Готово" } })).toBe("Не сдано — сервер не ответил. Отчёт сохранён");
    expect(failedMoveWords({ toStatus: "pending_review" })).toBe("Не сдано — сервер не ответил");
    expect(failedMoveWords({ toStatus: "pending_review", report: { file_path: "p/1.jpg" } })).toBe("Не сдано — сервер не ответил. Отчёт сохранён");
    expect(failedMoveWords({ toStatus: "declined", reason: "Нет материалов" })).toBe("Отказ не отправлен — сервер не ответил. Причина сохранена");
    expect(failedMoveWords({ toStatus: "rework", comment: "Нет октября" })).toBe("Не вернул на доработку — сервер не ответил. Комментарий сохранён");
    expect(failedMoveWords({ toStatus: "done" })).toBe("Не получилось — сервер не ответил");
  });

  it("one kept move a task, the latest; gone once it went through", () => {
    keepMove({ taskId: "t", toStatus: "pending_review", requestId: "k1", report: { text: "раз" } });
    keepMove({ taskId: "t", toStatus: "pending_review", requestId: "k1", report: { text: "два" } });
    expect(useKeptMoves.getState().byTask.t?.report?.text).toBe("два");
    forgetMove("t");
    expect(useKeptMoves.getState().byTask.t).toBeUndefined();
  });

  it("a refusal reopens as it was chosen: the reason's chip and the words typed", () => {
    const chips = ["Это не ко мне", "Нет материалов", "Нет доступа"];
    expect(splitReason("Нет доступа. Ключ у завхоза", chips)).toEqual({ chip: "Нет доступа", words: "Ключ у завхоза" });
    expect(splitReason("Нет материалов", chips)).toEqual({ chip: "Нет материалов", words: "" });
    expect(splitReason("Сломался станок", chips)).toEqual({ chip: null, words: "Сломался станок" });
  });

  it("the words outlive a reload: kept in the phone's storage, read back, gone once the move went through", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    const scope = globalThis as { window?: unknown };
    const was = scope.window;
    scope.window = { localStorage: storage };
    try {
      keepMove({ taskId: "r", toStatus: "declined", requestId: "k2", reason: "Нет ключа" });
      useKeptMoves.setState({ byTask: {} }); // a reload: the store starts empty
      restoreKeptMoves();
      expect(useKeptMoves.getState().byTask.r?.reason).toBe("Нет ключа");
      expect(useKeptMoves.getState().byTask.r?.requestId).toBe("k2");
      forgetMove("r");
      expect(store.size).toBe(0);
    } finally {
      scope.window = was;
    }
  });
});
