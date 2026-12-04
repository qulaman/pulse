import { afterEach, describe, expect, it, vi } from "vitest";

import { patchCompany, readCompany, uploadCompanyLogo } from "./api";

const CARD = { name: "ТОО «Тест»", brand: { logo_url: null, accent: null, tagline: null } };

function answer(status: number, body: unknown) {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(body === undefined ? "not json" : JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("the company's name and brand from the browser (D-44)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads the card, and a failed read throws", async () => {
    answer(200, CARD);
    await expect(readCompany()).resolves.toEqual(CARD);
    answer(500, {});
    await expect(readCompany()).rejects.toThrow("company read failed");
  });

  it("a saved change answers with the card the server holds now", async () => {
    const fetch = answer(200, { ...CARD, name: "Новое" });
    await expect(patchCompany({ name: "Новое" })).resolves.toEqual({ ok: true, value: { ...CARD, name: "Новое" } });
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: "PATCH", body: JSON.stringify({ name: "Новое" }) });
  });

  it("a refusal carries the server's own words, or none — each screen says the rest its own way", async () => {
    answer(422, { error: { message_ru: "Этот цвет занят статусом" } });
    await expect(patchCompany({ brand: { accent: "#30D158" } })).resolves.toEqual({ ok: false, said: "Этот цвет занят статусом" });
    answer(500, undefined);
    await expect(patchCompany({ brand: { logo_url: null } })).resolves.toEqual({ ok: false, said: null });
  });

  it("a logo answers with its address, or the refusal", async () => {
    answer(200, { logo_url: "https://x/logo.png" });
    await expect(uploadCompanyLogo(new File(["x"], "logo.png", { type: "image/png" }))).resolves.toEqual({ ok: true, value: "https://x/logo.png" });
    answer(413, { error: { message_ru: "Файл больше 2 МБ" } });
    await expect(uploadCompanyLogo(new File(["x"], "logo.png"))).resolves.toEqual({ ok: false, said: "Файл больше 2 МБ" });
  });
});
