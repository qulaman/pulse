import { describe, expect, it } from "vitest";

import {
  DRAFT_MAX_AGE_MS,
  draftIn,
  draftKindOf,
  freshDrafts,
  withDraft,
  withLatestWords,
  withoutDraft,
  withoutOwner,
  type DraftStore,
} from "./drafts";

const NOW = Date.parse("2026-12-09T08:00:00Z");
const NINA = { owner: "u-nina", taskId: "t1" };
const FEDOR = { owner: "u-fedor", taskId: "t1" };
const REASONS = ["Это не ко мне", "Нет материалов", "Другое"];

describe("черновики отчёта и причины отказа (D-266)", () => {
  it("слова кладутся по человеку, задаче и виду хода и достаются обратно", () => {
    const store = withDraft({}, NINA, "report", "Сверил накладную", NOW);
    expect(draftIn(store, NINA, "report", NOW)).toBe("Сверил накладную");
    expect(draftIn(store, NINA, "reason", NOW)).toBeNull();
    expect(draftIn(store, { ...NINA, taskId: "t2" }, "report", NOW)).toBeNull();
  });

  it("другой человек на том же телефоне чужих слов не видит", () => {
    const store = withDraft({}, NINA, "report", "Сверил накладную", NOW);
    expect(draftIn(store, FEDOR, "report", NOW)).toBeNull();
  });

  it("«Стереть и выйти» уносит все слова человека и только его", () => {
    let store = withDraft({}, NINA, "report", "Отчёт Нины", NOW);
    store = withDraft(store, { ...NINA, taskId: "t2" }, "reason", "Нет материалов", NOW);
    store = withDraft(store, FEDOR, "report", "Отчёт Фёдора", NOW);
    const left = withoutOwner(store, NINA.owner);
    expect(draftIn(left, NINA, "report", NOW)).toBeNull();
    expect(draftIn(left, { ...NINA, taskId: "t2" }, "reason", NOW)).toBeNull();
    expect(draftIn(left, FEDOR, "report", NOW)).toBe("Отчёт Фёдора");
    // nothing of his: the same store comes back
    expect(withoutOwner(left, NINA.owner)).toBe(left);
  });

  it("поле, очищенное руками, так и открывается — пустым, а не со старыми словами", () => {
    const store = withDraft({}, NINA, "reason", "Нет материалов. Ключа нет", NOW);
    const emptied = withDraft(store, NINA, "reason", "   ", NOW + 1000);
    expect(draftIn(emptied, NINA, "reason", NOW + 1000)).toBe("");
    // blank over nothing keeps nothing
    expect(withDraft({}, NINA, "reason", "", NOW)).toEqual({});
  });

  it("ушедший ход забирает свои слова целиком", () => {
    const store = withDraft({}, NINA, "report", "Готово", NOW);
    expect(draftIn(withoutDraft(store, NINA, "report"), NINA, "report", NOW)).toBeNull();
    expect(withoutDraft(store, NINA, "reason")).toBe(store);
  });

  it("те же слова не переписывают хранилище", () => {
    const store = withDraft({}, NINA, "report", "Готово", NOW);
    expect(withDraft(store, NINA, "report", "Готово", NOW + 1000)).toBe(store);
  });

  it("недельной давности черновик уходит, как и слова без владельца", () => {
    const old: DraftStore = {
      "u-nina:t1:report": { text: "старое", at: NOW - DRAFT_MAX_AGE_MS - 1 },
      "u-nina:t2:report": { text: "свежее", at: NOW - 1000 },
      "t3:report": { text: "ничьё", at: NOW - 1000 },
    };
    expect(draftIn(old, NINA, "report", NOW)).toBeNull();
    expect(Object.keys(freshDrafts(old, NOW))).toEqual(["u-nina:t2:report"]);
  });

  it("слова держат только сдача и отказ", () => {
    expect(draftKindOf("pending_review")).toBe("report");
    expect(draftKindOf("declined")).toBe("reason");
    expect(draftKindOf("accepted")).toBeNull();
    expect(draftKindOf("rework")).toBeNull();
  });
});

describe("«Повторить» несёт последние набранные слова (D-266)", () => {
  const handIn = { taskId: "t1", toStatus: "pending_review" as const, requestId: "r1", report: { text: "Отчёт первый", file_path: "p/1.jpg" } };
  const refusal = { taskId: "t1", toStatus: "declined" as const, requestId: "r2", reason: "Нет материалов" };

  it("отчёт, дописанный после сбоя, уходит дописанным — с тем же ключом и фото", () => {
    const again = withLatestWords(handIn, "Отчёт первый ПЛЮС ПРАВКА", REASONS);
    expect(again.report).toEqual({ text: "Отчёт первый ПЛЮС ПРАВКА", file_path: "p/1.jpg" });
    expect(again.requestId).toBe("r1");
  });

  it("отчёт, очищенный руками, уходит без слов; без фото и «не всё» — без отчёта", () => {
    expect(withLatestWords(handIn, "", REASONS).report).toEqual({ text: undefined, file_path: "p/1.jpg" });
    expect(withLatestWords({ ...handIn, report: { text: "x" } }, "  ", REASONS).report).toBeUndefined();
  });

  it("нет черновика — уходят слова той попытки", () => {
    expect(withLatestWords(handIn, null, REASONS)).toBe(handIn);
  });

  it("отказ берёт черновик, только пока в нём выбран отказ", () => {
    expect(withLatestWords(refusal, "Нет материалов. Ключа нет", REASONS).reason).toBe("Нет материалов. Ключа нет");
    expect(withLatestWords(refusal, "просто слова", REASONS).reason).toBe("Нет материалов");
    expect(withLatestWords(refusal, "", REASONS).reason).toBe("Нет материалов");
  });

  it("ход без слов черновиком не трогается", () => {
    const accept = { taskId: "t1", toStatus: "accepted" as const, requestId: "r3" };
    expect(withLatestWords(accept, "что-то", REASONS)).toBe(accept);
  });
});
