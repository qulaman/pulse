import { describe, expect, it } from "vitest";

import { loadStateOf, taskOpenStateOf, worstOf, type LoadInput } from "./load-state";

const base: LoadInput = { hasData: false, isError: false, fetchStatus: "fetching", late: false };

describe("список задач: «пусто» и «не удалось загрузить» — разные вещи (D-266)", () => {
  it("пока читается и терпение не вышло — ждём", () => {
    expect(loadStateOf(base)).toBe("loading");
  });

  it("чтение упало, а данных нет — «не удалось», не пустой список", () => {
    expect(loadStateOf({ ...base, isError: true, fetchStatus: "idle" })).toBe("failed");
  });

  it("база молчит дольше терпения — тоже «не удалось»", () => {
    expect(loadStateOf({ ...base, late: true })).toBe("failed");
  });

  it("нет сети и ничего не сохранено — «не удалось»", () => {
    expect(loadStateOf({ ...base, fetchStatus: "paused" })).toBe("failed");
  });

  it("данные есть, свежее чтение упало — данные остаются, с пометкой", () => {
    expect(loadStateOf({ ...base, hasData: true, isError: true, fetchStatus: "idle" })).toBe("stale");
    expect(loadStateOf({ ...base, hasData: true, fetchStatus: "idle" })).toBe("ready");
  });

  it("без сети копия на экране не помечается — верхняя строка уже говорит «нет связи»", () => {
    expect(loadStateOf({ ...base, hasData: true, isError: true, fetchStatus: "paused" })).toBe("ready");
  });

  it("экран из нескольких чтений берёт худшее", () => {
    expect(worstOf(["ready", "failed", "loading"])).toBe("failed");
    expect(worstOf(["ready", "loading", "stale"])).toBe("loading");
    expect(worstOf(["ready", "stale"])).toBe("stale");
    expect(worstOf(["ready", "ready"])).toBe("ready");
  });
});

describe("экран задачи: «не найдена» — только по ответу сервера (D-266)", () => {
  const zeroRows = Object.assign(new Error("Cannot coerce the result to a single JSON object"), { cause: { code: "PGRST116" } });

  it("сервер ответил «такой строки нет» — не найдена", () => {
    expect(taskOpenStateOf({ ...base, isError: true, fetchStatus: "idle", error: zeroRows })).toBe("missing");
  });

  it("сервер упал — не удалось открыть, не «удалили»", () => {
    expect(taskOpenStateOf({ ...base, isError: true, fetchStatus: "idle", error: new Error("upstream unavailable") })).toBe("failed");
  });

  it("сервер молчит дольше терпения — не удалось открыть", () => {
    expect(taskOpenStateOf({ ...base, late: true, error: null })).toBe("failed");
  });

  it("задача уже на экране (из списка) — её и показываем", () => {
    expect(taskOpenStateOf({ ...base, hasData: true, fetchStatus: "idle", error: null })).toBe("ready");
  });
});
