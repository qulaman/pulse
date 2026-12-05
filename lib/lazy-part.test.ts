import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { chunkOf, lazyPart, preload } from "./lazy-part";

describe("a chunk that does not come is asked for again (D-255)", () => {
  it("a failed fetch is forgotten: the next need fetches anew; a landed one is kept and said", async () => {
    const importer = vi.fn().mockRejectedValueOnce(new Error("ChunkLoadError: Loading chunk 812 failed")).mockResolvedValue({ Part: "here" });
    const chunk = chunkOf(importer);
    const heard = vi.fn();
    chunk.subscribe(heard);

    await expect(chunk.load()).rejects.toThrow("ChunkLoadError");
    expect(chunk.get()).toBeNull();
    expect(heard).not.toHaveBeenCalled();

    await expect(chunk.load()).resolves.toEqual({ Part: "here" });
    expect(chunk.get()).toEqual({ Part: "here" });
    expect(heard).toHaveBeenCalledTimes(1);
    // kept: never fetched again
    await chunk.load();
    expect(importer).toHaveBeenCalledTimes(2);
  });

  it("asks made while a fetch is on its way share it", async () => {
    let land: (value: { ok: true }) => void = () => undefined;
    const importer = vi.fn(() => new Promise<{ ok: true }>((resolve) => (land = resolve)));
    const chunk = chunkOf(importer);
    const first = chunk.load();
    const second = chunk.load();
    land({ ok: true });
    await Promise.all([first, second]);
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it("a preload that fails throws nowhere", async () => {
    const chunk = chunkOf(() => Promise.reject(new Error("offline")));
    expect(() => preload(chunk)).not.toThrow();
    await Promise.resolve();
  });

  it("on the server the part draws nothing, its waiting look included, and never throws for its chunk", () => {
    const chunk = chunkOf<{ Real: (props: { name: string }) => string }>(() => Promise.reject(new Error("offline")));
    // a desk dialog reaches for `document`: drawn on the server, it failed the whole page
    const Waiting = () => {
      throw new Error("document is not defined");
    };
    const Part = lazyPart(chunk, (m) => m.Real, Waiting);
    expect(renderToString(createElement(Part, { name: "диалог" }))).toBe("");
    const Bare = lazyPart(chunk, (m) => m.Real);
    expect(renderToString(createElement(Bare, { name: "x" }))).toBe("");
  });
});
