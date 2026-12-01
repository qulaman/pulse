import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/client";

import { notVisible, refusedByWho, retryQuery } from "./query-retry";

describe("retryQuery (live pass 2026-12-01)", () => {
  it("never asks again after 401 or 403", () => {
    expect(retryQuery(0, new ApiError(403, "forbidden", "Нет доступа", null))).toBe(false);
    expect(retryQuery(0, new ApiError(401, "unauthorized", "Войдите", null))).toBe(false);
    expect(retryQuery(0, new Error("/api/people/x/login: 403"))).toBe(false);
    expect(retryQuery(0, new Error("failed", { cause: { status: 401 } }))).toBe(false);
  });

  it("any other failure is asked once more, as before", () => {
    expect(retryQuery(0, new ApiError(500, "internal", "Ошибка", null))).toBe(true);
    expect(retryQuery(0, new Error("settings failed"))).toBe(true);
    expect(retryQuery(0, new TypeError("Failed to fetch"))).toBe(true);
    expect(retryQuery(1, new Error("settings failed"))).toBe(false);
    expect(retryQuery(0, new Error("Задача 403 не найдена — что-то"))).toBe(true);
  });

  it("reads the status where the fetchers leave it", () => {
    expect(refusedByWho({ status: 403 })).toBe(true);
    expect(refusedByWho({ status: 404 })).toBe(false);
    expect(refusedByWho(null)).toBe(false);
    expect(refusedByWho("403")).toBe(false);
  });
});

describe("a row not there for the reader is not asked again (live pass 2026-12-01)", () => {
  it("«0 rows» of a one-row read — by code, status or PostgREST's words", () => {
    expect(retryQuery(0, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" })).toBe(false);
    expect(retryQuery(0, new Error("failed", { cause: { status: 406 } }))).toBe(false);
    expect(retryQuery(0, new Error("Cannot coerce the result to a single JSON object"))).toBe(false);
    expect(retryQuery(0, new Error("JSON object requested, multiple (or no) rows returned"))).toBe(false);
    expect(notVisible(new Error("The result contains 0 rows"))).toBe(true);
    expect(notVisible(new Error("settings failed"))).toBe(false);
  });
});
